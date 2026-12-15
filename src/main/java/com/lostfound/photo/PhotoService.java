package com.lostfound.photo;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Eşya fotoğrafları. Dosyanın kendisi diskte (app.upload-dir), item_photos tablosunda sadece dosya adı tutulur.
 * Kim görebilir:  bulunan eşya depodaysa (IN_STORAGE / CLAIM_PENDING) herkes; aksi hâlde bildirimin sahibi ve personel.
 * Kim ekleyip silebilir: kayıp bildiriminde sahibi (bildirim açıkken); bulunan eşyada bulan kişi ve personel (eşya depodayken).
 */
@Service
public class PhotoService {

    public enum Kind { LOST, FOUND }

    /** İşlemi yapan kişi; giriş yapılmamışsa id null */
    public record Viewer(Long id, boolean staff) {
        static final Viewer ANONYMOUS = new Viewer(null, false);
    }

    /** Okunan fotoğraf dosyası */
    public record PhotoFile(byte[] bytes, MediaType type) {
    }

    static final int MAX_PER_ITEM = 4;
    static final long MAX_BYTES = 5L * 1024 * 1024;

    private final JdbcTemplate jdbc;
    private final Path root;

    public PhotoService(JdbcTemplate jdbc, @Value("${app.upload-dir:uploads}") String uploadDir) throws IOException {
        this.jdbc = jdbc;
        this.root = Paths.get(uploadDir).toAbsolutePath().normalize();
        Files.createDirectories(root);
    }

    // ---------- Listeleme ----------

    @Transactional(readOnly = true)
    public List<PhotoView> list(Kind kind, long reportId, Viewer viewer) {
        Target t = target(kind, reportId, false);
        if (!canView(t, viewer)) {
            throw notFound();   // varlığını da belli etmeyelim
        }
        return jdbc.query("""
                SELECT photo_id, uploaded_at FROM item_photos
                WHERE item_id = ?
                ORDER BY photo_id
                """,
                (rs, n) -> view(rs.getLong("photo_id"), rs.getObject("uploaded_at", OffsetDateTime.class)),
                t.itemId());
    }

    // ---------- Yükleme ----------

    @Transactional
    public List<PhotoView> upload(Kind kind, long reportId, List<MultipartFile> files, Viewer viewer) {
        if (files == null || files.isEmpty() || files.stream().allMatch(MultipartFile::isEmpty)) {
            throw badRequest("Lütfen en az bir fotoğraf seçin");
        }
        // FOR UPDATE: aynı anda iki yükleme 4 fotoğraf sınırını aşamasın
        Target t = target(kind, reportId, true);
        if (!canEdit(t, viewer)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bu bildirime fotoğraf ekleyemezsiniz");
        }
        Integer existing = jdbc.queryForObject(
                "SELECT count(*) FROM item_photos WHERE item_id = ?", Integer.class, t.itemId());
        long incoming = files.stream().filter(f -> !f.isEmpty()).count();
        if (existing + incoming > MAX_PER_ITEM) {
            throw badRequest("Bir eşyaya en fazla " + MAX_PER_ITEM + " fotoğraf eklenebilir (şu an " + existing + " tane var)");
        }

        List<Path> written = new ArrayList<>();
        List<PhotoView> result = new ArrayList<>();
        try {
            for (MultipartFile file : files) {
                if (file.isEmpty()) continue;
                if (file.getSize() > MAX_BYTES) {
                    throw badRequest("Her fotoğraf en fazla 5 MB olabilir");
                }
                byte[] bytes = file.getBytes();
                String ext = detectExtension(bytes);   // uzantıya değil dosyanın içeriğine bakıyoruz
                String name = UUID.randomUUID() + "." + ext;
                Path path = root.resolve(name);
                Files.write(path, bytes, StandardOpenOption.CREATE_NEW);
                written.add(path);

                result.add(jdbc.queryForObject("""
                        INSERT INTO item_photos (item_id, file_path)
                        VALUES (?, ?)
                        RETURNING photo_id, uploaded_at
                        """,
                        (rs, n) -> view(rs.getLong("photo_id"), rs.getObject("uploaded_at", OffsetDateTime.class)),
                        t.itemId(), name));
            }
            return result;
        } catch (IOException e) {
            deleteQuietly(written);
            throw new UncheckedIOException("Fotoğraf kaydedilemedi", e);
        } catch (RuntimeException e) {
            // Veritabanı kaydı geri alınacak; diske yazılan dosyalar da kalmasın
            deleteQuietly(written);
            throw e;
        }
    }

    // ---------- Dosyayı okuma ----------

