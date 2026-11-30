import { conIva, dec } from '../utils/money.js';

// Productos que solo se venden en caja (publicarWeb = 'N', sin imagen), con lote inicial y kárdex.
export const PRODUCTOS_CAJA = [
  ['PF0012', 'Agua Tesalia sin gas 500 ml', 'BEB', 'BOT', 0.75, 'Botella de agua Tesalia sin gas de 500 ml.'],
  ['PF0013', 'Agua Güitig con gas 600 ml', 'BEB', 'BOT', 1.00, 'Botella de agua mineral Güitig con gas de 600 ml.'],
  ['PF0014', 'Agua Cielo 625 ml', 'BEB', 'BOT', 0.75, 'Botella de agua Cielo de 625 ml.'],
  ['PF0015', 'Agua Dasani 600 ml', 'BEB', 'BOT', 0.80, 'Botella de agua Dasani de 600 ml.'],
  ['PF0016', 'Powerade Mora Azul 500 ml', 'BEB', 'BOT', 1.50, 'Bebida hidratante Powerade sabor mora azul, 500 ml.'],
  ['PF0017', 'Powerade Frutas Tropicales 500 ml', 'BEB', 'BOT', 1.50, 'Bebida hidratante Powerade sabor frutas tropicales, 500 ml.'],
  ['PF0018', 'Monster Energy 473 ml', 'BEB', 'UND', 2.75, 'Bebida energizante Monster Energy en lata de 473 ml.'],
  ['PF0019', 'Amper energizante 473 ml', 'BEB', 'UND', 1.25, 'Bebida energizante Amper en lata de 473 ml.'],
  ['PF0020', 'Yogur proteico bebible 250 ml', 'SNK', 'UND', 2.25, 'Yogur bebible alto en proteína, 250 ml.'],
  ['PF0021', 'Galletas con proteína 60 g', 'SNK', 'UND', 2.00, 'Paquete de galletas con proteína de 60 g.'],
  ['PF0022', 'Gomitas con creatina (sobre de 5)', 'SUP', 'UND', 2.50, 'Sobre con 5 gomitas de creatina monohidrato.']
];
const IVA = 15, STOCK = 24;

// Precio sin IVA (2 decimales) cuyo total con IVA queda más cerca del precio final.
export const precioSinIva = (final) => {
  const base = dec(final).div(1 + IVA / 100).toDecimalPlaces(2);
  return [base.minus('0.01'), base, base.plus('0.01')]
    .map((p) => ({ p, d: conIva(p, IVA).minus(final).abs() }))
    .sort((a, b) => a.d.cmp(b.d))[0].p;
};

const caducidad = () => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + 6); d.setUTCHours(17, 0, 0, 0); return d; };

// Devuelve las acciones pendientes; si aplicar = true, las escribe.
export async function productosCaja(prisma, aplicar) {
  const acciones = [];
  const pf11 = await prisma.producto.findUnique({ where: { id: 'PF0011' }, select: { publicarWeb: true, imagenUrl: true } });
  if (pf11 && (pf11.publicarWeb !== 'N' || pf11.imagenUrl)) {
    acciones.push({ producto: 'PF0011', accion: 'publicarWeb → N, sin imagen' });
    if (aplicar) await prisma.producto.update({ where: { id: 'PF0011' }, data: { publicarWeb: 'N', imagenUrl: null } });
  }
  for (const [id, nombre, categoriaId, unidadMedidaId, final, descripcion] of PRODUCTOS_CAJA) {
    const precioVenta = precioSinIva(final), cost = Number(precioVenta) * 0.6;
    const actual = await prisma.producto.findUnique({ where: { id } });
    const lote = actual && await prisma.loteProducto.findFirst({ where: { productoId: id, ordenCompraId: null } });
    const fila = { producto: id, nombre, precioVenta: precioVenta.toFixed(2), conIva: conIva(precioVenta, IVA).toFixed(2), costo: cost.toFixed(4) };
    if (!actual) acciones.push({ ...fila, accion: `crear + lote ${STOCK} u + kárdex` });
    else if (!lote) acciones.push({ ...fila, accion: `lote ${STOCK} u + kárdex` });
    else if (actual.publicarWeb !== 'N' || actual.imagenUrl) acciones.push({ ...fila, accion: 'publicarWeb → N, sin imagen' });
    else continue;
    if (!aplicar) continue;
    const datos = { nombre, descripcion, imagenUrl: null, publicarWeb: 'N', estado: 'A' };
    await prisma.producto.upsert({
      where: { id },
      create: { id, categoriaId, unidadMedidaId, ...datos, precioVenta: precioVenta.toFixed(2), costoPromedio: cost.toFixed(4), pagaIva: 'S', stock: 0, stockMin: 5, esContable: 'S', controlaCaducidad: 'S', diasAlertaCad: 30, metodoSalida: 'E', metodoValora: 'P' },
      update: datos
    });
    if (lote) continue;
    await prisma.$transaction(async (tx) => {
      const fecha = new Date();
      const nuevo = await tx.loteProducto.create({ data: { productoId: id, fechaIngreso: fecha, fechaCaducidad: caducidad(), cantidadInicial: STOCK, cantidadDisponible: STOCK, costoUnit: cost.toFixed(2), estado: 'D' } });
      await tx.kardex.create({ data: { loteProductoId: nuevo.id, tipoMovimientoId: 'AJP', empleadoId: '1711111110', fecha, cantidad: STOCK, costoUnit: cost.toFixed(4), saldoCantidad: STOCK, costoPromedio: cost.toFixed(4), saldoValor: (STOCK * cost).toFixed(2), observacion: 'Inventario inicial' } });
      await tx.producto.update({ where: { id }, data: { stock: STOCK, costoPromedio: cost.toFixed(4) } });
    });
  }
  return acciones;
}
