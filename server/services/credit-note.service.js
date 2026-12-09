import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { dec, r2, r4, sum, conIva } from '../utils/money.js';
import { dateStr, localToday } from '../utils/dates.js';
import { registerCustomerReturn, exitFromLot, returnIntoLot, returnNonCountable } from './inventory.service.js';

// ---- Notas de crédito (CORRECCIONES_BACKEND A1) ----
// tipo C = cliente (devolución de una venta), P = proveedor (devolución de una orden de compra).
// estado E = emitida con saldo, U = usada, X = anulada.
const lockNote = (tx, id) => tx.$queryRaw`SELECT ncr_codigo FROM nota_credito WHERE ncr_codigo = ${id} FOR UPDATE`;
const pad9 = (n) => String(n).padStart(9, '0');

// Numeración SRI simulada propia de las notas de cliente: 001-001-#########.
async function nextNumber(tx) {
  const gym = await tx.gimnasio.findFirst();
  if (!gym) throw new ApiError(409, 'No hay datos del gimnasio para emitir la nota de crédito.');
  await tx.$queryRaw`SELECT gim_ruc FROM gimnasio WHERE gim_ruc = ${gym.id} FOR UPDATE`;
  const prefijo = `${gym.establecimiento}-${gym.puntoEmision}-`;
  const last = await tx.notaCredito.findFirst({ where: { tipo: 'C', numComprobante: { startsWith: prefijo } }, orderBy: { numComprobante: 'desc' } });
  return `${prefijo}${pad9(Number(last ? last.numComprobante.slice(-9) : 0) + 1)}`;
}
// Unidades ya devueltas por producto en notas vigentes (no anuladas) de una venta u orden.
async function returnedBy(tx, where) {
  const rows = await tx.notaCreditoDetalle.findMany({ where: { notaCredito: { ...where, estado: { not: 'X' } } }, select: { productoId: true, loteProductoId: true, cantidad: true } });
  return rows;
}
const addTo = (map, key, n) => map.set(key, (map.get(key) || 0) + n);

