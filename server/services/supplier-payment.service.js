import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { dec, r2, sum } from '../utils/money.js';
import { localToday, asDate, addDays, dateStr } from '../utils/dates.js';
import { DIAS_CREDITO_PROVEEDOR } from '../config/compras.js';
import { openShiftFor, computeTotals } from './cash.service.js';

// ---- Pagos a proveedores (cuentas por pagar) ----
// Estado de pago calculado (no se guarda): null sin recepción, N por pagar, P pagada en parte, C pagada.
// Sin anulación de pagos en esta versión: un pago mal registrado se corrige con una nota de crédito o en contabilidad.

const lockOrder = (tx, id) => tx.$queryRaw`SELECT orc_numero FROM orden_compra WHERE orc_numero = ${id} FOR UPDATE`;
const movInclude = { pagoIdRef1: { select: { metodoPagoId: true } }, comisionAliadoIdRef1: { select: { metodoPagoId: true } } };

// Fija el vencimiento (hoy + DIAS_CREDITO_PROVEEDOR) en la primera recepción de una orden que no lo tiene.
export async function setDueDateIfMissing(tx, ordenId) {
  await tx.ordenCompra.updateMany({ where: { id: ordenId, fechaVencPago: null }, data: { fechaVencPago: asDate(addDays(localToday(), DIAS_CREDITO_PROVEEDOR)) } });
}

// Resumen de pago de varias órdenes: Map(id → { valorRecibido, notasCredito, totalPagado, saldo, estadoPago, vencida, fechaVencPago }).
export async function summaries(ids, db = prisma) {
  const out = new Map();
  if (!ids.length) return out;
  const [ordenes, lineas, pagos, notas] = await Promise.all([
    db.ordenCompra.findMany({ where: { id: { in: ids } }, select: { id: true, fechaVencPago: true } }),
    db.productoOrdenCompra.findMany({ where: { ordenCompraId: { in: ids } }, select: { ordenCompraId: true, costoUnit: true, loteProductos: { select: { cantidadInicial: true, fechaIngreso: true } } } }),
    db.pagoOrdenCompra.groupBy({ by: ['ordenCompraId'], where: { ordenCompraId: { in: ids } }, _sum: { monto: true } }),
    db.notaCredito.groupBy({ by: ['ordenCompraId'], where: { tipo: 'P', estado: { not: 'X' }, ordenCompraId: { in: ids } }, _sum: { total: true } })
  ]);
  const pagado = new Map(pagos.map((p) => [p.ordenCompraId, dec(p._sum.monto)]));
  const nc = new Map(notas.map((n) => [n.ordenCompraId, dec(n._sum.total)]));
  const today = localToday();
  for (const o of ordenes) {
    const ls = lineas.filter((l) => l.ordenCompraId === o.id);
    const valorRecibido = r2(sum(ls.map((l) => dec(l.costoUnit).times(l.loteProductos.reduce((n, x) => n + x.cantidadInicial, 0)))));
    const ingresos = ls.flatMap((l) => l.loteProductos.map((x) => dateStr(x.fechaIngreso))).filter(Boolean).sort();
    const notasCredito = r2(nc.get(o.id) ?? 0), totalPagado = r2(pagado.get(o.id) ?? 0);
    const resto = r2(dec(valorRecibido).minus(totalPagado).minus(notasCredito));
    const saldo = resto.gt(0) ? resto : dec(0);
    // Órdenes recibidas antes de existir la columna: el vencimiento se calcula al vuelo (primera recepción + días de crédito).
    const fechaVencPago = dateStr(o.fechaVencPago) ?? (ingresos.length ? addDays(ingresos[0], DIAS_CREDITO_PROVEEDOR) : null);
    let estadoPago = null;
    if (valorRecibido.gt(0)) estadoPago = saldo.eq(0) ? 'C' : totalPagado.eq(0) ? 'N' : 'P';
    out.set(o.id, { valorRecibido, notasCredito, totalPagado, saldo, estadoPago, vencida: saldo.gt(0) && !!fechaVencPago && fechaVencPago < today, fechaVencPago });
  }
  return out;
}
export const summaryOf = async (id, db = prisma) => (await summaries([id], db)).get(id);

