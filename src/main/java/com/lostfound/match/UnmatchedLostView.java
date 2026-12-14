package com.lostfound.match;

import java.time.OffsetDateTime;
import java.util.List;

// Açık olup henüz hiçbir depo eşyasıyla eşleşmemiş kayıp bildirimleri
public record UnmatchedLostView(long total, List<Item> items) {

    public record Item(
            long id,
            String title,
            String category,
            String color,
            String brand,
            String location,
            OffsetDateTime lostFrom,
            OffsetDateTime lostTo,
            String ownerName,
            String ownerEmail,
            OffsetDateTime createdAt) {
    }
}
