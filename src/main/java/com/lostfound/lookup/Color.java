package com.lostfound.lookup;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "colors")
public class Color {

    @Id
    @Column(name = "color_id")
    private Integer id;

    @Column(name = "name", nullable = false)
    private String name;

    protected Color() {
    }

    public Integer getId() { return id; }
    public String getName() { return name; }
}
