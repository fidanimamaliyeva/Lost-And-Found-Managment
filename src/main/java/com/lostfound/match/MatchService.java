package com.lostfound.match;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@Service
public class MatchService {

    private static final Set<String> STATUSES = Set.of("SUGGESTED", "CONFIRMED");

    private final JdbcTemplate jdbc;

    public MatchService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<MatchView> myMatches(long userId, String status) {
        StringBuilder sql = new StringBuilder("""
                SELECT r.match_id, r.status, r.score, r.level, r.rank_for_lost, r.created_at,
                       (r.score_detail->>'kategori')::numeric AS s_category,
                       (r.score_detail->>'konum')::numeric    AS s_location,
                       (r.score_detail->>'renk')::numeric     AS s_color,
                       (r.score_detail->>'marka')::numeric    AS s_brand,
                       (r.score_detail->>'tarih')::numeric    AS s_date,
                       (r.score_detail->>'aciklama')::numeric AS s_description,
                       r.lost_report_id, li.title AS lost_title, lr.status AS lost_status,
                       r.found_report_id, f.title AS found_title, f.category AS found_category,
                       f.color AS found_color, f.brand AS found_brand, f.found_location,
                       f.found_date, f.status AS found_status
                FROM v_match_rankings r
                JOIN lost_reports lr ON lr.lost_report_id = r.lost_report_id
                JOIN items li        ON li.item_id = lr.item_id
                LEFT JOIN v_public_found_items f ON f.found_report_id = r.found_report_id
                WHERE lr.user_id = ?
                """);
        List<Object> args = new ArrayList<>();
        args.add(userId);

        if (status != null && !status.isBlank()) {
            String s = status.trim().toUpperCase();
            if (!STATUSES.contains(s)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Geçersiz durum. Kullanılabilir: SUGGESTED, CONFIRMED");
            }
            sql.append(" AND r.status = ?");
            args.add(s);
        }
        sql.append(" ORDER BY r.lost_report_id DESC, r.rank_for_lost");

        return jdbc.query(sql.toString(), (rs, rowNum) -> new MatchView(
                rs.getLong("match_id"),
                rs.getString("status"),
                rs.getBigDecimal("score"),
                rs.getString("level"),
                rs.getInt("rank_for_lost"),
                new ScoreBreakdown(
                        rs.getBigDecimal("s_category"),
                        rs.getBigDecimal("s_location"),
                        rs.getBigDecimal("s_color"),
                        rs.getBigDecimal("s_brand"),
                        rs.getBigDecimal("s_date"),
                        rs.getBigDecimal("s_description")),
                rs.getLong("lost_report_id"),
                rs.getString("lost_title"),
                rs.getString("lost_status"),
                rs.getLong("found_report_id"),
                rs.getString("found_title"),
                rs.getString("found_category"),
                rs.getString("found_color"),
                rs.getString("found_brand"),
                rs.getString("found_location"),
                rs.getObject("found_date", LocalDate.class),
                rs.getString("found_status"),
                rs.getObject("created_at", OffsetDateTime.class)),
                args.toArray());
    }

    @Transactional
    public void dismiss(long userId, long matchId) {
        List<String[]> rows = jdbc.query("""
                SELECT m.status, lr.user_id
                FROM matches m
                JOIN lost_reports lr ON lr.lost_report_id = m.lost_report_id
                WHERE m.match_id = ?
                FOR UPDATE OF m
                """,
                (rs, rowNum) -> new String[] {rs.getString("status"), String.valueOf(rs.getLong("user_id"))},
                matchId);

        // Başkasının eşleşmesini "yok" gibi gösteriyoruz (varlığını bile sızdırmamak için 404)
        if (rows.isEmpty() || Long.parseLong(rows.get(0)[1]) != userId) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Eşleşme bulunamadı");
        }
        if (!"SUGGESTED".equals(rows.get(0)[0])) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Sadece önerilen (SUGGESTED) eşleşmeler reddedilebilir");
        }

        jdbc.queryForObject("SELECT set_config('app.current_user_id', ?, true)", String.class, String.valueOf(userId));
        jdbc.update("UPDATE matches SET status = 'DISMISSED' WHERE match_id = ?", matchId);
    }
}
