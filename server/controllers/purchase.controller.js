import { ApiError } from '../utils/ApiError.js';
import { pagination, pageResult } from '../utils/pagination.js';
import { num, dec } from '../utils/money.js';
import { dateStr } from '../utils/dates.js';
import { purchaseRepository as repo } from '../models/purchase.repository.js';
import * as service from '../services/purchase.service.js';
import { summaries } from '../services/supplier-payment.service.js';
import { paymentFields } from './supplier-payment.controller.js';

const ESTADOS = { P: 'Pendiente', A: 'Autorizada', M: 'Recibida parcialmente', R: 'Recibida completa', X: 'Anulada' };
const nombre = (e) => (e ? `${e.nombre} ${e.apellido}` : null);
const listDto = (o) => ({ id: o.id, proveedorId: o.proveedorId, proveedor: o.proveedorIdRef1?.nombre, fecha: o.fecha, fechaEntrega: dateStr(o.fechaEntrega), monto: num(o.monto), estado: o.estado, estadoNombre: ESTADOS[o.estado], lineas: o._count?.productoOrdenCompras });
const empaqueDto = (x) => ({ unidadesEmpaque: x?.unidadesEmpaque ?? 1, nombreEmpaque: x?.nombreEmpaque ?? null, permiteSueltas: x?.permiteSueltas ?? 'N' });
function detailDto(o, catalogo) {
  return {
    ...listDto(o), empleadoId: o.empleadoId, empleado: nombre(o.empleadoIdRef1), empAutorizaId: o.empAutorizaId, autoriza: nombre(o.empAutorizaIdRef2), fechaAutoriza: o.fechaAutoriza, lineas: undefined,
    items: o.productoOrdenCompras.map((l) => { const recibido = l.loteProductos.reduce((n, x) => n + x.cantidadInicial, 0); return { productoId: l.productoId, producto: l.producto?.nombre, cantidad: l.cantidad, costoUnit: num(l.costoUnit), subtotal: num(dec(l.costoUnit).times(l.cantidad)), recibido, pendiente: l.cantidad - recibido, lotes: l.loteProductos.map((x) => ({ id: x.id, cantidad: x.cantidadInicial, fechaIngreso: dateStr(x.fechaIngreso), fechaCaducidad: dateStr(x.fechaCaducidad), costoUnit: num(x.costoUnit) })), ...empaqueDto(catalogo.find((x) => x.productoId === l.productoId)) }; })
  };
}
const detailOf = async (id) => { const o = await repo.detail(id); if (!o) throw new ApiError(404, 'No se encontró la orden de compra.'); return { ...detailDto(o, await service.packaging(o.proveedorId, o.productoOrdenCompras.map((l) => l.productoId))), ...paymentFields((await summaries([id])).get(id)) }; };

export async function list(req, res) {
  const { page, limit, skip } = pagination(req.query), where = {};
  if (req.query.estado) where.estado = String(req.query.estado);
  if (req.query.proveedorId) where.proveedorId = String(req.query.proveedorId);
  const [rows, total] = await Promise.all([repo.list(where, skip, limit), repo.count(where)]);
  const pagos = await summaries(rows.map((o) => o.id));
  res.json(pageResult(rows.map((o) => ({ ...listDto(o), ...paymentFields(pagos.get(o.id)) })), page, limit, total));
}
export async function detail(req, res) { res.json(await detailOf(Number(req.params.id))); }
export async function create(req, res) { const id = await service.createOrder(req.user, req.body); res.location(`/api/v1/admin/compras/${id}`).status(201).json(await detailOf(id)); }
export async function authorize(req, res) { res.json(await detailOf(await service.authorize(req.user, Number(req.params.id)))); }
export async function annul(req, res) { res.json(await detailOf(await service.annul(Number(req.params.id)))); }
export async function receive(req, res) { res.status(201).json(await detailOf(await service.receive(req.user, Number(req.params.id), req.body))); }

// ---- Catálogo del proveedor (CORRECCIONES_BACKEND A2) ----
const catalogDto = (x) => ({ proveedorId: x.proveedorId, productoId: x.productoId, codigo: x.productoId, nombre: x.producto?.nombre, costoUnit: Number(dec(x.costoUnit).toFixed(4)), codigoProveedor: x.codigoProveedor, cantidadMinima: x.cantidadMinima, estado: x.estado, stock: x.producto?.stock ?? 0 });
export async function catalog(req, res) { res.json((await service.catalog(req.params.id)).map((x) => ({ ...catalogDto(x), ...empaqueDto(x) }))); }
export async function upsertCatalog(req, res) { res.json(catalogDto(await service.upsertCatalog(req.params.id, req.params.productoId, req.body))); }
export async function removeFromCatalog(req, res) { res.json(catalogDto(await service.removeFromCatalog(req.params.id, req.params.productoId))); }
