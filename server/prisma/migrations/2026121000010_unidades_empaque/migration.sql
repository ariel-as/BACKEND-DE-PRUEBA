-- Unidades por empaque en el catálogo del proveedor. Solo columnas nuevas; ppr_costo_unit sigue siendo el costo por unidad.
ALTER TABLE producto_proveedor ADD COLUMN ppr_unidades_empaque INTEGER NOT NULL DEFAULT 1 CHECK (ppr_unidades_empaque BETWEEN 1 AND 1000);
ALTER TABLE producto_proveedor ADD COLUMN ppr_nombre_empaque VARCHAR(20) NULL;
ALTER TABLE producto_proveedor ADD COLUMN ppr_permite_sueltas CHAR(1) NOT NULL DEFAULT 'N' CHECK (ppr_permite_sueltas IN ('S','N'));
