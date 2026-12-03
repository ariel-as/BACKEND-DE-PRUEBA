import { prisma } from '../config/prisma.js';
import { vendibleLotWhere } from '../services/inventory.service.js';
const published = (categoriaId) => ({ estado: 'A', publicarWeb: 'S', ...(categoriaId ? { categoriaId } : {}) });
export const productRepository = {
  list: (skip, take, categoriaId) => prisma.producto.findMany({ where: published(categoriaId), include: { categoria: true, loteProductos: { where: vendibleLotWhere(), select: { cantidadDisponible: true } } }, orderBy: { nombre: 'asc' }, skip, take }),
  count: (categoriaId) => prisma.producto.count({ where: published(categoriaId) }),
  findPublished: (id) => prisma.producto.findFirst({ where: { id, estado: 'A', publicarWeb: 'S' }, include: { categoria: true, loteProductos: { where: vendibleLotWhere(), select: { cantidadDisponible: true } } } }),
  adminList: (where, skip, take) => prisma.producto.findMany({ where, include: { categoria: true, productoProveedors: { where: { estado: 'A' }, select: { costoUnit: true } }, loteProductos: { where: vendibleLotWhere(), select: { cantidadDisponible: true } } }, orderBy: { nombre: 'asc' }, skip, take }),
  findById: (id) => prisma.producto.findUnique({ where: { id }, include: { categoria: true, productoProveedors: { where: { estado: 'A' }, select: { costoUnit: true } }, loteProductos: { where: vendibleLotWhere(), select: { cantidadDisponible: true } } } }),
  adminCount: (where) => prisma.producto.count({ where }),
  gym: () => prisma.gimnasio.findFirst()
};
