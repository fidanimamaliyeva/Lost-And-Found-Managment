package com.lostfound.match;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

// Personelin gördüğü eşleşme önerisi: iki tarafın gizli ayrıntıları ve yolcunun iletişim bilgisi dahil
public record StaffMatchView(
        long matchId,
        BigDecimal score,
        String level,
        int rank,
        ScoreBreakdown breakdown,
        // Yolcunun kayıp bildirimi
        long lostReportId,
        String lostTitle,
        String lostDescription,
        String lostSecretDetails,
        String lostCategory,
        String lostColor,
        String lostBrand,
        String lostLocation,
        OffsetDateTime lostFrom,
        OffsetDateTime lostTo,
        String ownerName,
        String ownerEmail,
        String ownerPhone,
        // Depodaki aday eşya
        long foundReportId,
        String foundTitle,
        String foundDescription,
        String foundSecretDetails,
        String foundCategory,
        String foundColor,
        String foundBrand,
        String foundLocation,
        String storageLocation,
        OffsetDateTime foundAt) {
}
