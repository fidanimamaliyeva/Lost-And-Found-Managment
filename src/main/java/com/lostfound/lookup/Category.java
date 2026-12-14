package com.lostfound.lookup;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "categories")
public class Category {

    @Id
    @Column(name = "category_id")
    private Integer id;

    @Column(name = "parent_category_id")
    private Integer parentId;

    @Column(name = "name", nullable = false)
    private String name;

    protected Category() {
    }

    public Integer getId() { return id; }
    public Integer getParentId() { return parentId; }
    public String getName() { return name; }
}
