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

import java.util.List;

@RestController
@RequestMapping("/api/matches")
public class MatchController {

    private final MatchService matches;
    private final CurrentUser currentUser;

    public MatchController(MatchService matches, CurrentUser currentUser) {
        this.matches = matches;
        this.currentUser = currentUser;
    }

    @GetMapping("/mine")
    public List<MatchView> mine(@RequestParam(required = false) String status, Authentication auth) {
        return matches.myMatches(currentUser.id(auth), status);
    }

    @PostMapping("/{id}/dismiss")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@PathVariable long id, Authentication auth) {
        matches.dismiss(currentUser.id(auth), id);
    }
}
