package com.lostfound.auth;

import com.lostfound.user.UserAccount;

// Şifre hash'i asla dışarı verilmez; sadece bu alanlar döner
public record UserResponse(
        Long id,
        String firstName,
        String lastName,
        String email,
        String phone,
        String role,
        Integer organizationId) {

    public static UserResponse from(UserAccount u) {
        return new UserResponse(u.id(), u.firstName(), u.lastName(), u.email(),
                u.phone(), u.role(), u.organizationId());
    }
}
