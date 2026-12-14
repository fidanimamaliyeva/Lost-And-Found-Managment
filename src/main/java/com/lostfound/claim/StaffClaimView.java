package com.lostfound.claim;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

// Personelin gördüğü hâli: gizli ayrıntılar ve talep edenin iletişim bilgileri dahil
public record StaffClaimView(
        long id,
        String status,
        String proofText,
        String rejectReason,
        OffsetDateTime createdAt,
        OffsetDateTime reviewedAt,
        String claimantName,
        String claimantEmail,
        String claimantPhone,
        long foundReportId,
        String foundTitle,
        String foundDescription,
        String foundSecretDetails,
        String foundStatus,
        String foundLocation,
        String storageLocation,
        Long lostReportId,
        String lostTitle,
        String lostDescription,
        String lostSecretDetails,
        Long matchId,
        BigDecimal matchScore) {
}
