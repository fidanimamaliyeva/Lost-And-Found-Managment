package com.lostfound.stats;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional(readOnly = true)
public class StatsService {

    private static final int DEFAULT_LIMIT = 10;
    private static final int MAX_LIMIT = 50;

    private final JdbcTemplate jdbc;

    public StatsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Stats.Dashboard dashboard() {
        return jdbc.queryForObject("SELECT * FROM v_admin_dashboard", (rs, rowNum) -> new Stats.Dashboard(
                rs.getLong("total_users"),
                rs.getLong("total_lost"),
                rs.getLong("open_lost"),
                rs.getLong("total_found"),
                rs.getLong("in_storage"),
                rs.getLong("open_matches"),
                rs.getLong("pending_claims"),
                rs.getLong("total_handovers"),
                rs.getBigDecimal("avg_hours_to_handover")));
    }

    public List<Stats.CategoryStat> categories() {
        return jdbc.query("SELECT * FROM v_category_stats ORDER BY lost_count DESC, category",
                (rs, rowNum) -> new Stats.CategoryStat(
                        rs.getString("category"),
                        rs.getLong("lost_count"),
                        rs.getLong("found_count"),
                        rs.getLong("handed_over_count"),
                        rs.getBigDecimal("return_rate_pct")));
    }

    public List<Stats.LocationStat> locations(Integer limit) {
        int n = (limit == null || limit < 1) ? DEFAULT_LIMIT : Math.min(limit, MAX_LIMIT);
        return jdbc.query("SELECT * FROM v_location_hotspots ORDER BY lost_rank, location LIMIT ?",
                (rs, rowNum) -> new Stats.LocationStat(
                        rs.getInt("location_id"),
                        rs.getString("location"),
                        rs.getLong("lost_count"),
                        rs.getLong("found_count"),
                        rs.getLong("lost_rank")),
                n);
    }

    public List<Stats.MonthlyStat> monthly() {
        return jdbc.query("SELECT * FROM v_monthly_stats ORDER BY month",
                (rs, rowNum) -> new Stats.MonthlyStat(
                        rs.getString("month"),
                        rs.getLong("lost_count"),
                        rs.getLong("found_count"),
                        rs.getLong("handover_count")));
    }
}
