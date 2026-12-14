package com.lostfound.stats;

import java.math.BigDecimal;

// Yönetici paneli cevapları; her biri bir görünümün satırına karşılık gelir
public final class Stats {

    private Stats() {
    }

    /** v_admin_dashboard (tek satır) */
    public record Dashboard(
            long totalUsers,
            long totalLost,
            long openLost,
            long totalFound,
            long inStorage,
            long openMatches,
            long pendingClaims,
            long totalHandovers,
            BigDecimal avgHoursToHandover) {
    }

    /** v_category_stats */
    public record CategoryStat(
            String category,
            long lostCount,
            long foundCount,
            long handedOverCount,
            BigDecimal returnRatePct) {
    }

    /** v_location_hotspots */
    public record LocationStat(
            int locationId,
            String location,
            long lostCount,
            long foundCount,
            long lostRank) {
    }

    /** v_monthly_stats */
    public record MonthlyStat(
            String month,
            long lostCount,
            long foundCount,
            long handoverCount) {
    }
}
