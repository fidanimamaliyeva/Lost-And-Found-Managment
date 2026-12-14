package com.lostfound.report;

import java.time.OffsetDateTime;

public record FoundReportSummary(
        long id,
        long itemId,
        String title,
        String category,
        String color,
        String location,
        String storageLocation,
        OffsetDateTime foundAt,
        String status,
        int matchCount,
        OffsetDateTime createdAt) {
}
