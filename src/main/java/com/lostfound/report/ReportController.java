package com.lostfound.report;

import com.lostfound.auth.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
public class ReportController {

    private final ReportService reports;
    private final CurrentUser currentUser;

    public ReportController(ReportService reports, CurrentUser currentUser) {
        this.reports = reports;
        this.currentUser = currentUser;
    }

    @PostMapping("/lost-reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ReportCreatedResponse createLost(@Valid @RequestBody LostReportRequest request,
                                            Authentication auth) {
        return reports.createLost(currentUser.id(auth), request);
    }

    @GetMapping("/lost-reports/mine")
    public List<LostReportSummary> myLost(Authentication auth) {
        return reports.myLost(currentUser.id(auth));
    }

    @PostMapping("/lost-reports/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelLost(@PathVariable long id, Authentication auth) {
        reports.cancelLost(currentUser.id(auth), id);
    }

    @PostMapping("/found-reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ReportCreatedResponse createFound(@Valid @RequestBody FoundReportRequest request,
                                             Authentication auth) {
        return reports.createFound(currentUser.id(auth), request);
    }

    @GetMapping("/found-reports/mine")
    public List<FoundReportSummary> myFound(Authentication auth) {
        return reports.myFound(currentUser.id(auth));
    }
}
