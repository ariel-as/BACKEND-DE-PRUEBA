-- Pagos a proveedores (cuentas por pagar). Migración solo aditiva: una tabla nueva y una columna opcional.
ALTER TABLE "orden_compra" ADD COLUMN "orc_fecha_venc_pago" DATE;
CREATE TABLE "pago_orden_compra" (
  "poc_numero" SERIAL NOT NULL,
  "orc_numero" INTEGER NOT NULL,
  "emp_cedula" VARCHAR(10) NOT NULL,
  "poc_fecha" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "poc_monto" DECIMAL(10,2) NOT NULL,
  "mpg_codigo" VARCHAR(3) NOT NULL,
  "poc_referencia" VARCHAR(60),
  "poc_observacion" VARCHAR(200),
  "mcj_numero" INTEGER,
  CONSTRAINT "pago_orden_compra_pkey" PRIMARY KEY ("poc_numero")
);
CREATE INDEX "pago_orden_compra_orc_numero_idx" ON "pago_orden_compra" ("orc_numero");
CREATE UNIQUE INDEX "pago_orden_compra_mcj_numero_key" ON "pago_orden_compra" ("mcj_numero");
ALTER TABLE "pago_orden_compra" ADD CONSTRAINT "pago_orden_compra_orc_numero_fkey" FOREIGN KEY ("orc_numero") REFERENCES "orden_compra" ("orc_numero") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pago_orden_compra" ADD CONSTRAINT "pago_orden_compra_emp_cedula_fkey" FOREIGN KEY ("emp_cedula") REFERENCES "empleado" ("emp_cedula") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pago_orden_compra" ADD CONSTRAINT "pago_orden_compra_mpg_codigo_fkey" FOREIGN KEY ("mpg_codigo") REFERENCES "metodo_pago" ("mpg_codigo") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pago_orden_compra" ADD CONSTRAINT "pago_orden_compra_mcj_numero_fkey" FOREIGN KEY ("mcj_numero") REFERENCES "movimiento_caja" ("mcj_numero") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE pago_orden_compra ADD CONSTRAINT pago_orden_compra_ck_poc_monto_1 CHECK (poc_monto > 0);
ALTER TABLE pago_orden_compra ADD CONSTRAINT pago_orden_compra_ck_mpg_codigo_1 CHECK (mpg_codigo IN ('EF','TR'));
ALTER TABLE pago_orden_compra ADD CONSTRAINT pago_orden_compra_ck_poc_referencia_1 CHECK (mpg_codigo <> 'TR' OR (poc_referencia IS NOT NULL AND length(trim(poc_referencia)) > 0));
