package com.lostfound.claim;

import java.time.OffsetDateTime;

// Talep edenin gördüğü hâli
public record ClaimView(
        long id,
        String status,
        long foundReportId,
        String foundTitle,
        Long lostReportId,
        Long matchId,
        String proofText,
        String rejectReason,
        OffsetDateTime createdAt,
        OffsetDateTime reviewedAt,
        OffsetDateTime handedOverAt) {
}
