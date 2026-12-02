-- A2: catálogo del proveedor (costo pactado, código del proveedor, cantidad mínima y estado).
ALTER TABLE "producto_proveedor" ADD COLUMN "ppr_costo_unit" DECIMAL(12,4) NOT NULL DEFAULT 0;
ALTER TABLE "producto_proveedor" ADD COLUMN "ppr_codigo_proveedor" VARCHAR(30);
ALTER TABLE "producto_proveedor" ADD COLUMN "ppr_cantidad_minima" INTEGER;
ALTER TABLE "producto_proveedor" ADD COLUMN "ppr_estado" CHAR(1) NOT NULL DEFAULT 'A';
UPDATE "producto_proveedor" pp SET "ppr_costo_unit" = p."prd_costo_promedio" FROM "producto" p WHERE p."prd_codigo" = pp."prd_codigo";
ALTER TABLE producto_proveedor ADD CONSTRAINT producto_proveedor_ck_ppr_costo_unit_1 CHECK (ppr_costo_unit >= 0);
ALTER TABLE producto_proveedor ADD CONSTRAINT producto_proveedor_ck_ppr_cantidad_minima_1 CHECK (ppr_cantidad_minima IS NULL OR ppr_cantidad_minima > 0);
ALTER TABLE producto_proveedor ADD CONSTRAINT producto_proveedor_ck_ppr_estado_1 CHECK (ppr_estado IN ('A','I'));
