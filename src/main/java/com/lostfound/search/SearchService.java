package com.lostfound.search;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Service
public class SearchService {

    private static final int DEFAULT_SIZE = 20;
    private static final int MAX_SIZE = 100;

    private static final String COLUMNS = """
            v.found_report_id, v.title, v.description, v.parent_category, v.category,
            v.color, v.brand, v.found_location, v.found_date, v.status,
            (SELECT min(ph.photo_id)
               FROM found_reports f2
               JOIN item_photos ph ON ph.item_id = f2.item_id
              WHERE f2.found_report_id = v.found_report_id) AS cover_photo_id
            """;

    private static final RowMapper<PublicFoundItem> ROW_MAPPER = (rs, rowNum) -> new PublicFoundItem(
            rs.getLong("found_report_id"),
            rs.getString("title"),
            rs.getString("description"),
            rs.getString("parent_category"),
            rs.getString("category"),
            rs.getString("color"),
            rs.getString("brand"),
            rs.getString("found_location"),
            rs.getObject("found_date", LocalDate.class),
            rs.getString("status"),
            rs.getObject("cover_photo_id", Long.class));

    private final JdbcTemplate jdbc;

    public SearchService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public PageResponse<PublicFoundItem> search(String q, String category, String color, String location,
                                                LocalDate from, LocalDate to,
                                                Integer page, Integer size) {
        // Bulunan eşyaların tamamı tek seferde gezilemesin (sahte talepleri zorlaştırır): kategori zorunlu
        if (!hasText(category)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lütfen önce bir kategori seçin");
        }
        if (from != null && to != null && from.isAfter(to)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Başlangıç tarihi bitişten sonra olamaz");
        }

        int pageNo = (page == null || page < 0) ? 0 : page;
        int pageSize = (size == null || size < 1) ? DEFAULT_SIZE : Math.min(size, MAX_SIZE);

        // Filtreleri adım adım ekliyoruz; değerler her zaman ? parametresi olarak gider (SQL injection'a karşı)
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        List<Object> args = new ArrayList<>();

        // Üst kategori seçilirse alt kategoriler de gelsin
        where.append(" AND (v.category = ? OR v.parent_category = ?)");
        args.add(category.trim());
        args.add(category.trim());

        if (hasText(q)) {
            String like = contains(q);
            where.append(" AND (v.title ILIKE ? OR v.description ILIKE ?)");
            args.add(like);
            args.add(like);
        }
        if (hasText(color)) {
            where.append(" AND v.color = ?");
            args.add(color.trim());
        }
        if (hasText(location)) {
            where.append(" AND v.found_location ILIKE ?");
            args.add(contains(location));
        }
        if (from != null) {
            where.append(" AND v.found_date >= ?");
            args.add(from);
        }
        if (to != null) {
            where.append(" AND v.found_date <= ?");
            args.add(to);
        }

        Long total = jdbc.queryForObject(
                "SELECT count(*) FROM v_public_found_items v" + where, Long.class, args.toArray());

        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(pageSize);
        pageArgs.add((long) pageNo * pageSize);

        List<PublicFoundItem> items = jdbc.query(
                "SELECT " + COLUMNS + " FROM v_public_found_items v" + where
                        + " ORDER BY v.found_date DESC, v.found_report_id DESC LIMIT ? OFFSET ?",
                ROW_MAPPER, pageArgs.toArray());

        int totalPages = (int) Math.ceil((double) total / pageSize);
        return new PageResponse<>(items, pageNo, pageSize, total, totalPages);
    }

    @Transactional(readOnly = true)
    public PublicFoundItem findById(long id) {
        List<PublicFoundItem> rows = jdbc.query(
                "SELECT " + COLUMNS + " FROM v_public_found_items v WHERE v.found_report_id = ?",
                ROW_MAPPER, id);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Eşya bulunamadı");
        }
        return rows.get(0);
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    /** "cüz" -> "%cüz%"; kullanıcının yazdığı % ve _ karakterleri joker sayılmasın diye kaçırılır */
    private static String contains(String s) {
        String escaped = s.trim()
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escaped + "%";
    }
}
