package com.lostfound.config;

import java.time.OffsetDateTime;
import java.util.Map;

// Uygulamadaki bütün hatalar bu biçimde döner
public record ApiError(
        int status,
        String error,
        String message,
        Map<String, String> fieldErrors,
        String path,
        OffsetDateTime timestamp) {
}
