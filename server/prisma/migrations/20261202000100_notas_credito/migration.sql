-- A1: devoluciones con nota de crédito (cliente 'C' y proveedor 'P').
CREATE TABLE "nota_credito" (
  "ncr_codigo" SERIAL NOT NULL,
  "ncr_tipo" CHAR(1) NOT NULL,
  "ncr_num_comprobante" VARCHAR(30),
  "ncr_fecha" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ven_numero" INTEGER,
  "fac_numero" INTEGER,
  "cli_cedula" VARCHAR(10),
  "orc_numero" INTEGER,
  "prv_ci_ruc" VARCHAR(13),
  "ncr_motivo" VARCHAR(200) NOT NULL,
  "ncr_subtotal" DECIMAL(10,2) NOT NULL,
  "ncr_valor_iva" DECIMAL(10,2) NOT NULL,
  "ncr_total" DECIMAL(10,2) NOT NULL,
  "ncr_saldo" DECIMAL(10,2) NOT NULL,
  "ncr_estado" CHAR(1) NOT NULL DEFAULT 'E',
  "emp_cedula" VARCHAR(10) NOT NULL,
  "ncr_motivo_anula" VARCHAR(200),
  "ncr_fecha_anula" TIMESTAMP(6),
  CONSTRAINT "nota_credito_pkey" PRIMARY KEY ("ncr_codigo")
);
CREATE TABLE "nota_credito_detalle" (
  "ncd_codigo" SERIAL NOT NULL,
  "ncr_codigo" INTEGER NOT NULL,
  "prd_codigo" VARCHAR(13) NOT NULL,
  "lot_codigo" INTEGER,
  "ncd_cantidad" INTEGER NOT NULL,
  "ncd_precio_unit" DECIMAL(12,4),
  "ncd_costo_unit" DECIMAL(12,4),
  "ncd_porcentaje_iva" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "ncd_subtotal" DECIMAL(10,2) NOT NULL,
  "ncd_destino" CHAR(1) NOT NULL DEFAULT 'R',
  CONSTRAINT "nota_credito_detalle_pkey" PRIMARY KEY ("ncd_codigo")
);
CREATE UNIQUE INDEX "nota_credito_ncr_tipo_ncr_num_comprobante_prv_key" ON "nota_credito" ("ncr_num_comprobante") WHERE "ncr_tipo" = 'C';
CREATE INDEX "nota_credito_cli_cedula_idx" ON "nota_credito" ("cli_cedula");
CREATE INDEX "nota_credito_detalle_ncr_codigo_idx" ON "nota_credito_detalle" ("ncr_codigo");
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_ven_numero_fkey" FOREIGN KEY ("ven_numero") REFERENCES "venta" ("ven_numero") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_fac_numero_fkey" FOREIGN KEY ("fac_numero") REFERENCES "factura" ("fac_numero") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_cli_cedula_fkey" FOREIGN KEY ("cli_cedula") REFERENCES "cliente" ("cli_cedula") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_orc_numero_fkey" FOREIGN KEY ("orc_numero") REFERENCES "orden_compra" ("orc_numero") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_prv_ci_ruc_fkey" FOREIGN KEY ("prv_ci_ruc") REFERENCES "proveedor" ("prv_ci_ruc") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito" ADD CONSTRAINT "nota_credito_emp_cedula_fkey" FOREIGN KEY ("emp_cedula") REFERENCES "empleado" ("emp_cedula") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito_detalle" ADD CONSTRAINT "nota_credito_detalle_ncr_codigo_fkey" FOREIGN KEY ("ncr_codigo") REFERENCES "nota_credito" ("ncr_codigo") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito_detalle" ADD CONSTRAINT "nota_credito_detalle_prd_codigo_fkey" FOREIGN KEY ("prd_codigo") REFERENCES "producto" ("prd_codigo") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "nota_credito_detalle" ADD CONSTRAINT "nota_credito_detalle_lot_codigo_fkey" FOREIGN KEY ("lot_codigo") REFERENCES "lote_producto" ("lot_codigo") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE nota_credito ADD CONSTRAINT nota_credito_ck_ncr_tipo_1 CHECK (ncr_tipo IN ('C','P'));
ALTER TABLE nota_credito ADD CONSTRAINT nota_credito_ck_ncr_estado_1 CHECK (ncr_estado IN ('E','U','X'));
ALTER TABLE nota_credito ADD CONSTRAINT nota_credito_ck_ncr_saldo_1 CHECK (ncr_saldo >= 0 AND ncr_saldo <= ncr_total);
ALTER TABLE nota_credito_detalle ADD CONSTRAINT nota_credito_detalle_ck_ncd_cantidad_1 CHECK (ncd_cantidad > 0);
ALTER TABLE nota_credito_detalle ADD CONSTRAINT nota_credito_detalle_ck_ncd_destino_1 CHECK (ncd_destino IN ('R','D'));

-- Pago con nota de crédito.
ALTER TABLE "pago" ADD COLUMN "ncr_codigo" INTEGER;
ALTER TABLE "pago" ADD CONSTRAINT "pago_ncr_codigo_fkey" FOREIGN KEY ("ncr_codigo") REFERENCES "nota_credito" ("ncr_codigo") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE pago ADD CONSTRAINT pago_ck_ncr_codigo_1 CHECK (mpg_codigo <> 'NC' OR ncr_codigo IS NOT NULL);

INSERT INTO "tipo_movimiento" ("tmv_codigo", "tmv_descripcion", "tmv_tipo", "tmv_aplica_a") VALUES ('DCL', 'Devolución de cliente', 'I', 'K'), ('DPR', 'Devolución a proveedor', 'E', 'K') ON CONFLICT ("tmv_codigo") DO NOTHING;
INSERT INTO "metodo_pago" ("mpg_codigo", "mpg_descripcion") VALUES ('NC', 'Nota de crédito') ON CONFLICT ("mpg_codigo") DO NOTHING;
