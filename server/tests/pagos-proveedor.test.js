import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api, ensureShift } from './helpers.js';
import { prisma } from '../config/prisma.js';
import { computeTotals } from '../services/cash.service.js';
import { localToday, addDays } from '../utils/dates.js';

// BACK_PAGOS_PROVEEDOR: pagos a proveedores (cuentas por pagar).
const PROV = '1790000000001', ADMIN = '1711111110';
const movInclude = { pagoIdRef1: { select: { metodoPagoId: true } }, comisionAliadoIdRef1: { select: { metodoPagoId: true } } };
// Efectivo disponible de cada turno abierto: Map(id → saldoFinal).
async function cashByShift() {
  const open = await prisma.cuadreTurno.findMany({ where: { efectivoContado: null, cierreCajaId: null }, include: { movimientoCajas: { include: movInclude } } });
  return new Map(open.map((c) => [c.id, Number(computeTotals(c.saldoInicial, c.movimientoCajas).saldoFinal)]));
}
async function payablesOf(token, ordenId) {
  for (let page = 1; ; page++) {
    const r = await api(token).get(`/admin/cuentas-por-pagar?proveedorId=${PROV}&limit=100&page=${page}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const found = r.body.data.find((x) => x.id === ordenId);
    if (found || page >= r.body.pagination.totalPages) return found;
  }
}

test('Pagos a proveedores', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM), rec = api(tk.REC), con = api(tk.CON);
  await ensureShift(tk.REC);
  const id = `PP${Date.now()}`.slice(0, 13);
  assert.equal((await adm.post('/productos', { id, nombre: `Producto pago proveedor ${id}`, categoriaId: 'ACC', precio: 10, stock: 0, stockMin: 0, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', publicarWeb: 'N', estado: 'A' })).status, 201);
  // Costo unitario tal que la orden supere el efectivo de cualquier turno abierto.
  const maxCash = Math.max(0, ...(await cashByShift()).values());
  const costo = Math.ceil((maxCash + 200) / 10);
  const valor = costo * 10;
  const o = await prisma.ordenCompra.create({ data: { proveedorId: PROV, empleadoId: ADMIN, empAutorizaId: ADMIN, fechaAutoriza: new Date(), monto: valor, estado: 'A', productoOrdenCompras: { create: [{ productoId: id, cantidad: 10, costoUnit: costo }] } } });
  const pagos = (body) => adm.post(`/admin/compras/${o.id}/pagos`, body);

  await t.test('no deja pagar una orden sin recepción', async () => {
    const r = await pagos({ monto: 1, metodoPago: 'TR', referencia: 'TRX-0001' });
    assert.equal(r.status, 409); assert.match(r.body.mensaje, /no tiene mercadería recibida/);
    const d = await adm.get(`/admin/compras/${o.id}`);
    assert.equal(d.body.estadoPago, null); assert.equal(d.body.saldo, 0); assert.equal(d.body.fechaVencPago, null);
    assert.equal(await payablesOf(tk.ADM, o.id), undefined);
  });

  await t.test('la recepción fija el vencimiento y el estado queda N', async () => {
    const rc = await adm.post(`/admin/compras/${o.id}/recepciones`, { items: [{ productoId: id, cantidad: 10 }] });
    assert.equal(rc.status, 201, JSON.stringify(rc.body));
    assert.equal(rc.body.estadoPago, 'N'); assert.equal(rc.body.saldo, valor); assert.equal(rc.body.totalPagado, 0);
    assert.equal(rc.body.fechaVencPago, addDays(localToday(), 30)); assert.equal(rc.body.vencida, false);
    const l = await adm.get(`/admin/compras?proveedorId=${PROV}`);
    const fila = l.body.data.find((x) => x.id === o.id);
    assert.equal(fila.estadoPago, 'N'); assert.equal(fila.saldo, valor);
  });

  await t.test('permisos: REC no paga ni lee; CON sí', async () => {
    assert.equal((await rec.post(`/admin/compras/${o.id}/pagos`, { monto: 1, metodoPago: 'TR', referencia: 'TRX-0002' })).status, 403);
    assert.equal((await rec.get(`/admin/compras/${o.id}/pagos`)).status, 403);
    assert.equal((await rec.get('/admin/cuentas-por-pagar')).status, 403);
    assert.equal((await con.get(`/admin/compras/${o.id}/pagos`)).status, 200);
  });

  await t.test('validaciones: TR sin referencia, monto inválido, campos extra', async () => {
    assert.equal((await pagos({ monto: 1, metodoPago: 'TR' })).status, 400);
    assert.equal((await pagos({ monto: 0, metodoPago: 'TR', referencia: 'X1' })).status, 400);
    assert.equal((await pagos({ monto: 1, metodoPago: 'NC', referencia: 'X1' })).status, 400);
    assert.equal((await pagos({ monto: 1, metodoPago: 'TR', referencia: 'X1', extra: 1 })).status, 400);
    assert.equal((await adm.get('/admin/cuentas-por-pagar?limit=101')).status, 400);
    assert.equal((await adm.get('/admin/cuentas-por-pagar?vencidas=X')).status, 400);
    assert.equal((await adm.get('/admin/cuentas-por-pagar?otro=1')).status, 400);
  });

  await t.test('pago mayor al saldo → 409', async () => {
    const r = await pagos({ monto: valor + 1, metodoPago: 'TR', referencia: 'TRX-0003' });
    assert.equal(r.status, 409); assert.match(r.body.mensaje, new RegExp(`supera el saldo pendiente de \\$${valor.toFixed(2)}`));
  });

  await t.test('EF sin turno abierto → 409', async () => {
    const ids = [...(await cashByShift()).keys()];
    await prisma.cuadreTurno.updateMany({ where: { id: { in: ids } }, data: { efectivoContado: 0 } });
    try {
      const r = await pagos({ monto: 1, metodoPago: 'EF' });
      assert.equal(r.status, 409); assert.match(r.body.mensaje, /Abre la caja/i);
    } finally {
      await prisma.cuadreTurno.updateMany({ where: { id: { in: ids } }, data: { efectivoContado: null } });
    }
  });

  await t.test('EF con efectivo insuficiente → 409; suficiente crea el EGR y baja el efectivo', async () => {
    const r = await pagos({ monto: maxCash + 100, metodoPago: 'EF' });
    assert.equal(r.status, 409, JSON.stringify(r.body)); assert.match(r.body.mensaje, /No hay suficiente efectivo en caja: \$[\d.]+ disponibles/);
    const antes = await cashByShift();
    const ok = await pagos({ monto: 5, metodoPago: 'EF', observacion: 'Abono en efectivo' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.pago.metodoPago, 'EF'); assert.ok(ok.body.pago.movimientoCajaId);
    const mov = await prisma.movimientoCaja.findUnique({ where: { id: ok.body.pago.movimientoCajaId } });
    assert.equal(mov.tipoMovimientoId, 'EGR'); assert.equal(Number(mov.monto), 5); assert.equal(mov.concepto, `Pago orden de compra N.º ${o.id}`);
    const despues = await cashByShift();
    assert.equal(Number((antes.get(mov.cuadreTurnoId) - despues.get(mov.cuadreTurnoId)).toFixed(2)), 5);
    assert.equal(ok.body.resumen.estadoPago, 'P'); assert.equal(ok.body.resumen.totalPagado, 5); assert.equal(ok.body.resumen.saldo, valor - 5);
  });

  await t.test('la nota de crédito del proveedor reduce el saldo', async () => {
    const loteId = (await adm.get(`/admin/compras/${o.id}`)).body.items[0].lotes[0].id;
    const nc = await adm.post(`/admin/compras/${o.id}/devoluciones`, { motivo: 'Producto defectuoso', items: [{ productoId: id, loteId, cantidad: 2 }] });
    assert.equal(nc.status, 201, JSON.stringify(nc.body));
    const r = await con.get(`/admin/compras/${o.id}/pagos`);
    assert.equal(r.status, 200);
    assert.equal(r.body.pagos.length, 1);
    assert.equal(r.body.resumen.valorRecibido, valor); assert.equal(r.body.resumen.notasCredito, costo * 2);
    assert.equal(r.body.resumen.saldo, valor - 5 - costo * 2); assert.equal(r.body.resumen.estadoPago, 'P');
  });

  await t.test('cuentas por pagar lista la orden con saldo y la quita al pagarla (C)', async () => {
    const fila = await payablesOf(tk.CON, o.id);
    assert.ok(fila); assert.equal(fila.saldo, valor - 5 - costo * 2); assert.equal(fila.estadoPago, 'P');
    const r = await con.post(`/admin/compras/${o.id}/pagos`, { monto: valor - 5 - costo * 2, metodoPago: 'TR', referencia: 'TRX-0004' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.pago.movimientoCajaId, null);
    assert.equal(r.body.resumen.estadoPago, 'C'); assert.equal(r.body.resumen.saldo, 0);
    assert.equal(await payablesOf(tk.ADM, o.id), undefined);
    assert.equal((await pagos({ monto: 1, metodoPago: 'TR', referencia: 'TRX-0005' })).status, 409);
    const d = await adm.get(`/admin/compras/${o.id}`);
    assert.equal(d.body.estadoPago, 'C'); assert.equal(d.body.totalPagado, valor - costo * 2); assert.equal(d.body.vencida, false);
  });
});
