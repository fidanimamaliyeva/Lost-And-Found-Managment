package com.lostfound.notification;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.List;

@Service
public class NotificationService {

    private final JdbcTemplate jdbc;

    public NotificationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<NotificationView> mine(long userId, boolean unreadOnly) {
        String sql = """
                SELECT notification_id, type, match_id, claim_id, message, is_read, created_at
                FROM notifications
                WHERE user_id = ?
                """ + (unreadOnly ? " AND NOT is_read" : "") + """
                 ORDER BY created_at DESC
                 LIMIT 100
                """;
        return jdbc.query(sql, (rs, rowNum) -> new NotificationView(
                rs.getLong("notification_id"),
                rs.getString("type"),
                rs.getObject("match_id", Long.class),
                rs.getObject("claim_id", Long.class),
                rs.getString("message"),
                rs.getBoolean("is_read"),
                rs.getObject("created_at", OffsetDateTime.class)),
                userId);
    }

    @Transactional(readOnly = true)
    public long unreadCount(long userId) {
        Long n = jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE user_id = ? AND NOT is_read", Long.class, userId);
        return n == null ? 0 : n;
    }

    @Transactional
    public void markRead(long userId, long notificationId) {
        // user_id koşulu sayesinde kimse başkasının bildirimini değiştiremez
        int updated = jdbc.update(
                "UPDATE notifications SET is_read = true WHERE notification_id = ? AND user_id = ?",
                notificationId, userId);
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Bildirim bulunamadı");
        }
    }

    @Transactional
    public int markAllRead(long userId) {
        return jdbc.update("UPDATE notifications SET is_read = true WHERE user_id = ? AND NOT is_read", userId);
    }
}
