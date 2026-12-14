package com.lostfound.match;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

public record MatchView(
        long matchId,
        String status,
        BigDecimal score,
        String level,
        int rank,
        ScoreBreakdown breakdown,
        // Kullanıcının kendi kayıp bildirimi
        long lostReportId,
        String lostTitle,
        String lostStatus,
        // Eşleşen bulunan eşya (sadece herkese açık bilgiler)
        long foundReportId,
        String foundTitle,
        String foundCategory,
        String foundColor,
        String foundBrand,
        String foundLocation,
        LocalDate foundDate,
        String foundStatus,
        OffsetDateTime createdAt) {
}
