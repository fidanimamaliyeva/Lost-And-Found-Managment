package com.lostfound.photo;

import java.time.OffsetDateTime;

// Fotoğrafın dışarıya gösterilen hâli: diskteki yol gizli, sadece numara ve adres
public record PhotoView(long id, String url, OffsetDateTime uploadedAt) {
}
