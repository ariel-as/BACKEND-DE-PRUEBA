-- La fecha de entrega (DATE local) se comparaba con orc_fecha (TIMESTAMP en UTC): desde las 19:00 de Ecuador
-- la fecha UTC ya es la del día siguiente y la restricción rechazaba entregas para hoy o mañana.
-- Se compara contra la fecha local de America/Guayaquil.
ALTER TABLE orden_compra DROP CONSTRAINT orden_compra_ck_orc_fecha_entrega_1;
ALTER TABLE orden_compra ADD CONSTRAINT orden_compra_ck_orc_fecha_entrega_1 CHECK (orc_fecha_entrega IS NULL OR orc_fecha_entrega >= ((orc_fecha AT TIME ZONE 'UTC') AT TIME ZONE 'America/Guayaquil')::date);
