package com.lostfound.config;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;

import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    // Mesajdaki kısıt adını bulur: "uq_...", "chk_...", "fk_..." (PostgreSQL'in dilinden bağımsız)
    private static final Pattern CONSTRAINT = Pattern.compile("\"((?:uq|chk|fk)_[a-z0-9_]+)\"");
    // "ERROR:  ..." veya "HATA:  ..." önekini siler
    private static final Pattern SEVERITY_PREFIX = Pattern.compile("^[A-ZÇĞİÖŞÜ]+:\\s+");

    // Kısıt adı -> kullanıcıya gösterilecek mesaj
    private static final Map<String, String> FRIENDLY = Map.ofEntries(
            Map.entry("uq_users_email_lower", "Bu e-posta ile kayıtlı bir hesap var"),
            Map.entry("uq_claims_one_per_user", "Bu eşya için zaten bir talebiniz var"),
            Map.entry("uq_claims_one_approved", "Bu eşya için onaylanmış başka bir talep var"),
            Map.entry("uq_handovers_claim", "Bu talep için teslim zaten yapılmış"),
            Map.entry("chk_claims_proof", "Sahiplik açıklaması en az 10 karakter olmalı"),
            Map.entry("chk_claims_not_self_review", "Kendi talebinizi inceleyemezsiniz"),
            Map.entry("chk_claims_reject_reason", "Reddetme gerekçesi zorunlu"),
            Map.entry("chk_lost_reports_max_range", "Kaybolma aralığı en fazla 30 gün olabilir"),
            Map.entry("chk_lost_reports_not_future", "Kaybolma zamanı gelecekte olamaz"),
            Map.entry("chk_found_reports_not_future", "Bulunma zamanı gelecekte olamaz"),
            Map.entry("chk_handovers_method", "Geçersiz doğrulama yöntemi"),
            Map.entry("chk_item_photos_ext", "Sadece JPG veya PNG fotoğraf yüklenebilir"));

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ApiError> handleStatus(ResponseStatusException e, HttpServletRequest req) {
        String message = e.getReason() != null ? e.getReason() : reasonPhrase(e.getStatusCode());
        return build(e.getStatusCode(), message, null, req);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException e, HttpServletRequest req) {
        Map<String, String> fields = new LinkedHashMap<>();
        e.getBindingResult().getFieldErrors()
                .forEach(fe -> fields.putIfAbsent(fe.getField(), fe.getDefaultMessage()));
        return build(HttpStatus.BAD_REQUEST, "Gönderilen bilgilerde hata var", fields, req);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ApiError> handleUnreadable(HttpMessageNotReadableException e, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "İstek gövdesi okunamadı (JSON biçimini ve alan tiplerini kontrol edin)", null, req);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<ApiError> handleTypeMismatch(MethodArgumentTypeMismatchException e, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Geçersiz parametre: " + e.getName(), null, req);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiError> handleTooLarge(MaxUploadSizeExceededException e, HttpServletRequest req) {
        return build(HttpStatus.PAYLOAD_TOO_LARGE, "Her fotoğraf en fazla 5 MB olabilir", null, req);
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    ResponseEntity<ApiError> handleMissingPart(MissingServletRequestPartException e, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Lütfen en az bir fotoğraf seçin", null, req);
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<ApiError> handleDatabase(DataAccessException e, HttpServletRequest req) {
        SQLException sql = findSqlException(e);
        String state = sql != null ? sql.getSQLState() : null;
        String rawMessage = sql != null && sql.getMessage() != null ? sql.getMessage() : "";

        HttpStatus status = switch (state == null ? "" : state) {
            case "23505" -> HttpStatus.CONFLICT;                       // unique_violation
            case "23514", "23503", "23502", "22P02", "22001",          // check, FK, not null, tip, uzunluk
                 "P0001" -> HttpStatus.BAD_REQUEST;                    // prosedürün RAISE EXCEPTION'ı
            case "42501" -> HttpStatus.FORBIDDEN;                      // insufficient_privilege
            default -> HttpStatus.INTERNAL_SERVER_ERROR;
        };

        String constraint = findConstraint(rawMessage);
        String message;
        if (status == HttpStatus.INTERNAL_SERVER_ERROR) {
            log.error("Beklenmeyen veritabanı hatası (SQLSTATE {})", state, e);
            message = "Beklenmeyen bir veritabanı hatası oluştu";
        } else if (constraint != null && FRIENDLY.containsKey(constraint)) {
            message = FRIENDLY.get(constraint);
        } else if ("23503".equals(state)) {
            message = "İlişkili kayıt bulunamadı (kategori, renk, konum veya kullanıcı bilgisini kontrol edin)";
        } else if (constraint != null) {
            message = "Geçersiz değer (" + constraint + ")";
        } else {
            // Trigger ve prosedürlerin kendi Türkçe mesajı
            message = cleanDbMessage(rawMessage);
        }
        return build(status, message, null, req);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiError> handleOther(Exception e, HttpServletRequest req) {
        // Spring'in kendi hataları (404 adres yok, 405 yanlış metot...) kendi durum kodunu taşır
        if (e instanceof ErrorResponse er) {
            String detail = er.getBody().getDetail();
            return build(er.getStatusCode(), detail != null ? detail : reasonPhrase(er.getStatusCode()), null, req);
        }
        log.error("Beklenmeyen hata", e);
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Beklenmeyen bir hata oluştu", null, req);
    }

    // ---------- yardımcılar ----------

    private static ResponseEntity<ApiError> build(HttpStatusCode status, String message,
                                                  Map<String, String> fieldErrors, HttpServletRequest req) {
        ApiError body = new ApiError(status.value(), reasonPhrase(status), message, fieldErrors,
                req.getRequestURI(), OffsetDateTime.now());
        return ResponseEntity.status(status).body(body);
    }

    private static String reasonPhrase(HttpStatusCode status) {
        HttpStatus resolved = HttpStatus.resolve(status.value());
        return resolved != null ? resolved.getReasonPhrase() : String.valueOf(status.value());
    }

    private static SQLException findSqlException(Throwable t) {
        while (t != null) {
            if (t instanceof SQLException s) {
                return s;
            }
            t = t.getCause();
        }
        return null;
    }

    private static String findConstraint(String message) {
        Matcher m = CONSTRAINT.matcher(message);
        String found = null;
        while (m.find()) {
            found = m.group(1);
        }
        return found;
    }

    /** "ERROR: Bu eşya için talep açılamaz\n  Where: PL/pgSQL ..." -> "Bu eşya için talep açılamaz" */
    private static String cleanDbMessage(String message) {
        String firstLine = message.lines().findFirst().orElse("").trim();
        return SEVERITY_PREFIX.matcher(firstLine).replaceFirst("");
    }
}
