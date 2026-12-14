package com.lostfound.match;

import java.math.BigDecimal;

// matches.score_detail içindeki puanlar (toplam 100)
public record ScoreBreakdown(
        BigDecimal category,     // en fazla 25
        BigDecimal location,     // en fazla 20
        BigDecimal color,        // en fazla 15
        BigDecimal brand,        // en fazla 15
        BigDecimal date,         // en fazla 15
        BigDecimal description)  // en fazla 10
{
}
