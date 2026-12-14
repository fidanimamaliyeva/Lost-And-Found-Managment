package com.lostfound.report;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;

@Service
public class ReportService {

    private static final Duration MAX_LOST_RANGE = Duration.ofDays(30);
    private static final Duration CLOCK_TOLERANCE = Duration.ofMinutes(5);

    private final JdbcTemplate jdbc;

    public ReportService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ---------- Kayıp bildirimi ----------

    @Transactional
    public ReportCreatedResponse createLost(long userId, LostReportRequest r) {
        // Veritabanındaki CHECK kısıtlarının aynısı; burada yakalayıp anlaşılır mesaj veriyoruz
        if (r.lostFrom().isAfter(r.lostTo())) {
            throw badRequest("Kaybolma aralığının başlangıcı bitişinden sonra olamaz");
        }
        if (Duration.between(r.lostFrom(), r.lostTo()).compareTo(MAX_LOST_RANGE) > 0) {
            throw badRequest("Kaybolma aralığı en fazla 30 gün olabilir");
        }
        if (r.lostTo().isAfter(OffsetDateTime.now().plus(CLOCK_TOLERANCE))) {
            throw badRequest("Kaybolma zamanı gelecekte olamaz");
        }

        setActingUser(userId);
        long itemId = insertItem("LOST", r.categoryId(), r.colorId(), r.brand(),
                r.title(), r.description(), r.secretDetails());

        // Bu INSERT, eşleştirme trigger'ını da tetikler (trg_lost_reports_match)
        Long reportId = jdbc.queryForObject("""
                INSERT INTO lost_reports (item_id, user_id, location_id, lost_from, lost_to)
                VALUES (?, ?, ?, ?, ?)
                RETURNING lost_report_id
                """, Long.class, itemId, userId, r.locationId(), r.lostFrom(), r.lostTo());

        Integer matchCount = jdbc.queryForObject(
                "SELECT count(*) FROM matches WHERE lost_report_id = ?", Integer.class, reportId);

        return new ReportCreatedResponse(reportId, itemId, "OPEN", matchCount);
    }

    @Transactional(readOnly = true)
    public List<LostReportSummary> myLost(long userId) {
        return jdbc.query("""
                SELECT lr.lost_report_id, lr.item_id, i.title,
                       c.name  AS category,
                       co.name AS color,
                       location_path(lr.location_id) AS location,
                       lr.lost_from, lr.lost_to, lr.status, lr.created_at,
                       (SELECT count(*) FROM matches m WHERE m.lost_report_id = lr.lost_report_id) AS match_count
                FROM lost_reports lr
                JOIN items i       ON i.item_id = lr.item_id
                JOIN categories c  ON c.category_id = i.category_id
                LEFT JOIN colors co ON co.color_id = i.color_id
                WHERE lr.user_id = ?
                ORDER BY lr.created_at DESC
                """,
                (rs, rowNum) -> new LostReportSummary(
                        rs.getLong("lost_report_id"),
                        rs.getLong("item_id"),
                        rs.getString("title"),
                        rs.getString("category"),
                        rs.getString("color"),
                        rs.getString("location"),
                        rs.getObject("lost_from", OffsetDateTime.class),
                        rs.getObject("lost_to", OffsetDateTime.class),
                        rs.getString("status"),
                        rs.getInt("match_count"),
                        rs.getObject("created_at", OffsetDateTime.class)),
                userId);
    }

