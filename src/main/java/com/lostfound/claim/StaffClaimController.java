package com.lostfound.claim;

import com.lostfound.auth.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

// SecurityConfig: /api/staff/** sadece STAFF ve ADMIN
@RestController
@RequestMapping("/api/staff/claims")
public class StaffClaimController {

    private final ClaimService claims;
    private final CurrentUser currentUser;

    public StaffClaimController(ClaimService claims, CurrentUser currentUser) {
        this.claims = claims;
        this.currentUser = currentUser;
    }

    /** ?status=PENDING&matched=true|false (ikisi de isteğe bağlı) */
    @GetMapping
    public List<StaffClaimView> list(@RequestParam(required = false) String status,
                                     @RequestParam(required = false) Boolean matched,
                                     Authentication auth) {
        return claims.staffClaims(currentUser.id(auth), status, matched);
    }

    @PostMapping("/{id}/approve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void approve(@PathVariable long id, Authentication auth) {
        claims.approve(currentUser.id(auth), id);
    }

    @PostMapping("/{id}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reject(@PathVariable long id, @Valid @RequestBody RejectRequest request, Authentication auth) {
        claims.reject(currentUser.id(auth), id, request);
    }

    @PostMapping("/{id}/handover")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void handover(@PathVariable long id, @Valid @RequestBody HandoverRequest request, Authentication auth) {
        claims.handover(currentUser.id(auth), id, request);
    }
}
