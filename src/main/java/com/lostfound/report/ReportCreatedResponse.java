package com.lostfound.report;

public record ReportCreatedResponse(
        long reportId,
        long itemId,
        String status,
        int matchCount) {
}
