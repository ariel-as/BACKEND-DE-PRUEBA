import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { localToday, asDate } from '../utils/dates.js';

// La restricción orden_compra_ck_orc_fecha_entrega_1 compara con la fecha local de Ecuador, no con la UTC.
test('orden con entrega hoy creada en la noche local pasa la restricción', async () => {
  const hoy = localToday();
  // 21:00 en Ecuador = 02:00 UTC del día siguiente.
  const fecha = new Date(`${hoy}T21:00:00-05:00`);
  const o = await prisma.ordenCompra.create({ data: { proveedorId: '1790000000001', empleadoId: '1711111110', fecha, fechaEntrega: asDate(hoy), monto: 0, estado: 'P' } });
  try {
    assert.ok(o.id);
  } finally {
    await prisma.ordenCompra.delete({ where: { id: o.id } });
  }
});
