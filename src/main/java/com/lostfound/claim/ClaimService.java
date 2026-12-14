package com.lostfound.claim;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@Service
public class ClaimService {

    private static final Set<String> CLAIM_STATUSES = Set.of("PENDING", "APPROVED", "REJECTED", "CANCELLED");
    private static final Set<String> HANDOVER_METHODS = Set.of("ID_CARD", "PROOF_OF_PURCHASE", "SECRET_DETAILS", "OTHER");

    private static final String USER_CLAIM_SQL = """
            SELECT c.claim_id, c.status, c.found_report_id, fi.title AS found_title,
                   c.lost_report_id, c.match_id, c.proof_text, c.reject_reason,
                   c.created_at, c.reviewed_at,
                   (SELECT h.handed_over_at FROM handovers h WHERE h.claim_id = c.claim_id) AS handed_over_at
            FROM claims c
            JOIN found_reports fr ON fr.found_report_id = c.found_report_id
            JOIN items fi         ON fi.item_id = fr.item_id
            WHERE c.claimant_user_id = ?
            """;

    private static final RowMapper<ClaimView> USER_CLAIM_MAPPER = (rs, rowNum) -> new ClaimView(
            rs.getLong("claim_id"),
            rs.getString("status"),
            rs.getLong("found_report_id"),
            rs.getString("found_title"),
            rs.getObject("lost_report_id", Long.class),
            rs.getObject("match_id", Long.class),
            rs.getString("proof_text"),
            rs.getString("reject_reason"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("reviewed_at", OffsetDateTime.class),
            rs.getObject("handed_over_at", OffsetDateTime.class));

    private final JdbcTemplate jdbc;

    public ClaimService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ================= Kullanıcı =================

    @Transactional
    public ClaimView create(long userId, ClaimRequest r) {
        Long foundId;
        Long lostId;
        Long matchId = r.matchId();

        if (matchId != null) {
            List<long[]> rows = jdbc.query("""
                    SELECT m.found_report_id, m.lost_report_id, lr.user_id
                    FROM matches m
                    JOIN lost_reports lr ON lr.lost_report_id = m.lost_report_id
                    WHERE m.match_id = ?
                    """,
                    (rs, rowNum) -> new long[] {rs.getLong(1), rs.getLong(2), rs.getLong(3)},
                    matchId);
            if (rows.isEmpty() || rows.get(0)[2] != userId) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Eşleşme bulunamadı");
            }
            foundId = rows.get(0)[0];
            lostId = rows.get(0)[1];
        } else if (r.foundReportId() != null) {
            foundId = r.foundReportId();
            lostId = r.lostReportId();
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "matchId veya foundReportId gönderilmeli");
        }

        setActingUser(userId);
        // Trigger'lar: eşya talep edilebilir mi, kayıp bildirimi bu kullanıcının mı kontrol eder;
        // eşyayı CLAIM_PENDING, eşleşmeyi CONFIRMED yapar
        Long claimId = jdbc.queryForObject("""
                INSERT INTO claims (found_report_id, claimant_user_id, lost_report_id, match_id, proof_text)
                VALUES (?, ?, ?, ?, ?)
                RETURNING claim_id
                """, Long.class, foundId, userId, lostId, matchId, r.proofText().trim());

