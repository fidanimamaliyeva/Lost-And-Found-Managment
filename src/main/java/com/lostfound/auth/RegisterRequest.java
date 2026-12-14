package com.lostfound.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

// Arayüzdeki kayıt kurallarının aynısı; arayüz atlatılsa bile geçerli
public record RegisterRequest(
        @NotBlank @Size(max = 60)
        @Pattern(regexp = "^[\\p{L} ]+$", message = "Ad sadece harflerden oluşabilir")
        String firstName,

        @NotBlank @Size(max = 60)
        @Pattern(regexp = "^[\\p{L} ]+$", message = "Soyad sadece harflerden oluşabilir")
        String lastName,

        @NotBlank
        @Pattern(regexp = "^[a-z0-9._-]{1,25}@(gmail|hotmail|outlook|yahoo|icloud)\\.com$",
                 message = "E-posta, @ öncesi en fazla 25 karakter ve gmail, hotmail, outlook, yahoo veya icloud uzantılı .com adresi olmalı")
        String email,

        @NotBlank @Size(min = 8, max = 72)
        String password,

        // Ülke kodu + numara, ör. "+90 532 123 45 67"
        @Size(max = 20)
        @Pattern(regexp = "^\\+[0-9]{1,4} [0-9 ()-]{6,16}$", message = "Telefon numarası geçersiz")
        String phone) {
}
