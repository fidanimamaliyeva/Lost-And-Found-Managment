package com.lostfound.report;

import java.time.OffsetDateTime;

public record LostReportSummary(
        long id,
        long itemId,
        String title,
        String category,
        String color,
        String location,
        OffsetDateTime lostFrom,
        OffsetDateTime lostTo,
        String status,
        int matchCount,
        OffsetDateTime createdAt) {
}
