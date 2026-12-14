package com.lostfound.lookup;

import java.math.BigDecimal;

public record Location(Integer id, Integer organizationId, Integer parentId, String name,
                       String type, BigDecimal latitude, BigDecimal longitude) {
}
