package com.lostfound.search;

import java.time.LocalDate;

// v_public_found_items görünümünün bir satırı: gizli detay ve kişisel bilgi içermez
public record PublicFoundItem(
        long id,
        String title,
        String description,
        String parentCategory,
        String category,
        String color,
        String brand,
        String foundLocation,
        LocalDate foundDate,
        String status,
        Long coverPhotoId) {   // ilk fotoğrafın numarası; fotoğraf yoksa null
}
