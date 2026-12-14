package com.lostfound.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "roles")
public class Role {

    @Id
    @Column(name = "role_id")
    private Integer id;

    @Column(name = "code", nullable = false)
    private String code;

    protected Role() {
    }

    public Integer getId() { return id; }
    public String getCode() { return code; }
}
