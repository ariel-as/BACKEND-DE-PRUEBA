import { productRepository } from '../models/product.repository.js';
import { pagination, pageResult } from '../utils/pagination.js';
import { ApiError } from '../utils/ApiError.js';
import { conIva, num, num4, dec } from '../utils/money.js';
import { createProduct, updateProduct, deactivateProduct, salidaInfo, proximasCaducidades, caducidadDe, stockVendible, createFromSupplier as createFromSupplierService } from '../services/inventory.service.js';

const gymIva = async () => (await productRepository.gym())?.porcentajeIva ?? 0;
function dto(p, gymPct) {
  const iva = p.pagaIva === 'S' ? num(gymPct) : 0;
  return { id: p.id, nombre: p.nombre, descripcion: p.descripcion, imagenUrl: p.imagenUrl ?? null, categoriaId: p.categoriaId, categoria: p.categoria?.descripcion, unidadMedidaId: p.unidadMedidaId, contenido: p.contenido == null ? null : Number(p.contenido), talla: p.talla, precio: num(p.precioVenta), porcentajeIva: iva, precioConIva: num(conIva(p.precioVenta, iva)), stock: p.stock, ...(p.loteProductos || p.esContable !== 'S' ? { stockVendible: stockVendible(p) } : {}), disponible: p.estado === 'A' && (p.loteProductos || p.esContable !== 'S' ? stockVendible(p) : p.stock) > 0, ...salidaInfo(p), createdAt: p.fechaCreacion };
}
const adminDto = (p, pct, exp = {}) => ({ ...dto(p, pct), stockMin: p.stockMin, costoPromedio: num4(p.costoPromedio), pagaIva: p.pagaIva, esContable: p.esContable, diasAlertaCad: p.diasAlertaCad, publicarWeb: p.publicarWeb, estado: p.estado, proximaCaducidad: exp.proximaCaducidad ?? null, diasParaCaducar: exp.diasParaCaducar ?? null, ...(p.productoProveedors ? { revisarPrecio: revisarPrecio(p) } : {}) });
// A3: true si el precio de venta sin IVA es menor o igual al costo (el promedio, o el pactado más alto si aún no hay stock).
function revisarPrecio(p) {
  const pactado = p.productoProveedors.reduce((m, x) => (dec(x.costoUnit).gt(m) ? dec(x.costoUnit) : m), dec(0));
  const costo = p.stock > 0 || !p.productoProveedors.length ? dec(p.costoPromedio) : pactado;
  return dec(p.precioVenta).lte(costo);
}
export async function createFromSupplier(req, res) { const p = await createFromSupplierService(req.params.id, req.body); res.location(`/api/v1/productos/${encodeURIComponent(p.id)}`).status(201).json(adminDto(p, await gymIva())); }
export async function list(req, res) { const { page, limit, skip } = pagination(req.query); if (Object.keys(req.query).some((k) => !['page', 'limit', 'categoria'].includes(k))) throw new ApiError(400, 'Hay filtros no permitidos.'); const [rows, total, pct] = await Promise.all([productRepository.list(skip, limit, req.query.categoria), productRepository.count(req.query.categoria), gymIva()]); res.json(pageResult(rows.map((p) => dto(p, pct)), page, limit, total)); }
export async function get(req, res) { const p = await productRepository.findPublished(req.params.id); if (!p) throw new ApiError(404, 'Producto no encontrado.'); res.json(dto(p, await gymIva())); }
export async function adminList(req, res) {
  const { page, limit, skip } = pagination(req.query);
  if (Object.keys(req.query).some((k) => !['page', 'limit', 'estado', 'orden'].includes(k))) throw new ApiError(400, 'Hay filtros no permitidos.');
  const orden = req.query.orden;
  if (orden && orden !== 'caducidad') throw new ApiError(400, 'orden solo admite caducidad.');
  const where = req.query.estado ? { estado: String(req.query.estado) } : {};
  const [rows, total, pct, proximas] = await Promise.all([
    productRepository.adminList(where, orden === 'caducidad' ? 0 : skip, orden === 'caducidad' ? 10000 : limit),
    productRepository.adminCount(where), gymIva(), proximasCaducidades()
  ]);
  let mapped = rows.map((p) => adminDto(p, pct, caducidadDe(p, proximas)));
  if (orden === 'caducidad') mapped = mapped.sort((a, b) => {
    if (a.proximaCaducidad === b.proximaCaducidad) return a.id.localeCompare(b.id);
    if (!a.proximaCaducidad) return 1;
    if (!b.proximaCaducidad) return -1;
    return a.proximaCaducidad.localeCompare(b.proximaCaducidad);
  });
  res.json(pageResult(orden === 'caducidad' ? mapped.slice(skip, skip + limit) : mapped, page, limit, total));
}
export async function adminGet(req, res) {
  const p = await productRepository.findById(req.params.id);
  if (!p) throw new ApiError(404, 'Producto no encontrado.');
  res.json(adminDto(p, await gymIva(), caducidadDe(p, await proximasCaducidades())));
}
export async function create(req, res) { const p = await createProduct(req.body, req.user.empleadoId); res.location(`/api/v1/productos/${encodeURIComponent(p.id)}`).status(201).json(adminDto(p, await gymIva())); }
export async function update(req, res) { const p = await updateProduct(req.params.id, req.body, req.user.empleadoId); res.json(adminDto(p, await gymIva())); }
export async function remove(req, res) { await deactivateProduct(req.params.id); res.status(204).end(); }
