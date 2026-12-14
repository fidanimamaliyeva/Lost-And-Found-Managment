package com.lostfound.report;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.OffsetDateTime;

public record LostReportRequest(
        @NotNull Integer categoryId,
        Integer colorId,
        @Size(max = 60) String brand,
        @NotBlank @Size(max = 120) String title,
        @Size(max = 2000) String description,
        @Size(max = 1000) String secretDetails,
        @NotNull Integer locationId,
        @NotNull OffsetDateTime lostFrom,
        @NotNull OffsetDateTime lostTo) {
}
