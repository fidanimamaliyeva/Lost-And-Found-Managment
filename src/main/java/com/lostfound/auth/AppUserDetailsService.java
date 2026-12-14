package com.lostfound.auth;

import com.lostfound.user.UserAccount;
import com.lostfound.user.UserQueries;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class AppUserDetailsService implements UserDetailsService {

    private final UserQueries users;

    public AppUserDetailsService(UserQueries users) {
        this.users = users;
    }

    @Override
    public UserDetails loadUserByUsername(String email) {
        UserAccount u = users.findByEmail(email.trim())
                .orElseThrow(() -> new UsernameNotFoundException("Kullanıcı bulunamadı"));

        return User.withUsername(u.email())
                .password(u.passwordHash())
                .roles(u.role())            // USER -> ROLE_USER
                .disabled(!u.active())
                .build();
    }
}
