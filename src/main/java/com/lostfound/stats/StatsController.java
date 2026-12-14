package com.lostfound.stats;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

// /api/staff/** -> SecurityConfig'te sadece STAFF ve ADMIN
@RestController
@RequestMapping("/api/staff/stats")
public class StatsController {

    private final StatsService stats;

    public StatsController(StatsService stats) {
        this.stats = stats;
    }

    @GetMapping("/dashboard")
    public Stats.Dashboard dashboard() {
        return stats.dashboard();
    }

    @GetMapping("/categories")
    public List<Stats.CategoryStat> categories() {
        return stats.categories();
    }

    @GetMapping("/locations")
    public List<Stats.LocationStat> locations(@RequestParam(required = false) Integer limit) {
        return stats.locations(limit);
    }

    @GetMapping("/monthly")
    public List<Stats.MonthlyStat> monthly() {
        return stats.monthly();
    }
}
