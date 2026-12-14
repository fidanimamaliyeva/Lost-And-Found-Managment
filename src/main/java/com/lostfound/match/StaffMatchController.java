package com.lostfound.match;

import com.lostfound.auth.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

// /api/staff/** -> SecurityConfig'te sadece STAFF ve ADMIN
@RestController
@RequestMapping("/api/staff/matches")
public class StaffMatchController {

    private final StaffMatchService matches;
    private final CurrentUser currentUser;

    public StaffMatchController(StaffMatchService matches, CurrentUser currentUser) {
        this.matches = matches;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<StaffMatchView> list(@RequestParam(required = false) BigDecimal minScore, Authentication auth) {
        return matches.suggestions(currentUser.id(auth), minScore);
    }

    @GetMapping("/unmatched-lost")
    public UnmatchedLostView unmatchedLost(@RequestParam(required = false) Integer limit, Authentication auth) {
        return matches.unmatchedLost(currentUser.id(auth), limit);
    }

    @PostMapping("/{id}/confirm")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> confirm(@PathVariable long id, Authentication auth) {
        return Map.of("claimId", matches.confirm(currentUser.id(auth), id));
    }

    @PostMapping("/{id}/dismiss")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@PathVariable long id, Authentication auth) {
        matches.dismiss(currentUser.id(auth), id);
    }
}
