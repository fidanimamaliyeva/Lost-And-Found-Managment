package com.lostfound.claim;

import com.lostfound.auth.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/claims")
public class ClaimController {

    private final ClaimService claims;
    private final CurrentUser currentUser;

    public ClaimController(ClaimService claims, CurrentUser currentUser) {
        this.claims = claims;
        this.currentUser = currentUser;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ClaimView create(@Valid @RequestBody ClaimRequest request, Authentication auth) {
        return claims.create(currentUser.id(auth), request);
    }

    @GetMapping("/mine")
    public List<ClaimView> mine(Authentication auth) {
        return claims.mine(currentUser.id(auth));
    }
}
