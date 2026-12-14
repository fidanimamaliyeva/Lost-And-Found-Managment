package com.lostfound.auth;

import com.lostfound.user.UserAccount;
import com.lostfound.user.UserQueries;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class CurrentUser {

    private final UserQueries users;

    public CurrentUser(UserQueries users) {
        this.users = users;
    }

    public long id(Authentication authentication) {
        return users.findByEmail(authentication.getName())
                .map(UserAccount::id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }
}
