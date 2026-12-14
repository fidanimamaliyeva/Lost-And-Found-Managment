package com.lostfound.user;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;

// Kullanıcılarla ilgili tüm SQL sorguları
@Component
public class UserQueries {

    private final JdbcTemplate jdbc;

    public UserQueries(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** lower(email) karşılaştırması uq_users_email_lower index'ini kullanır */
    public Optional<UserAccount> findByEmail(String email) {
        List<UserAccount> rows = jdbc.query("""
                SELECT u.user_id, r.code AS role, u.organization_id, u.first_name, u.last_name,
                       u.email, u.password_hash, u.phone, u.is_active
                FROM users u
                JOIN roles r ON r.role_id = u.role_id
                WHERE lower(u.email) = lower(?)
                """,
                (rs, i) -> new UserAccount(
                        rs.getLong("user_id"),
                        rs.getString("role"),
                        rs.getObject("organization_id", Integer.class),
                        rs.getString("first_name"),
                        rs.getString("last_name"),
                        rs.getString("email"),
                        rs.getString("password_hash"),
                        rs.getString("phone"),
                        rs.getBoolean("is_active")),
                email);
        return rows.stream().findFirst();
    }

    public boolean emailExists(String email) {
        Boolean exists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower(?))", Boolean.class, email);
        return Boolean.TRUE.equals(exists);
    }

    /** Yeni kullanıcı her zaman USER rolüyle eklenir */
    public long insertUser(String firstName, String lastName, String email, String passwordHash, String phone) {
        Long id = jdbc.queryForObject("""
                INSERT INTO users (role_id, first_name, last_name, email, password_hash, phone)
                VALUES ((SELECT role_id FROM roles WHERE code = 'USER'), ?, ?, ?, ?, ?)
                RETURNING user_id
                """, Long.class, firstName, lastName, email, passwordHash, phone);
        return id;
    }
}
