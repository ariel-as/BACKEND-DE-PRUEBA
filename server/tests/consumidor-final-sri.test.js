import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api, ensureShift } from './helpers.js';
import { prisma } from '../config/prisma.js';

// Regla SRI 2026: comprobantes a consumidor final (cliente 9999999999).
test('SRI: reglas de consumidor final', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM), rec = api(tk.REC);
  await ensureShift(tk.REC);
  const id = `CF${Date.now()}`.slice(0, 13);
  assert.equal((await adm.post('/productos', { id, nombre: 'Producto CF', categoriaId: 'ACC', precio: 10, stock: 50, stockMin: 0, costoUnit: 4, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', publicarWeb: 'N', estado: 'A' })).status, 201);
  const cli = await prisma.cliente.findFirst({ where: { estado: 'A', id: { not: '9999999999' } }, orderBy: { id: 'asc' } });

  await t.test('factura a consumidor final: devolución y anulación bloqueadas, con flag', async () => {
    const v = await rec.post('/admin/ventas', { items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPago: 'EF', monto: 11.5 }] });
    assert.equal(v.status, 201, JSON.stringify(v.body)); assert.equal(v.body.esConsumidorFinal, true);
    const f = await rec.post('/admin/facturas', { ventaId: v.body.id });
    assert.equal(f.status, 201, JSON.stringify(f.body)); assert.equal(f.body.esConsumidorFinal, true);
    const dev = await rec.post(`/admin/ventas/${v.body.id}/devoluciones`, { motivo: 'Prueba', items: [{ productoId: id, cantidad: 1, destino: 'R' }] });
    assert.equal(dev.status, 409); assert.match(dev.body.mensaje, /consumidor final no admiten nota de crédito/);
    const an = await adm.patch(`/admin/ventas/${v.body.id}/anular`, { motivo: 'Prueba SRI' });
    assert.equal(an.status, 409); assert.equal(an.body.mensaje, 'Una factura a consumidor final no se puede anular (SRI).');
    assert.equal((await adm.get(`/admin/ventas/${v.body.id}`)).body.estado, 'C');
  });
  await t.test('venta a consumidor final sin factura sí se anula', async () => {
    const v = await rec.post('/admin/ventas', { items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPago: 'EF', monto: 11.5 }] });
    assert.equal(v.status, 201);
    assert.equal((await adm.patch(`/admin/ventas/${v.body.id}/anular`, { motivo: 'Sin factura' })).status, 200);
  });
  await t.test('más de USD 50 a consumidor final → 400', async () => {
    const r = await rec.post('/admin/ventas', { items: [{ productoId: id, cantidad: 5 }], pagos: [{ metodoPago: 'EF', monto: 57.5 }] });
    assert.equal(r.status, 400); assert.match(r.body.mensaje, /Desde USD 50/);
  });
  await t.test('con cliente identificado todo sigue funcionando', async () => {
    const v = await rec.post('/admin/ventas', { clienteId: cli.id, items: [{ productoId: id, cantidad: 5 }], pagos: [{ metodoPago: 'EF', monto: 57.5 }] });
    assert.equal(v.status, 201, JSON.stringify(v.body)); assert.equal(v.body.esConsumidorFinal, false);
    const f = await rec.post('/admin/facturas', { ventaId: v.body.id });
    assert.equal(f.status, 201); assert.equal(f.body.esConsumidorFinal, false);
    const dev = await rec.post(`/admin/ventas/${v.body.id}/devoluciones`, { motivo: 'Prueba', items: [{ productoId: id, cantidad: 1, destino: 'R' }] });
    assert.equal(dev.status, 201, JSON.stringify(dev.body));
    const v2 = await rec.post('/admin/ventas', { clienteId: cli.id, items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPago: 'EF', monto: 11.5 }] });
    await rec.post('/admin/facturas', { ventaId: v2.body.id });
    assert.equal((await adm.patch(`/admin/ventas/${v2.body.id}/anular`, { motivo: 'Anulación con cliente' })).status, 200);
  });
});
