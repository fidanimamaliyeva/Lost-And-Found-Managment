package com.lostfound.lookup;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/lookups")
public class LookupController {

    private final JdbcTemplate jdbc;

    public LookupController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public LookupsResponse getAll() {
        List<Category> categories = jdbc.query(
                "SELECT category_id, parent_category_id, name FROM categories ORDER BY name",
                (rs, i) -> new Category(
                        rs.getInt("category_id"),
                        rs.getObject("parent_category_id", Integer.class),
                        rs.getString("name")));

        List<Color> colors = jdbc.query(
                "SELECT color_id, name FROM colors ORDER BY name",
                (rs, i) -> new Color(rs.getInt("color_id"), rs.getString("name")));

        List<Location> locations = jdbc.query("""
                SELECT location_id, organization_id, parent_location_id, name, location_type, latitude, longitude
                FROM locations
                ORDER BY name
                """,
                (rs, i) -> new Location(
                        rs.getInt("location_id"),
                        rs.getInt("organization_id"),
                        rs.getObject("parent_location_id", Integer.class),
                        rs.getString("name"),
                        rs.getString("location_type"),
                        rs.getObject("latitude", BigDecimal.class),
                        rs.getObject("longitude", BigDecimal.class)));

        return new LookupsResponse(categories, colors, locations);
    }
}