export async function paymentsOf(ordenId) {
  const o = await prisma.ordenCompra.findUnique({ where: { id: ordenId }, select: { id: true } });
  if (!o) throw new ApiError(404, 'No se encontró la orden de compra.');
  const [pagos, resumen] = await Promise.all([
    prisma.pagoOrdenCompra.findMany({ where: { ordenCompraId: ordenId }, include: { empleado: { select: { nombre: true, apellido: true } } }, orderBy: { id: 'asc' } }),
    summaryOf(ordenId)
  ]);
  return { pagos, resumen };
}

export async function registerPayment(ordenId, { monto, metodoPago, referencia, observacion }, user) {
  if (!user.empleadoId) throw new ApiError(403, 'Tu cuenta debe estar vinculada a un empleado para registrar esta operación');
  const importe = r2(monto);
  if (!importe.gt(0)) throw new ApiError(400, 'El monto debe ser mayor que cero.');
  if (!['EF', 'TR'].includes(metodoPago)) throw new ApiError(400, 'El método de pago debe ser EF o TR.');
  const ref = typeof referencia === 'string' && referencia.trim() ? referencia.trim() : null;
  if (metodoPago === 'TR' && !ref) throw new ApiError(400, 'La referencia es obligatoria en un pago por transferencia.');
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, ordenId);
    const o = await tx.ordenCompra.findUnique({ where: { id: ordenId }, select: { id: true, estado: true } });
    if (!o) throw new ApiError(404, 'No se encontró la orden de compra.');
    if (o.estado === 'X') throw new ApiError(409, 'La orden está anulada.');
    const s = await summaryOf(ordenId, tx);
    if (!s.valorRecibido.gt(0)) throw new ApiError(409, 'La orden todavía no tiene mercadería recibida.');
    if (importe.gt(s.saldo)) throw new ApiError(409, `El pago supera el saldo pendiente de $${s.saldo.toFixed(2)}`);
    let movimientoCajaId = null;
    if (metodoPago === 'EF') {
      const shift = await openShiftFor(tx);
      const movs = await tx.movimientoCaja.findMany({ where: { cuadreTurnoId: shift.id }, include: movInclude });
      const disponible = dec(computeTotals(shift.saldoInicial, movs).saldoFinal);
      if (disponible.lt(importe)) throw new ApiError(409, `No hay suficiente efectivo en caja: $${disponible.toFixed(2)} disponibles`);
      const mov = await tx.movimientoCaja.create({ data: { cuadreTurnoId: shift.id, tipoMovimientoId: 'EGR', empleadoId: user.empleadoId, concepto: `Pago orden de compra N.º ${ordenId}`, monto: importe } });
      movimientoCajaId = mov.id;
    }
    return tx.pagoOrdenCompra.create({ data: { ordenCompraId: ordenId, empleadoId: user.empleadoId, monto: importe, metodoPagoId: metodoPago, referencia: ref, observacion: observacion || null, movimientoCajaId } });
  });
}

// Órdenes con saldo pendiente, ordenadas por vencimiento.
export async function payables({ proveedorId, vencidas }) {
  const where = { estado: { in: ['M', 'R'] } };
  if (proveedorId) where.proveedorId = proveedorId;
  const ordenes = await prisma.ordenCompra.findMany({ where, include: { proveedorIdRef1: { select: { nombre: true } } }, orderBy: { id: 'asc' } });
  const s = await summaries(ordenes.map((o) => o.id));
  let rows = ordenes.map((o) => ({ o, s: s.get(o.id) })).filter((x) => x.s.saldo.gt(0));
  if (vencidas === 'S') rows = rows.filter((x) => x.s.vencida);
  if (vencidas === 'N') rows = rows.filter((x) => !x.s.vencida);
  return rows.sort((a, b) => (a.s.fechaVencPago ?? '9999').localeCompare(b.s.fechaVencPago ?? '9999') || a.o.id - b.o.id);
}