    @Transactional
    public void cancelLost(long userId, long reportId) {
        // FOR UPDATE: kontrol ile güncelleme arasında başka biri aynı satırı değiştiremesin
        List<OwnerAndStatus> rows = jdbc.query("""
                SELECT user_id, status FROM lost_reports
                WHERE lost_report_id = ?
                FOR UPDATE
                """,
                (rs, rowNum) -> new OwnerAndStatus(rs.getLong("user_id"), rs.getString("status")),
                reportId);

        if (rows.isEmpty() || rows.get(0).userId() != userId) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Bildirim bulunamadı");
        }
        if (!"OPEN".equals(rows.get(0).status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Sadece açık (OPEN) bildirimler iptal edilebilir");
        }

        setActingUser(userId);
        // Durum geçişi kuralı ve geçmiş kaydı trigger'larda; burada sadece durumu değiştiriyoruz
        jdbc.update("UPDATE lost_reports SET status = 'CANCELLED' WHERE lost_report_id = ?", reportId);
    }

    // ---------- Bulunan eşya bildirimi ----------

    @Transactional
    public ReportCreatedResponse createFound(long userId, FoundReportRequest r) {
        if (r.foundAt().isAfter(OffsetDateTime.now().plus(CLOCK_TOLERANCE))) {
            throw badRequest("Bulunma zamanı gelecekte olamaz");
        }

        setActingUser(userId);
        long itemId = insertItem("FOUND", r.categoryId(), r.colorId(), r.brand(),
                r.title(), r.description(), r.secretDetails());

        Long reportId = jdbc.queryForObject("""
                INSERT INTO found_reports (item_id, finder_user_id, location_id, storage_location_id, found_at)
                VALUES (?, ?, ?, ?, ?)
                RETURNING found_report_id
                """, Long.class, itemId, userId, r.locationId(), r.storageLocationId(), r.foundAt());

        Integer matchCount = jdbc.queryForObject(
                "SELECT count(*) FROM matches WHERE found_report_id = ?", Integer.class, reportId);

        return new ReportCreatedResponse(reportId, itemId, "IN_STORAGE", matchCount);
    }

    @Transactional(readOnly = true)
    public List<FoundReportSummary> myFound(long userId) {
        return jdbc.query("""
                SELECT fr.found_report_id, fr.item_id, i.title,
                       c.name  AS category,
                       co.name AS color,
                       location_path(fr.location_id) AS location,
                       CASE WHEN fr.storage_location_id IS NULL THEN NULL
                            ELSE location_path(fr.storage_location_id) END AS storage_location,
                       fr.found_at, fr.status, fr.created_at,
                       (SELECT count(*) FROM matches m WHERE m.found_report_id = fr.found_report_id) AS match_count
                FROM found_reports fr
                JOIN items i       ON i.item_id = fr.item_id
                JOIN categories c  ON c.category_id = i.category_id
                LEFT JOIN colors co ON co.color_id = i.color_id
                WHERE fr.finder_user_id = ?
                ORDER BY fr.created_at DESC
                """,
                (rs, rowNum) -> new FoundReportSummary(
                        rs.getLong("found_report_id"),
                        rs.getLong("item_id"),
                        rs.getString("title"),
                        rs.getString("category"),
                        rs.getString("color"),
                        rs.getString("location"),
                        rs.getString("storage_location"),
                        rs.getObject("found_at", OffsetDateTime.class),
                        rs.getString("status"),
                        rs.getInt("match_count"),
                        rs.getObject("created_at", OffsetDateTime.class)),
                userId);
    }

    // ---------- Ortak yardımcılar ----------

    private long insertItem(String kind, Integer categoryId, Integer colorId, String brand,
                            String title, String description, String secretDetails) {
        return jdbc.queryForObject("""
                INSERT INTO items (kind, category_id, color_id, brand, title, description, secret_details)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                RETURNING item_id
                """, Long.class,
                kind, categoryId, colorId, blankToNull(brand), title.trim(),
                blankToNull(description), blankToNull(secretDetails));
    }

    /** docs/database.md 4.1: durum geçmişinde işlemi kimin yaptığı görünsün (sadece bu transaction için) */
    private void setActingUser(long userId) {
        jdbc.queryForObject("SELECT set_config('app.current_user_id', ?, true)",
                String.class, String.valueOf(userId));
    }

    private static String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private record OwnerAndStatus(long userId, String status) {
    }
}
