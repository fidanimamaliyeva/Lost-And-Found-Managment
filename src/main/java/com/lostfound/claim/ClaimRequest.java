package com.lostfound.claim;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// matchId verilirse bulunan ve kayıp bildirimi eşleşmeden alınır; verilmezse foundReportId zorunlu
public record ClaimRequest(
        Long matchId,
        Long foundReportId,
        Long lostReportId,
        @NotBlank @Size(min = 10, max = 2000) String proofText) {
}
