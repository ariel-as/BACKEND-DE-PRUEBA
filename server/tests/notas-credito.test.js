import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api, ensureShift } from './helpers.js';
import { prisma } from '../config/prisma.js';

// CORRECCIONES_BACKEND A1: devoluciones con nota de crédito.
test('A1: devoluciones con nota de crédito', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM), rec = api(tk.REC), con = api(tk.CON);
  await ensureShift(tk.REC);
  const id = `NC${Date.now()}`.slice(0, 13);
  assert.equal((await adm.post('/productos', { id, nombre: 'Producto devolución', categoriaId: 'ACC', precio: 10, stock: 10, stockMin: 0, costoUnit: 4, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', publicarWeb: 'N', estado: 'A' })).status, 201);
  const [c1, c2] = await prisma.cliente.findMany({ where: { estado: 'A', id: { not: '9999999999' } }, orderBy: { id: 'asc' }, take: 2 });
  const stock = async () => (await prisma.producto.findUnique({ where: { id } })).stock;
  const venta = await rec.post('/admin/ventas', { clienteId: c1.id, items: [{ productoId: id, cantidad: 4 }], pagos: [{ metodoPago: 'EF', monto: 46 }] });
  assert.equal(venta.status, 201, JSON.stringify(venta.body));
  let nota;

  await t.test('devolución parcial con y sin reingreso', async () => {
    assert.equal((await con.post(`/admin/ventas/${venta.body.id}/devoluciones`, { motivo: 'Sin permiso', items: [{ productoId: id, cantidad: 1, destino: 'R' }] })).status, 403);
    const antes = await stock();
    const r = await rec.post(`/admin/ventas/${venta.body.id}/devoluciones`, { motivo: 'Talla equivocada', items: [{ productoId: id, cantidad: 1, destino: 'R' }, { productoId: id, cantidad: 1, destino: 'D' }] });
    assert.equal(r.status, 201, JSON.stringify(r.body)); nota = r.body;
    assert.equal(nota.tipo, 'C'); assert.equal(nota.estado, 'E'); assert.match(nota.numComprobante, /^\d{3}-\d{3}-\d{9}$/);
    assert.equal(nota.subtotal, 20); assert.equal(nota.valorIva, 3); assert.equal(nota.total, 23); assert.equal(nota.saldo, 23);
    assert.equal(nota.detalle.length, 2); assert.ok(nota.detalle.find((d) => d.destino === 'R').loteProductoId);
    assert.equal(await stock(), antes + 1);
    const k = await prisma.kardex.findFirst({ where: { tipoMovimientoId: 'DCL', loteProductoIdRef1: { productoId: id } } });
    assert.equal(k.cantidad, 1);
  });
  await t.test('devolver más de lo vendido → 409', async () => {
    assert.equal((await rec.post(`/admin/ventas/${venta.body.id}/devoluciones`, { motivo: 'Demasiado', items: [{ productoId: id, cantidad: 3, destino: 'D' }] })).status, 409);
  });
  await t.test('pagar con nota de crédito: baja el saldo y la caja no cambia', async () => {
    const turno = (await rec.get('/admin/caja/turnos/actual')).body;
    const movs = await prisma.movimientoCaja.count({ where: { cuadreTurnoId: turno.id } });
    const r = await rec.post('/admin/ventas', { clienteId: c1.id, items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPagoId: 'NC', notaCreditoId: nota.id, monto: 11.5 }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(await prisma.movimientoCaja.count({ where: { cuadreTurnoId: turno.id } }), movs);
    const n = (await rec.get(`/admin/notas-credito/${nota.id}`)).body;
    assert.equal(n.saldo, 11.5); assert.equal(n.estado, 'E');
    const mix = await rec.post('/admin/ventas', { clienteId: c1.id, items: [{ productoId: id, cantidad: 2 }], pagos: [{ metodoPago: 'NC', notaCreditoId: nota.id, monto: 11.5 }, { metodoPago: 'EF', monto: 11.5 }] });
    assert.equal(mix.status, 201, JSON.stringify(mix.body));
    assert.equal(await prisma.movimientoCaja.count({ where: { cuadreTurnoId: turno.id } }), movs + 1);
    const u = (await rec.get(`/admin/notas-credito/${nota.id}`)).body;
    assert.equal(u.saldo, 0); assert.equal(u.estado, 'U');
    assert.equal((await rec.get(`/admin/clientes/${c1.id}/notas-credito?conSaldo=S`)).body.some((x) => x.id === nota.id), false);
  });
  await t.test('nota de otro cliente → 409', async () => {
    const v = await rec.post('/admin/ventas', { clienteId: c1.id, items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPago: 'EF', monto: 11.5 }] });
    const n = await rec.post(`/admin/ventas/${v.body.id}/devoluciones`, { motivo: 'Cambio de opinión', items: [{ productoId: id, cantidad: 1, destino: 'R' }] });
    assert.equal(n.status, 201);
    assert.equal((await rec.get(`/admin/clientes/${c1.id}/notas-credito?conSaldo=S`)).body.some((x) => x.id === n.body.id), true);
    const r = await rec.post('/admin/ventas', { clienteId: c2.id, items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPagoId: 'NC', notaCreditoId: n.body.id, monto: 11.5 }] });
    assert.equal(r.status, 409);
  });
  await t.test('anular una nota usada → 409; una sin usar revierte el stock', async () => {
    assert.equal((await adm.patch(`/admin/notas-credito/${nota.id}/anular`, { motivo: 'Prueba de anulación' })).status, 409);
    const v = await rec.post('/admin/ventas', { clienteId: c1.id, items: [{ productoId: id, cantidad: 1 }], pagos: [{ metodoPago: 'EF', monto: 11.5 }] });
    const n = await rec.post(`/admin/ventas/${v.body.id}/devoluciones`, { motivo: 'Devolución a anular', items: [{ productoId: id, cantidad: 1, destino: 'R' }] });
    const antes = await stock();
    assert.equal((await rec.patch(`/admin/notas-credito/${n.body.id}/anular`, { motivo: 'Sin permiso' })).status, 403);
    const x = await adm.patch(`/admin/notas-credito/${n.body.id}/anular`, { motivo: 'Emitida por error' });
    assert.equal(x.status, 200, JSON.stringify(x.body)); assert.equal(x.body.estado, 'X');
    assert.equal(await stock(), antes - 1);
  });
  await t.test('devolución a proveedor con DPR al costo del lote', async () => {
    const o = await prisma.ordenCompra.create({ data: { proveedorId: '1790000000001', empleadoId: '1711111110', empAutorizaId: '1711111110', fechaAutoriza: new Date(), monto: 30, estado: 'A', productoOrdenCompras: { create: [{ productoId: id, cantidad: 10, costoUnit: 3 }] } } });
    assert.equal((await adm.post(`/admin/compras/${o.id}/devoluciones`, { motivo: 'Aún no llega', items: [{ productoId: id, loteId: 1, cantidad: 1 }] })).status, 409);
    const rc = await adm.post(`/admin/compras/${o.id}/recepciones`, { items: [{ productoId: id, cantidad: 10 }] });
    assert.equal(rc.status, 201, JSON.stringify(rc.body));
    const loteId = rc.body.items[0].lotes[0].id, antes = await stock();
    assert.equal((await adm.post(`/admin/compras/${o.id}/devoluciones`, { motivo: 'Demasiado', items: [{ productoId: id, loteId, cantidad: 11 }] })).status, 409);
    const r = await adm.post(`/admin/compras/${o.id}/devoluciones`, { motivo: 'Producto defectuoso', numComprobanteProveedor: '002-001-000000045', items: [{ productoId: id, loteId, cantidad: 2 }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.tipo, 'P'); assert.equal(r.body.total, 6); assert.equal(r.body.saldo, 6); assert.equal(r.body.proveedorId, '1790000000001'); assert.equal(r.body.numComprobante, '002-001-000000045');
    assert.equal(await stock(), antes - 2);
    const k = await prisma.kardex.findFirst({ where: { tipoMovimientoId: 'DPR', loteProductoId: loteId } });
    assert.equal(k.cantidad, 2); assert.equal(Number(k.costoUnit), 3);
    const lista = await con.get('/admin/notas-credito?tipo=P&proveedorId=1790000000001');
    assert.equal(lista.status, 200); assert.ok(lista.body.data.some((x) => x.id === r.body.id));
  });
});
