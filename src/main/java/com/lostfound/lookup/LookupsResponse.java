package com.lostfound.lookup;

import java.util.List;

public record LookupsResponse(
        List<Category> categories,
        List<Color> colors,
        List<Location> locations) {
}
