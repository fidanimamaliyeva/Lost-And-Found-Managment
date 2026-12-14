package com.lostfound.lookup;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.math.BigDecimal;

@Entity
@Immutable
@Table(name = "locations")
public class Location {

    @Id
    @Column(name = "location_id")
    private Integer id;

    @Column(name = "organization_id", nullable = false)
    private Integer organizationId;

    @Column(name = "parent_location_id")
    private Integer parentId;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "location_type", nullable = false)
    private String type;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    protected Location() {
    }

    public Integer getId() { return id; }
    public Integer getOrganizationId() { return organizationId; }
    public Integer getParentId() { return parentId; }
    public String getName() { return name; }
    public String getType() { return type; }
    public BigDecimal getLatitude() { return latitude; }
    public BigDecimal getLongitude() { return longitude; }
}
