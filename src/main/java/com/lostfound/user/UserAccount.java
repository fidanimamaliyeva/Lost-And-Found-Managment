package com.lostfound.user;

// users + roles tablolarından okunan bir kullanıcı
public record UserAccount(
        long id,
        String role,
        Integer organizationId,
        String firstName,
        String lastName,
        String email,
        String passwordHash,
        String phone,
        boolean active) {
}