        return jdbc.query(USER_CLAIM_SQL + " AND c.claim_id = ?", USER_CLAIM_MAPPER, userId, claimId).get(0);
    }

    @Transactional(readOnly = true)
    public List<ClaimView> mine(long userId) {
        return jdbc.query(USER_CLAIM_SQL + " ORDER BY c.created_at DESC", USER_CLAIM_MAPPER, userId);
    }

    // ================= Personel =================

    /**
     * @param matched null = hepsi, true = sadece bir eşleşmeden açılan talepler,
     *                false = eşleşmesi olmayan (aramadan doğrudan açılan) talepler
     */
    @Transactional(readOnly = true)
    public List<StaffClaimView> staffClaims(long staffId, String status, Boolean matched) {
        StaffInfo staff = staffInfo(staffId);

        StringBuilder sql = new StringBuilder("""
                SELECT c.claim_id, c.status, c.proof_text, c.reject_reason, c.created_at, c.reviewed_at,
                       u.first_name || ' ' || u.last_name AS claimant_name,
                       u.email AS claimant_email, u.phone AS claimant_phone,
                       c.found_report_id, fi.title AS found_title, fi.description AS found_description,
                       fi.secret_details AS found_secret_details, fr.status AS found_status,
                       location_path(fr.location_id) AS found_location,
                       CASE WHEN fr.storage_location_id IS NULL THEN NULL
                            ELSE location_path(fr.storage_location_id) END AS storage_location,
                       c.lost_report_id, li.title AS lost_title, li.description AS lost_description,
                       li.secret_details AS lost_secret_details,
                       c.match_id, m.score AS match_score
                FROM claims c
                JOIN users u          ON u.user_id = c.claimant_user_id
                JOIN found_reports fr ON fr.found_report_id = c.found_report_id
                JOIN items fi         ON fi.item_id = fr.item_id
                JOIN locations fl     ON fl.location_id = fr.location_id
                LEFT JOIN lost_reports lr ON lr.lost_report_id = c.lost_report_id
                LEFT JOIN items li        ON li.item_id = lr.item_id
                LEFT JOIN matches m       ON m.match_id = c.match_id
                WHERE (?::boolean OR fl.organization_id = ?::integer)
                """);
        List<Object> args = new ArrayList<>();
        args.add(staff.admin());          // ADMIN her şeyi görür
        args.add(staff.organizationId()); // STAFF sadece kendi kurumunu

        if (status != null && !status.isBlank()) {
            String s = status.trim().toUpperCase();
            if (!CLAIM_STATUSES.contains(s)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Geçersiz durum. Kullanılabilir: PENDING, APPROVED, REJECTED, CANCELLED");
            }
            sql.append(" AND c.status = ?");
            args.add(s);
        }
        if (matched != null) {
            sql.append(matched ? " AND c.match_id IS NOT NULL" : " AND c.match_id IS NULL");
        }
        sql.append(" ORDER BY c.created_at LIMIT 200");

        return jdbc.query(sql.toString(), (rs, rowNum) -> new StaffClaimView(
                rs.getLong("claim_id"),
                rs.getString("status"),
                rs.getString("proof_text"),
                rs.getString("reject_reason"),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("reviewed_at", OffsetDateTime.class),
                rs.getString("claimant_name"),
                rs.getString("claimant_email"),
                rs.getString("claimant_phone"),
                rs.getLong("found_report_id"),
                rs.getString("found_title"),
                rs.getString("found_description"),
                rs.getString("found_secret_details"),
                rs.getString("found_status"),
                rs.getString("found_location"),
                rs.getString("storage_location"),
                rs.getObject("lost_report_id", Long.class),
                rs.getString("lost_title"),
                rs.getString("lost_description"),
                rs.getString("lost_secret_details"),
                rs.getObject("match_id", Long.class),
                rs.getBigDecimal("match_score")),
                args.toArray());
    }

    // Yetki kontrolü, durum değişiklikleri ve bildirimler prosedürlerin içinde (V6)

    @Transactional
    public void approve(long staffId, long claimId) {
        setActingUser(staffId);
        jdbc.update("CALL review_claim(?, ?, true)", claimId, staffId);
    }

    @Transactional
    public void reject(long staffId, long claimId, RejectRequest r) {
        setActingUser(staffId);
        jdbc.update("CALL review_claim(?, ?, false, ?)", claimId, staffId, r.reason().trim());
    }

    @Transactional
    public void handover(long staffId, long claimId, HandoverRequest r) {
        String method = r.method().trim().toUpperCase();
        if (!HANDOVER_METHODS.contains(method)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Geçersiz yöntem. Kullanılabilir: ID_CARD, PROOF_OF_PURCHASE, SECRET_DETAILS, OTHER");
        }
        setActingUser(staffId);
        if (r.notes() == null || r.notes().isBlank()) {
            jdbc.update("CALL complete_handover(?, ?, ?)", claimId, staffId, method);
        } else {
            jdbc.update("CALL complete_handover(?, ?, ?, ?)", claimId, staffId, method, r.notes().trim());
        }
    }

    // ================= Yardımcılar =================

    private record StaffInfo(boolean admin, Integer organizationId) {
    }

    private StaffInfo staffInfo(long userId) {
        return jdbc.queryForObject("""
                SELECT r.code, u.organization_id
                FROM users u JOIN roles r ON r.role_id = u.role_id
                WHERE u.user_id = ?
                """,
                (rs, rowNum) -> new StaffInfo(
                        "ADMIN".equals(rs.getString("code")),
                        rs.getObject("organization_id", Integer.class)),
                userId);
    }

    private void setActingUser(long userId) {
        jdbc.queryForObject("SELECT set_config('app.current_user_id', ?, true)", String.class, String.valueOf(userId));
    }
}
