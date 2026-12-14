package com.lostfound.auth;

import com.lostfound.user.User;

// Şifre hash'i asla dışarı verilmez; sadece bu alanlar döner
public record UserResponse(
        Long id,
        String firstName,
        String lastName,
        String email,
        String phone,
        String role,
        Integer organizationId) {

    public static UserResponse from(User u) {
        return new UserResponse(
                u.getId(), u.getFirstName(), u.getLastName(), u.getEmail(),
                u.getPhone(), u.getRole().getCode(), u.getOrganizationId());
    }
}
