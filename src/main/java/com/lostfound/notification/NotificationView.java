package com.lostfound.notification;

import java.time.OffsetDateTime;

public record NotificationView(
        long id,
        String type,
        Long matchId,
        Long claimId,
        String message,
        boolean read,
        OffsetDateTime createdAt) {
}
