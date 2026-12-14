package com.lostfound.claim;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// method: ID_CARD, PROOF_OF_PURCHASE, SECRET_DETAILS, OTHER
public record HandoverRequest(
        @NotBlank String method,
        @Size(max = 1000) String notes) {
}
