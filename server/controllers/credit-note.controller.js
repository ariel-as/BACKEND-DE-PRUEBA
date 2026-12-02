import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { pagination, pageResult } from '../utils/pagination.js';
import { num, num4 } from '../utils/money.js';
import * as service from '../services/credit-note.service.js';

// ---- Notas de crédito (CORRECCIONES_BACKEND A1) ----
const TIPOS = { C: 'Cliente', P: 'Proveedor' };
const ESTADOS = { E: 'Emitida', U: 'Usada', X: 'Anulada' };
const include = { cliente: { select: { nombre: true, apellido: true } }, proveedor: { select: { nombre: true } } };
const detailInclude = { ...include, detalles: { include: { producto: { select: { nombre: true } } }, orderBy: { id: 'asc' } } };
const noteDto = (n) => ({ id: n.id, tipo: n.tipo, tipoNombre: TIPOS[n.tipo], numComprobante: n.numComprobante, fecha: n.fecha, ventaId: n.ventaId, facturaId: n.facturaId, clienteId: n.clienteId, cliente: n.cliente ? `${n.cliente.nombre} ${n.cliente.apellido}` : null, ordenCompraId: n.ordenCompraId, proveedorId: n.proveedorId, proveedor: n.proveedor?.nombre ?? null, motivo: n.motivo, subtotal: num(n.subtotal), valorIva: num(n.valorIva), total: num(n.total), saldo: num(n.saldo), estado: n.estado, estadoNombre: ESTADOS[n.estado], empleadoId: n.empleadoId, motivoAnula: n.motivoAnula, fechaAnula: n.fechaAnula });
const detailDto = (n) => ({ ...noteDto(n), detalle: n.detalles.map((d) => ({ id: d.id, productoId: d.productoId, producto: d.producto?.nombre, loteProductoId: d.loteProductoId, cantidad: d.cantidad, precioUnit: num4(d.precioUnit), costoUnit: num4(d.costoUnit), porcentajeIva: num(d.porcentajeIva), subtotal: num(d.subtotal), destino: d.destino })) });
const detailOf = async (id) => { const n = await prisma.notaCredito.findUnique({ where: { id }, include: detailInclude }); if (!n) throw new ApiError(404, 'No se encontró la nota de crédito.'); return detailDto(n); };

export async function customerReturn(req, res) { const id = await service.customerReturn(req.user, Number(req.params.id), req.body); res.location(`/api/v1/admin/notas-credito/${id}`).status(201).json(await detailOf(id)); }
export async function supplierReturn(req, res) { const id = await service.supplierReturn(req.user, Number(req.params.id), req.body); res.location(`/api/v1/admin/notas-credito/${id}`).status(201).json(await detailOf(id)); }
export async function list(req, res) {
  const { page, limit, skip } = pagination(req.query), where = {};
  for (const k of ['tipo', 'estado', 'clienteId', 'proveedorId']) if (req.query[k]) where[k] = String(req.query[k]);
  const [rows, total] = await Promise.all([prisma.notaCredito.findMany({ where, include, orderBy: { id: 'desc' }, skip, take: limit }), prisma.notaCredito.count({ where })]);
  res.json(pageResult(rows.map(noteDto), page, limit, total));
}
export async function detail(req, res) { res.json(await detailOf(Number(req.params.id))); }
export async function byClient(req, res) {
  const where = { tipo: 'C', clienteId: req.params.cedula, ...(req.query.conSaldo === 'S' ? { estado: 'E', saldo: { gt: 0 } } : {}) };
  res.json((await prisma.notaCredito.findMany({ where, include, orderBy: { id: 'desc' } })).map(noteDto));
}
export async function annul(req, res) { res.json(await detailOf(await service.annulNote(req.user, Number(req.params.id), req.body.motivo))); }
