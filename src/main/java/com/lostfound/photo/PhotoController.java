package com.lostfound.photo;

import com.lostfound.auth.CurrentUser;
import com.lostfound.photo.PhotoService.Kind;
import com.lostfound.photo.PhotoService.PhotoFile;
import com.lostfound.photo.PhotoService.Viewer;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api")
public class PhotoController {

    private final PhotoService photos;
    private final CurrentUser currentUser;

    public PhotoController(PhotoService photos, CurrentUser currentUser) {
        this.photos = photos;
        this.currentUser = currentUser;
    }

    // Kayıp bildirimi fotoğrafları (sadece sahibi ve personel)
    @GetMapping("/lost-reports/{id}/photos")
    public List<PhotoView> lostPhotos(@PathVariable long id, Authentication auth) {
        return photos.list(Kind.LOST, id, viewer(auth));
    }

    @PostMapping(path = "/lost-reports/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public List<PhotoView> uploadLost(@PathVariable long id, @RequestParam("files") List<MultipartFile> files,
                                      Authentication auth) {
        return photos.upload(Kind.LOST, id, files, viewer(auth));
    }

    // Bulunan eşya fotoğrafları (depodaysa herkese açık)
    @GetMapping("/found-reports/{id}/photos")
    public List<PhotoView> foundPhotos(@PathVariable long id, Authentication auth) {
        return photos.list(Kind.FOUND, id, viewer(auth));
    }

    @PostMapping(path = "/found-reports/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public List<PhotoView> uploadFound(@PathVariable long id, @RequestParam("files") List<MultipartFile> files,
                                       Authentication auth) {
        return photos.upload(Kind.FOUND, id, files, viewer(auth));
    }

    // Dosyanın kendisi
    @GetMapping("/photos/{id}")
    public ResponseEntity<byte[]> file(@PathVariable long id, Authentication auth) {
        PhotoFile f = photos.read(id, viewer(auth));
        return ResponseEntity.ok()
                .contentType(f.type())
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .body(f.bytes());
    }

    @DeleteMapping("/photos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id, Authentication auth) {
        photos.delete(id, viewer(auth));
    }

    private Viewer viewer(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            return Viewer.ANONYMOUS;
        }
        boolean staff = auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_STAFF".equals(a.getAuthority()) || "ROLE_ADMIN".equals(a.getAuthority()));
        return new Viewer(currentUser.id(auth), staff);
    }
}
