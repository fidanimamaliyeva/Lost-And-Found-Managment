package com.lostfound.match;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * Personelin eşleşme önerilerini incelemesi.
 * Onaylama: yolcu adına talep açılır (claims trigger'ları eşyayı CLAIM_PENDING, eşleşmeyi CONFIRMED yapar)
 * ve aynı transaction'da review_claim prosedürüyle onaylanır (prosedür yolcuya bildirim gönderir).
 */
@Service
public class StaffMatchService {

    private final JdbcTemplate jdbc;

    public StaffMatchService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<StaffMatchView> suggestions(long staffId, BigDecimal minScore) {
        StaffInfo staff = staffInfo(staffId);
        BigDecimal min = minScore == null ? BigDecimal.valueOf(50) : minScore;

        return jdbc.query("""
                SELECT r.match_id, r.score, r.level, r.rank_for_lost,
                       (r.score_detail->>'kategori')::numeric AS s_category,
                       (r.score_detail->>'konum')::numeric    AS s_location,
                       (r.score_detail->>'renk')::numeric     AS s_color,
                       (r.score_detail->>'marka')::numeric    AS s_brand,
                       (r.score_detail->>'tarih')::numeric    AS s_date,
                       (r.score_detail->>'aciklama')::numeric AS s_description,
                       lr.lost_report_id, li.title AS lost_title, li.description AS lost_description,
                       li.secret_details AS lost_secret, lc.name AS lost_category, lco.name AS lost_color,
                       li.brand AS lost_brand, location_path(lr.location_id) AS lost_location,
                       lr.lost_from, lr.lost_to,
                       u.first_name || ' ' || u.last_name AS owner_name, u.email AS owner_email, u.phone AS owner_phone,
                       fr.found_report_id, fi.title AS found_title, fi.description AS found_description,
                       fi.secret_details AS found_secret, fc.name AS found_category, fco.name AS found_color,
                       fi.brand AS found_brand, location_path(fr.location_id) AS found_location,
                       CASE WHEN fr.storage_location_id IS NULL THEN NULL
                            ELSE location_path(fr.storage_location_id) END AS storage_location,
                       fr.found_at
                FROM v_match_rankings r
                JOIN lost_reports lr   ON lr.lost_report_id = r.lost_report_id
                JOIN items li          ON li.item_id = lr.item_id
                JOIN categories lc     ON lc.category_id = li.category_id
                LEFT JOIN colors lco   ON lco.color_id = li.color_id
                JOIN users u           ON u.user_id = lr.user_id
                JOIN found_reports fr  ON fr.found_report_id = r.found_report_id
                JOIN items fi          ON fi.item_id = fr.item_id
                JOIN categories fc     ON fc.category_id = fi.category_id
                LEFT JOIN colors fco   ON fco.color_id = fi.color_id
                JOIN locations fl      ON fl.location_id = fr.location_id
                WHERE r.status = 'SUGGESTED'
                  AND lr.status = 'OPEN'
                  AND fr.status = 'IN_STORAGE'
                  AND (?::boolean OR fl.organization_id = ?::integer)
                  AND r.score >= ?
                ORDER BY r.score DESC, r.match_id DESC
                LIMIT 100
                """,
                (rs, i) -> new StaffMatchView(
                        rs.getLong("match_id"),
                        rs.getBigDecimal("score"),
                        rs.getString("level"),
                        rs.getInt("rank_for_lost"),
                        new ScoreBreakdown(
                                rs.getBigDecimal("s_category"), rs.getBigDecimal("s_location"),
                                rs.getBigDecimal("s_color"), rs.getBigDecimal("s_brand"),
                                rs.getBigDecimal("s_date"), rs.getBigDecimal("s_description")),
                        rs.getLong("lost_report_id"),
                        rs.getString("lost_title"),
                        rs.getString("lost_description"),
                        rs.getString("lost_secret"),
                        rs.getString("lost_category"),
                        rs.getString("lost_color"),
                        rs.getString("lost_brand"),
                        rs.getString("lost_location"),
                        rs.getObject("lost_from", OffsetDateTime.class),
                        rs.getObject("lost_to", OffsetDateTime.class),
                        rs.getString("owner_name"),
                        rs.getString("owner_email"),
                        rs.getString("owner_phone"),
                        rs.getLong("found_report_id"),
                        rs.getString("found_title"),
                        rs.getString("found_description"),
                        rs.getString("found_secret"),
                        rs.getString("found_category"),
                        rs.getString("found_color"),
                        rs.getString("found_brand"),
                        rs.getString("found_location"),
                        rs.getString("storage_location"),
                        rs.getObject("found_at", OffsetDateTime.class)),
                staff.admin(), staff.organizationId(), min);
    }

    /** Açık ama aktif eşleşmesi (SUGGESTED / CONFIRMED) olmayan kayıp bildirimleri: "eşleşen eşya yok" */
    @Transactional(readOnly = true)
    public UnmatchedLostView unmatchedLost(long staffId, Integer limit) {
        StaffInfo staff = staffInfo(staffId);
        int n = (limit == null || limit < 1) ? 30 : Math.min(limit, 200);

        String where = """
                FROM lost_reports lr
                JOIN items i         ON i.item_id = lr.item_id
                JOIN categories c    ON c.category_id = i.category_id
                LEFT JOIN colors co  ON co.color_id = i.color_id
                JOIN users u         ON u.user_id = lr.user_id
                JOIN locations ll    ON ll.location_id = lr.location_id
                WHERE lr.status = 'OPEN'
                  AND NOT EXISTS (SELECT 1 FROM matches m
                                  WHERE m.lost_report_id = lr.lost_report_id
                                    AND m.status IN ('SUGGESTED', 'CONFIRMED'))
                  AND (?::boolean OR ll.organization_id = ?::integer)
                """;

        Long total = jdbc.queryForObject("SELECT count(*) " + where, Long.class,
                staff.admin(), staff.organizationId());

        List<UnmatchedLostView.Item> items = jdbc.query("""
                SELECT lr.lost_report_id, i.title, c.name AS category, co.name AS color, i.brand,
                       location_path(lr.location_id) AS location, lr.lost_from, lr.lost_to,
                       u.first_name || ' ' || u.last_name AS owner_name, u.email AS owner_email, lr.created_at
                """ + where + " ORDER BY lr.created_at DESC LIMIT ?",
                (rs, i) -> new UnmatchedLostView.Item(
                        rs.getLong("lost_report_id"),
                        rs.getString("title"),
                        rs.getString("category"),
                        rs.getString("color"),
                        rs.getString("brand"),
                        rs.getString("location"),
                        rs.getObject("lost_from", OffsetDateTime.class),
                        rs.getObject("lost_to", OffsetDateTime.class),
                        rs.getString("owner_name"),
                        rs.getString("owner_email"),
                        rs.getObject("created_at", OffsetDateTime.class)),
                staff.admin(), staff.organizationId(), n);

        return new UnmatchedLostView(total == null ? 0 : total, items);
    }

    /** Personel eşleşmenin doğru olduğuna karar verir: yolcu adına talep açılır ve onaylanır */
    @Transactional
    public long confirm(long staffId, long matchId) {
        MatchRow m = lockMatch(staffId, matchId);
        if (!"OPEN".equals(m.lostStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Kayıp bildirimi artık açık değil (durum: " + m.lostStatus() + ")");
        }
        if (!"IN_STORAGE".equals(m.foundStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Eşya şu an depoda değil (durum: " + m.foundStatus() + ")");
        }

        setActingUser(staffId);
        Long claimId = jdbc.queryForObject("""
                INSERT INTO claims (found_report_id, claimant_user_id, lost_report_id, match_id, proof_text)
                VALUES (?, ?, ?, ?, ?)
                RETURNING claim_id
                """, Long.class,
                m.foundReportId(), m.ownerId(), m.lostReportId(), matchId,
                "Personel eşleştirmesi: eşleşme #" + matchId + " (puan " + m.score() + ") incelenerek onaylandı.");

        // Onay, yetki kontrolü ve yolcuya bildirim prosedürün içinde
        jdbc.update("CALL review_claim(?, ?, true)", claimId, staffId);
        return claimId;
    }

    /** Personel eşleşmenin yanlış olduğuna karar verir */
    @Transactional
    public void dismiss(long staffId, long matchId) {
        lockMatch(staffId, matchId);
        setActingUser(staffId);
        jdbc.update("UPDATE matches SET status = 'DISMISSED' WHERE match_id = ?", matchId);
    }

    // ---------- yardımcılar ----------

    private record MatchRow(String status, BigDecimal score, long ownerId, String lostStatus, String foundStatus,
                            long lostReportId, long foundReportId, int organizationId) {
    }

    /** Eşleşmeyi kilitler; yoksa, başka kurumdaysa ya da zaten işlenmişse hata verir */
    private MatchRow lockMatch(long staffId, long matchId) {
        StaffInfo staff = staffInfo(staffId);
        List<MatchRow> rows = jdbc.query("""
                SELECT m.status, m.score, lr.user_id, lr.status AS lost_status, fr.status AS found_status,
                       m.lost_report_id, m.found_report_id, fl.organization_id
                FROM matches m
                JOIN lost_reports lr  ON lr.lost_report_id = m.lost_report_id
                JOIN found_reports fr ON fr.found_report_id = m.found_report_id
                JOIN locations fl     ON fl.location_id = fr.location_id
                WHERE m.match_id = ?
                FOR UPDATE OF m
                """,
                (rs, i) -> new MatchRow(rs.getString("status"), rs.getBigDecimal("score"), rs.getLong("user_id"),
                        rs.getString("lost_status"), rs.getString("found_status"),
                        rs.getLong("lost_report_id"), rs.getLong("found_report_id"), rs.getInt("organization_id")),
                matchId);

        if (rows.isEmpty()
                || (!staff.admin() && (staff.organizationId() == null || rows.get(0).organizationId() != staff.organizationId()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Eşleşme bulunamadı");
        }
        if (!"SUGGESTED".equals(rows.get(0).status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Bu eşleşme zaten işlenmiş (durum: " + rows.get(0).status() + ")");
        }
        return rows.get(0);
    }

    private record StaffInfo(boolean admin, Integer organizationId) {
    }

    private StaffInfo staffInfo(long userId) {
        return jdbc.queryForObject("""
                SELECT r.code, u.organization_id
                FROM users u JOIN roles r ON r.role_id = u.role_id
                WHERE u.user_id = ?
                """,
                (rs, i) -> new StaffInfo("ADMIN".equals(rs.getString("code")), rs.getObject("organization_id", Integer.class)),
                userId);
    }

    private void setActingUser(long userId) {
        jdbc.queryForObject("SELECT set_config('app.current_user_id', ?, true)", String.class, String.valueOf(userId));
    }
}