// Devolución de cliente: nota C con saldo = total; reingreso DCL si destino = 'R'.
export async function customerReturn(user, ventaId, { motivo, items }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT ven_numero FROM venta WHERE ven_numero = ${ventaId} FOR UPDATE`;
    const venta = await tx.venta.findUnique({ where: { id: ventaId }, include: { detalleVentas: { include: { producto: true } }, kardexs: { where: { tipoMovimientoId: 'VEN' }, include: { loteProductoIdRef1: true } }, facturas: true } });
    if (!venta) throw new ApiError(404, 'No se encontró la venta.');
    if (venta.estado !== 'C') throw new ApiError(409, 'No se puede devolver una venta anulada.');
    if (venta.facturas && venta.facturas.clienteId === '9999999999') throw new ApiError(409, 'Las facturas a consumidor final no admiten nota de crédito (SRI). Para devoluciones, la venta debe facturarse con los datos del cliente.');
    const devuelto = new Map();
    for (const r of await returnedBy(tx, { ventaId })) addTo(devuelto, r.productoId, r.cantidad);
    const lineas = [];
    for (const it of items) {
      const d = venta.detalleVentas.find((x) => x.productoId === it.productoId);
      if (!d) throw new ApiError(409, `El producto ${it.productoId} no está en la venta ${ventaId}.`);
      const disponible = d.cantidad - (devuelto.get(d.productoId) || 0);
      if (it.cantidad > disponible) throw new ApiError(409, `De ${d.producto.nombre} se pueden devolver ${disponible} unidades.`, [{ productoId: d.productoId, vendido: d.cantidad, devuelto: d.cantidad - disponible, disponible }]);
      addTo(devuelto, d.productoId, it.cantidad);
      // Precio neto cobrado (con su descuento prorrateado) e IVA de esa venta.
      const netoLinea = dec(d.precioUnit).times(d.cantidad).minus(d.descuento);
      const subtotal = r2(netoLinea.times(it.cantidad).div(d.cantidad));
      lineas.push({ d, it, subtotal, precioUnit: r4(netoLinea.div(d.cantidad)), iva: conIva(subtotal, d.porcentajeIva).minus(subtotal) });
    }
    const subtotal = sum(lineas.map((l) => l.subtotal)), valorIva = sum(lineas.map((l) => l.iva)), total = subtotal.plus(valorIva);
    const nota = await tx.notaCredito.create({ data: { tipo: 'C', numComprobante: await nextNumber(tx), ventaId, facturaId: venta.facturas?.id ?? null, clienteId: venta.clienteId, motivo, subtotal, valorIva, total, saldo: total, estado: 'E', empleadoId: user.empleadoId } });
    for (const { d, it, subtotal: sub, precioUnit } of lineas) {
      let loteProductoId = null;
      if (it.destino === 'R') {
        const salida = venta.kardexs.filter((k) => k.loteProductoIdRef1.productoId === d.productoId).map((k) => k.loteProductoIdRef1.fechaCaducidad).filter(Boolean).sort((a, b) => b - a)[0];
        const r = await registerCustomerReturn(tx, { productId: d.productoId, quantity: it.cantidad, employeeId: user.empleadoId, observation: `Devolución de la venta ${ventaId}, nota de crédito ${nota.numComprobante}`.slice(0, 200), expiry: d.producto.controlaCaducidad === 'S' ? [salida ? dateStr(salida) : localToday(), localToday()].sort().pop() : null });
        loteProductoId = r.lote?.id ?? null;
      }
      await tx.notaCreditoDetalle.create({ data: { notaCreditoId: nota.id, productoId: d.productoId, loteProductoId, cantidad: it.cantidad, precioUnit, porcentajeIva: d.porcentajeIva, subtotal: sub, destino: it.destino } });
    }
    return nota.id;
  }, { timeout: 20000 });
}

// Devolución a proveedor: salida DPR del lote al costo del lote; nota P con saldo a favor del gimnasio.
export async function supplierReturn(user, ordenId, { motivo, numComprobanteProveedor, items }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT orc_numero FROM orden_compra WHERE orc_numero = ${ordenId} FOR UPDATE`;
    const o = await tx.ordenCompra.findUnique({ where: { id: ordenId }, include: { productoOrdenCompras: { include: { producto: true, loteProductos: true } } } });
    if (!o) throw new ApiError(404, 'No se encontró la orden de compra.');
    if (!['M', 'R'].includes(o.estado)) throw new ApiError(409, 'Solo se devuelve mercadería de una orden recibida.');
    const devuelto = new Map();
    for (const r of await returnedBy(tx, { ordenCompraId: ordenId })) addTo(devuelto, r.productoId, r.cantidad);
    const lineas = [];
    for (const it of items) {
      const linea = o.productoOrdenCompras.find((l) => l.productoId === it.productoId);
      if (!linea) throw new ApiError(409, `El producto ${it.productoId} no está en la orden ${ordenId}.`);
      const lote = linea.loteProductos.find((x) => x.id === it.loteId);
      if (!lote) throw new ApiError(409, `El lote ${it.loteId} no corresponde al producto ${it.productoId} de la orden ${ordenId}.`);
      const recibido = linea.loteProductos.reduce((n, x) => n + x.cantidadInicial, 0), disponible = recibido - (devuelto.get(it.productoId) || 0);
      if (it.cantidad > disponible) throw new ApiError(409, `De ${linea.producto.nombre} se pueden devolver ${disponible} unidades.`, [{ productoId: it.productoId, recibido, devuelto: recibido - disponible, disponible }]);
      addTo(devuelto, it.productoId, it.cantidad);
      lineas.push({ it, lote });
    }
    const nota = await tx.notaCredito.create({ data: { tipo: 'P', numComprobante: numComprobanteProveedor || null, ordenCompraId: ordenId, proveedorId: o.proveedorId, motivo, subtotal: 0, valorIva: 0, total: 0, saldo: 0, estado: 'E', empleadoId: user.empleadoId } });
    const subs = [];
    for (const { it, lote } of lineas) {
      const r = await exitFromLot(tx, { loteId: lote.id, quantity: it.cantidad, type: 'DPR', employeeId: user.empleadoId, observation: `Devolución al proveedor, orden ${ordenId}, nota de crédito ${nota.id}`.slice(0, 200), atLotCost: true });
      const sub = r2(dec(r.costoUnit).times(it.cantidad));
      subs.push(sub);
      await tx.notaCreditoDetalle.create({ data: { notaCreditoId: nota.id, productoId: it.productoId, loteProductoId: lote.id, cantidad: it.cantidad, costoUnit: r.costoUnit, subtotal: sub, destino: 'D' } });
    }
    const total = sum(subs);
    await tx.notaCredito.update({ where: { id: nota.id }, data: { subtotal: total, total, saldo: total } });
    return nota.id;
  }, { timeout: 20000 });
}

// Anular (solo sin usar, con motivo): revierte el stock que movió la nota.
export async function annulNote(user, id, motivo) {
  return prisma.$transaction(async (tx) => {
    await lockNote(tx, id);
    const nota = await tx.notaCredito.findUnique({ where: { id }, include: { detalles: { include: { producto: true } } } });
    if (!nota) throw new ApiError(404, 'No se encontró la nota de crédito.');
    if (nota.estado === 'X') throw new ApiError(409, 'La nota de crédito ya está anulada.');
    if (nota.estado === 'U' || !dec(nota.saldo).eq(nota.total)) throw new ApiError(409, 'La nota de crédito ya se usó y no se puede anular.');
    const observation = `Anulación de la nota de crédito ${nota.numComprobante || nota.id}: ${motivo}`.slice(0, 200);
    for (const d of nota.detalles) {
      if (nota.tipo === 'P') await returnIntoLot(tx, { loteId: d.loteProductoId, quantity: d.cantidad, type: 'AJP', employeeId: user.empleadoId, observation });
      else if (d.destino === 'R' && d.loteProductoId) await exitFromLot(tx, { loteId: d.loteProductoId, quantity: d.cantidad, type: 'AJN', employeeId: user.empleadoId, observation });
      else if (d.destino === 'R') await returnNonCountable(tx, d.productoId, -d.cantidad);
    }
    await tx.notaCredito.update({ where: { id }, data: { estado: 'X', saldo: 0, motivoAnula: motivo, fechaAnula: new Date() } });
    return id;
  }, { timeout: 20000 });
}