    @Transactional(readOnly = true)
    public PhotoFile read(long photoId, Viewer viewer) {
        PhotoRow p = photo(photoId);
        if (!canView(p.target(), viewer)) {
            throw notFound();
        }
        Path path = resolve(p.fileName());
        try {
            byte[] bytes = Files.readAllBytes(path);
            MediaType type = p.fileName().toLowerCase().endsWith(".png") ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
            return new PhotoFile(bytes, type);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotoğraf dosyası bulunamadı");
        }
    }

    // ---------- Silme ----------

    @Transactional
    public void delete(long photoId, Viewer viewer) {
        PhotoRow p = photo(photoId);
        if (!canEdit(p.target(), viewer)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bu fotoğrafı silemezsiniz");
        }
        jdbc.update("DELETE FROM item_photos WHERE photo_id = ?", photoId);
        deleteQuietly(List.of(resolve(p.fileName())));
    }

    // ---------- Yetki kuralları ----------

    private static boolean canView(Target t, Viewer v) {
        if (t.kind() == Kind.FOUND && t.inStorage()) return true;
        return v.id() != null && (v.staff() || v.id() == t.ownerId());
    }

    private static boolean canEdit(Target t, Viewer v) {
        if (v.id() == null) return false;
        if (t.kind() == Kind.LOST) {
            return v.id() == t.ownerId() && "OPEN".equals(t.status());
        }
        return (v.staff() || v.id() == t.ownerId()) && t.inStorage();
    }

    // ---------- Sorgular ----------

    /** Bildirimin eşyası, sahibi ve durumu */
    private record Target(Kind kind, long itemId, long ownerId, String status) {
        boolean inStorage() {
            return "IN_STORAGE".equals(status) || "CLAIM_PENDING".equals(status);
        }
    }

    private record PhotoRow(String fileName, Target target) {
    }

    private Target target(Kind kind, long reportId, boolean lock) {
        String sql = (kind == Kind.LOST
                ? "SELECT item_id, user_id AS owner_id, status FROM lost_reports WHERE lost_report_id = ?"
                : "SELECT item_id, finder_user_id AS owner_id, status FROM found_reports WHERE found_report_id = ?")
                + (lock ? " FOR UPDATE" : "");
        List<Target> rows = jdbc.query(sql,
                (rs, n) -> new Target(kind, rs.getLong("item_id"), rs.getLong("owner_id"), rs.getString("status")),
                reportId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Bildirim bulunamadı");
        }
        return rows.get(0);
    }

    private PhotoRow photo(long photoId) {
        // Bir eşya ya kayıp ya bulunan bildirimine bağlıdır; ikisini de LEFT JOIN ile deneriz
        List<PhotoRow> rows = jdbc.query("""
                SELECT p.file_path, p.item_id,
                       lr.user_id        AS lost_owner,  lr.status AS lost_status,
                       fr.finder_user_id AS found_owner, fr.status AS found_status
                FROM item_photos p
                LEFT JOIN lost_reports  lr ON lr.item_id = p.item_id
                LEFT JOIN found_reports fr ON fr.item_id = p.item_id
                WHERE p.photo_id = ?
                """,
                (rs, n) -> {
                    boolean found = rs.getString("found_status") != null;
                    Target t = found
                            ? new Target(Kind.FOUND, rs.getLong("item_id"), rs.getLong("found_owner"), rs.getString("found_status"))
                            : new Target(Kind.LOST, rs.getLong("item_id"), rs.getLong("lost_owner"), rs.getString("lost_status"));
                    return new PhotoRow(rs.getString("file_path"), t);
                },
                photoId);
        if (rows.isEmpty()) {
            throw notFound();
        }
        return rows.get(0);
    }

    // ---------- Yardımcılar ----------

    private static PhotoView view(long id, OffsetDateTime uploadedAt) {
        return new PhotoView(id, "/api/photos/" + id, uploadedAt);
    }

    /** JPEG: FF D8 FF, PNG: 89 50 4E 47 0D 0A 1A 0A */
    private static String detectExtension(byte[] b) {
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
                && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) {
            return "png";
        }
        throw badRequest("Sadece JPG veya PNG fotoğraf yüklenebilir");
    }

    /** Dosya adı veritabanından gelse de klasörün dışına çıkamasın */
    private Path resolve(String fileName) {
        Path p = root.resolve(fileName).normalize();
        if (!p.startsWith(root)) {
            throw notFound();
        }
        return p;
    }

    private static void deleteQuietly(List<Path> paths) {
        for (Path p : paths) {
            try {
                Files.deleteIfExists(p);
            } catch (IOException ignored) {
                // silinemeyen dosya sadece yer kaplar; işlemi bozmasın
            }
        }
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotoğraf bulunamadı");
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
