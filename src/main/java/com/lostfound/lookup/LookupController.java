package com.lostfound.lookup;

import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/lookups")
public class LookupController {

    private final CategoryRepository categories;
    private final ColorRepository colors;
    private final LocationRepository locations;

    public LookupController(CategoryRepository categories,
                            ColorRepository colors,
                            LocationRepository locations) {
        this.categories = categories;
        this.colors = colors;
        this.locations = locations;
    }

    @GetMapping
    public LookupsResponse getAll() {
        Sort byName = Sort.by("name");
        return new LookupsResponse(
                categories.findAll(byName),
                colors.findAll(byName),
                locations.findAll(byName));
    }
}
