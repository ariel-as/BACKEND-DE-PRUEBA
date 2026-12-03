// Datos de demostración (DATOS_DEMO_BACKEND.md).
// Uso: npm run datos:demo (simulación) | npm run datos:demo -- --aplicar (escribe).
// La base sale de DATABASE_URL; la clave de los usuarios, de DEMO_CLAVE.
// Crea todo con los services de la app; es idempotente (códigos y correos fijos, secciones con guarda).
import { prisma } from '../config/prisma.js';
import { permisosDe } from '../config/permisos.js';
import { plantillas } from '../config/plantillas-rutina.js';
import { userRepository } from '../models/user.repository.js';
import { createRow } from '../factories/repository.factory.js';
import { register } from '../services/auth.service.js';
import { createStaff } from '../services/security.service.js';
import { createProduct, adjustStock, writeOffLot, setLotBlock } from '../services/inventory.service.js';
import * as purchases from '../services/purchase.service.js';
import { createLocalEnrollment, createWebEnrollment } from '../services/enrollment.service.js';
import { sellDayPass } from '../services/entry.service.js';
import { create as createRoutine } from '../services/routine.service.js';
import { createLocalSale, quoteLocalSale, annulSale } from '../services/sale.service.js';
import { createOrder as createWebOrder, changeState, cancelOwn } from '../services/order.service.js';
import { generateInvoice } from '../services/invoice.service.js';
import { customerReturn } from '../services/credit-note.service.js';
import { currentShift, openShift } from '../services/cash.service.js';
import { conIva, r2 } from '../utils/money.js';
import { localToday, addDays, asDate } from '../utils/dates.js';

const aplicar = process.argv.includes('--aplicar');
const CLAVE = process.env.DEMO_CLAVE || 'PlanetaGym2026';
const hoy = localToday();
const creado = [], omitido = [], fallas = [];
const log = (s) => console.log(s);

// Cédula ecuatoriana válida a partir de 9 dígitos.
const cedula = (nueve) => nueve + String((10 - [...nueve].reduce((n, d, i) => { let x = Number(d); if (i % 2 === 0) { x *= 2; if (x > 9) x -= 9; } return n + x; }, 0) % 10) % 10);
const diasAtras = (n, h = 10) => new Date(asDate(addDays(hoy, -n)).getTime() + (h - 12) * 3600000);

async function paso(nombre, fn) {
  if (!aplicar) { log(`[simulación] ${nombre}`); return null; }
  try { const r = await fn(); creado.push(nombre); log(`[ok] ${nombre}`); return r; }
  catch (e) { fallas.push(`${nombre}: ${e.mensaje || e.message}`); log(`[falla] ${nombre}: ${e.mensaje || e.message}`); return null; }
}
async function sessionUser(id) {
  const u = await userRepository.findSessionUser(id), roles = u.rolesAsignados.map((r) => r.rol.id);
  return { id: u.id, login: u.login, roles, rol: roles.includes('ADM') ? 'admin' : roles.some((r) => r !== 'CLI') ? 'staff' : 'user', clienteId: u.cliente?.id ?? null, empleadoId: u.empleado?.id ?? null, empleadoActivo: u.empleado?.estado === 'A', nombre: u.login, permisos: permisosDe(roles) };
}

// ---------- Datos fijos ----------
const EMPLEADOS = [
  // cédula, nombre, apellido, cargo, turno, especialidad, correo de la cuenta, rol
  [cedula('171845263'), 'Gabriela', 'Andrade Salazar', 'REC', 'MAN', null, 'gabriela.andrade@planetafitness.ec', 'REC'],
  [cedula('171845264'), 'Patricia', 'Chiriboga León', 'CON', 'MED', null, 'patricia.chiriboga@planetafitness.ec', 'CON'],
  [cedula('171845265'), 'Diego', 'Villacís Mora', 'ENT', 'MAN', 'Musculación', 'diego.villacis@planetafitness.ec', 'ENT'],
  [cedula('171845266'), 'Andrea', 'Paredes Jácome', 'ENT', 'MED', 'Funcional y HIIT', null, null],
  [cedula('171845267'), 'Javier', 'Cevallos Ortiz', 'ENT', 'TAR', 'Crossfit', null, null]
];
const CLIENTES = [
  [cedula('172093841'), 'María José', 'Guamán Toapanta', 'mariajose.guaman@gmail.com', '0987456123', 'PRI'],
  [cedula('172093842'), 'Carlos', 'Benítez Yépez', 'carlos.benitez@hotmail.com', '0998741236', 'INT'],
  [cedula('172093843'), 'Daniela', 'Pazmiño Rivera', 'daniela.pazmino@gmail.com', '0984123657', 'PRI'],
  [cedula('172093844'), 'Sebastián', 'Herrera Lasso', 'sebastian.herrera@outlook.com', '0991237485', 'AVA'],
  [cedula('172093845'), 'Valeria', 'Espinosa Cueva', 'valeria.espinosa@gmail.com', '0978564123', 'INT'],
  [cedula('172093846'), 'Andrés', 'Montalvo Proaño', 'andres.montalvo@yahoo.com', '0962145873', 'PRI']
];
const PROVEEDORES = [
  ['1793184527001', 'Importadora Andina de Suplementos S.A.', '0223456789', 'ventas@andinasuplementos.ec', 'Av. de los Shyris N35-52, Quito', 'Rocío Almeida'],
  ['1791842365001', 'Comercial Deportiva Pichincha Cía. Ltda.', '0226547812', 'pedidos@deportivapichincha.ec', 'Av. 10 de Agosto N24-18, Quito', 'Fernando Ruiz'],
  ['0992741853001', 'Nutrición Total del Ecuador S.A.', '0423987456', 'comercial@nutriciontotal.ec', 'Av. Francisco de Orellana, Guayaquil', 'Lucía Mendoza']
];
// id, nombre, categoría, unidad, precio sin IVA, stock inicial, stockMin, costo, caducidad (días) o null, publicarWeb, descripción
const PRODUCTOS = [
  ['PF0101', 'Proteína Whey Gold Standard 2 lb', 'PRO', 'UND', 48.70, 12, 3, 32.5, 200, 'S', 'Proteína de suero de leche, sabor chocolate, 2 libras.'],
  ['PF0102', 'Creatina monohidratada 300 g', 'SUP', 'UND', 26.09, 12, 3, 16.8, 240, 'S', 'Creatina monohidratada micronizada sin sabor, 300 g.'],
  ['PF0103', 'Barra proteica Quest 60 g', 'SNK', 'UND', 2.83, 20, 5, 1.6, 90, 'S', 'Barra con 20 g de proteína, sabor galleta con crema.'],
  ['PF0104', 'Electrolitos en polvo 20 sobres', 'SUP', 'UND', 13.04, 10, 2, 7.9, 150, 'S', 'Caja de 20 sobres de electrolitos sabor limón.'],
  ['PF0105', 'Pre-entreno C4 Original 30 servicios', 'SUP', 'UND', 34.78, 8, 2, 22.0, 180, 'S', 'Pre-entreno con cafeína y beta-alanina, sabor frutos rojos.'],
  ['PF0106', 'Guantes de entrenamiento con muñequera', 'ACC', 'UND', 15.65, 10, 2, 8.5, null, 'S', 'Guantes acolchados con cierre de velcro, talla M.'],
  ['PF0107', 'Banda elástica de resistencia media', 'ACC', 'UND', 8.70, 15, 3, 4.2, null, 'S', 'Banda de látex de resistencia media para movilidad y fuerza.'],
  ['PF0108', 'Toalla deportiva de microfibra', 'ACC', 'UND', 7.83, 3, 2, 3.9, null, 'S', 'Toalla de microfibra de secado rápido, 40 x 80 cm.'],
  ['PF0109', 'Agua Vivant 500 ml', 'BEB', 'BOT', 0.65, 30, 6, 0.32, 300, 'N', 'Botella de agua purificada Vivant de 500 ml.'],
  ['PF0110', 'Gatorade Naranja 500 ml', 'BEB', 'BOT', 1.30, 24, 6, 0.75, 300, 'N', 'Bebida hidratante sabor naranja, 500 ml.'],
  ['PF0111', 'Cuerda para saltar con rodamientos', 'ACC', 'UND', 10.43, 2, 6, 5.1, null, 'S', 'Cuerda de acero recubierto con mangos de aluminio.']
];
// Catálogo: proveedor → productos (costo pactado, código del proveedor, cantidad mínima).
const CATALOGO = {
  '1793184527001': [['PF0101', 31.9, 'IAS-WG2', 2], ['PF0102', 16.2, 'IAS-CR300', 2], ['PF0105', 21.5, 'IAS-C430', 1], ['PF0104', 7.6, 'IAS-EL20', 2]],
  '1791842365001': [['PF0106', 8.2, 'CDP-GU-M', 2], ['PF0107', 4.0, 'CDP-BE-MED', 5], ['PF0108', 3.7, 'CDP-TM40', 5], ['PF0111', 4.9, 'CDP-CS-AL', 2]],
  '0992741853001': [['PF0103', 1.5, 'NTE-BQ60', 12], ['PF0109', 0.3, 'NTE-AV500', 24], ['PF0110', 0.72, 'NTE-GN500', 24], ['PF0101', 32.2, 'NTE-WHEY2', 2]]
};

// ---------- Ejecución ----------
log(`Modo: ${aplicar ? 'APLICAR' : 'SIMULACIÓN (no escribe nada)'}`);
const adminRol = await prisma.usuarioRol.findFirst({ where: { rolId: 'ADM', estado: 'A', usuario: { estado: 'A', empleado: { isNot: null } } }, orderBy: { usuarioId: 'asc' } });
if (!adminRol) { log('No hay un administrador con empleado; no se puede continuar.'); process.exit(1); }
const adm = await sessionUser(adminRol.usuarioId);
const roles = (await prisma.rol.findMany({ select: { id: true } })).map((r) => r.id);
const pr001 = await prisma.proveedor.findUnique({ where: { id: 'PR001' } });
log(`Administrador: ${adm.login}. Roles: ${roles.join(', ')}. PR001: ${pr001 ? `existe (${pr001.nombre}), no se toca` : 'no existe'}.`);

// 1-2. Empleados, entrenadores y usuarios del personal.
for (const [id, nombre, apellido, cargoId, turnoId, especialidad, login, rol] of EMPLEADOS) {
  if (await prisma.empleado.findUnique({ where: { id } })) omitido.push(`empleado ${nombre} ${apellido}`);
  else await paso(`empleado ${nombre} ${apellido} (${cargoId})`, () => createRow('empleado', { id, cargoId, turnoId, nombre, apellido, telefono: `099${id.slice(3, 10)}`, correo: login || `${nombre.toLowerCase()}.${apellido.split(' ')[0].toLowerCase()}@planetafitness.ec`.normalize('NFD').replace(/[̀-ͯ]/g, ''), especialidad, fechaIngreso: addDays(hoy, -200), estado: 'A' }));
  if (!login) continue;
  if (!roles.includes(rol)) { fallas.push(`usuario ${login}: el rol ${rol} no existe`); continue; }
  if (await prisma.usuario.findUnique({ where: { login } })) omitido.push(`usuario ${login}`);
  else await paso(`usuario ${login} (${rol})`, () => createStaff({ login, password: CLAVE, roles: [rol], empleadoId: id }));
}
const otrosRoles = roles.filter((r) => !['ADM', 'CLI', 'REC', 'CON', 'ENT'].includes(r));
if (otrosRoles.length) fallas.push(`roles sin usuario demo (no previstos): ${otrosRoles.join(', ')}`);

// 1. Clientes con cuenta web.
for (const [id, nombre, apellido, correo, telefono, nivelId] of CLIENTES) {
  if (await prisma.cliente.findUnique({ where: { id } })) omitido.push(`cliente ${nombre} ${apellido}`);
  else await paso(`cliente ${nombre} ${apellido} (${correo})`, () => register({ cedula: id, nombre, apellido, correo, telefono, nivelId, contrasena: CLAVE }));
}

// 3. Categorías (solo si hay menos de 3) y las que usan los productos.
const cats = (await prisma.categoria.findMany()).map((c) => c.id);
for (const [id, descripcion] of [['PRO', 'Proteínas'], ['SUP', 'Suplementos'], ['ACC', 'Accesorios'], ['BEB', 'Bebidas'], ['SNK', 'Snacks']]) {
  if (!cats.includes(id)) await paso(`categoría ${descripcion}`, () => createRow('categoria', { id, descripcion }));
}

// 4. Proveedores.
for (const [id, nombre, telefono, correo, direccion, contacto] of PROVEEDORES) {
  if (await prisma.proveedor.findUnique({ where: { id } })) omitido.push(`proveedor ${nombre}`);
  else await paso(`proveedor ${nombre}`, () => createRow('proveedor', { id, nombre, telefono, correo, direccion, contacto }));
}

// 6. Productos con su lote inicial (kárdex y costo promedio por el service).
for (const [id, nombre, categoriaId, unidadMedidaId, precio, stock, stockMin, costoUnit, cad, publicarWeb, descripcion] of PRODUCTOS) {
  if (await prisma.producto.findUnique({ where: { id } })) { omitido.push(`producto ${nombre}`); continue; }
  await paso(`producto ${nombre} (${cad ? 'FEFO' : 'FIFO'}${publicarWeb === 'N' ? ', solo mostrador' : ''}${stockMin > stock ? ', stock bajo' : ''})`, () => createProduct({ id, nombre, categoriaId, unidadMedidaId, precio, stock, stockMin, costoUnit, pagaIva: 'S', esContable: 'S', controlaCaducidad: cad ? 'S' : 'N', ...(cad ? { fechaCaducidad: addDays(hoy, cad) } : {}), publicarWeb, estado: 'A', descripcion }, adm.empleadoId));
}

// 5. Catálogo de cada proveedor (upsert: idempotente).
for (const [prov, items] of Object.entries(CATALOGO)) for (const [productoId, costoUnit, codigoProveedor, cantidadMinima] of items) {
  await paso(`catálogo ${prov} → ${productoId} a ${costoUnit}`, () => purchases.upsertCatalog(prov, productoId, { costoUnit, codigoProveedor, cantidadMinima, estado: 'A' }));
}

// Caja abierta para los cobros.
async function asegurarCaja() {
  try { return await currentShift(); } catch { /* no hay turno abierto */ }
  for (const t of await prisma.turno.findMany({ orderBy: { id: 'asc' } })) {
    try { return await openShift(adm, { turnoId: t.id, saldoInicial: 50 }); } catch { /* turno ya usado */ }
  }
  throw new Error('No se pudo abrir un turno de caja hoy.');
}
if (aplicar) await paso('turno de caja abierto para los cobros', asegurarCaja);

const demoProv = PROVEEDORES.map((p) => p[0]), demoProd = PRODUCTOS.map((p) => p[0]);
const demoCli = CLIENTES.map((c) => c[0]);
const ventasHechas = [], facturasHechas = [];

// 7-8. Órdenes de compra por estado; las recibidas crean lotes (incluidos 3 que caducan en 15 días).
if (await prisma.ordenCompra.findFirst({ where: { proveedorId: { in: demoProv } } })) omitido.push('órdenes de compra (ya existen)');
else {
  const [p1, p2, p3] = demoProv;
  const plan = [
    ['P', p1, [['PF0101', 4], ['PF0102', 4]]], ['P', p2, [['PF0106', 4]]], ['P', p3, [['PF0103', 24]]],
    ['A', p1, [['PF0105', 3]]], ['A', p2, [['PF0107', 10]]], ['A', p3, [['PF0109', 48]]],
    ['R', p1, [['PF0101', 10], ['PF0104', 10]]], ['R', p2, [['PF0108', 12], ['PF0111', 4]]], ['R', p3, [['PF0103', 24], ['PF0110', 24]]],
    ['M', p1, [['PF0102', 10]]],
    ['X', p1, [['PF0104', 4]]], ['X', p2, [['PF0107', 5]]], ['X', p3, [['PF0110', 24]]]
  ];
  const caducidad = { PF0101: 9, PF0104: 5, PF0103: 13, PF0110: 200, PF0102: 220 };
  let i = 0;
  for (const [estado, proveedorId, items] of plan) {
    i += 1;
    const o = await paso(`orden de compra ${estado} a ${proveedorId}`, async () => {
      const id = await purchases.createOrder(adm, { proveedorId, items: items.map(([productoId, cantidad]) => ({ productoId, cantidad })) });
      if (['A', 'R', 'M'].includes(estado)) await purchases.authorize(adm, id);
      if (estado === 'R' || estado === 'M') await purchases.receive(adm, id, { observacion: 'Recepción de mercadería', items: items.map(([productoId, cantidad]) => ({ productoId, cantidad: estado === 'M' ? Math.floor(cantidad / 2) : cantidad, ...(caducidad[productoId] ? { fechaCaducidad: addDays(hoy, caducidad[productoId]) } : {}) })) });
      if (estado === 'X') await purchases.annul(id);
      return id;
    });
    if (o) await prisma.ordenCompra.update({ where: { id: o }, data: { fecha: diasAtras(30 - i * 2) } });
  }
}

// 9. Ajustes de inventario con observación.
{
  for (const [productoId, cantidad, observacion] of [
    ['PF0106', 2, 'Conteo físico: sobrante en bodega'], ['PF0107', 3, 'Reposición por devolución interna de sala'], ['PF0111', 1, 'Unidad encontrada en el inventario de fin de mes'],
    ['PF0107', -1, 'Banda rota durante la exhibición'], ['PF0109', -2, 'Botellas dañadas en el transporte'], ['PF0106', -1, 'Par de guantes con costura defectuosa']
  ]) {
    if (await prisma.kardex.findFirst({ where: { observacion, loteProductoIdRef1: { productoId } } })) { omitido.push(`ajuste ${productoId} (${cantidad})`); continue; }
    await paso(`ajuste ${cantidad > 0 ? 'de entrada' : 'de salida'} ${productoId} (${cantidad})`, () => adjustStock({ productoId, cantidad, observacion }, adm.empleadoId));
  }
}

// 10. Planes: deben existir 3 o más, con el pase diario.
const planes = await prisma.membresia.findMany({ where: { estado: 'A' } });
const pase = planes.find((m) => m.id === 'PDI');
const conRutina = planes.filter((m) => m.tipo === 'T' && m.incluyeRutina === 'S' && m.numPersonas === 1 && m.id !== 'PDI');
const webPlanes = conRutina.filter((m) => m.publicarWeb === 'S');
log(`Planes activos: ${planes.length} (pase diario: ${pase ? 'sí' : 'no'}).`);
if (planes.length < 3 || !pase) fallas.push('planes: hay menos de 3 planes o falta el pase diario; se crean desde el panel de Tablas');
const iva = Number((await prisma.gimnasio.findFirst())?.porcentajeIva ?? 0);
const totalPlan = (m) => Number(conIva(r2(m.precio), m.pagaIva === 'S' ? iva : 0).toFixed(2));
const user = {};
for (const [id, , , correo] of CLIENTES) { const u = await prisma.usuario.findUnique({ where: { login: correo } }); if (u) user[id] = await sessionUser(u.id); }

// 11. Inscripciones.
if (await prisma.inscripcionCliente.findFirst({ where: { clienteId: { in: demoCli } } })) omitido.push('inscripciones (ya existen)');
else if (aplicar && conRutina.length) {
  const [c1, c2, c3, c4, c5, c6] = demoCli;
  const vigente = async (cli, m, n, metodo) => {
    const id = await createLocalEnrollment(adm, { clienteId: cli, membresiaId: m.id, pagos: [{ metodoPago: metodo, monto: totalPlan(m), ...(metodo === 'TR' ? { referencia: `TRF${cli.slice(-6)}` } : {}) }] });
    await prisma.inscripcion.update({ where: { id }, data: { fechaRegistro: diasAtras(n) } });
    const f = await generateInvoice(adm, { inscripcionId: id, clienteId: cli }); facturasHechas.push(f.id);
    await prisma.factura.update({ where: { id: f.id }, data: { fecha: diasAtras(n, 11) } });
    return id;
  };
  for (const [cli, k, n, metodo] of [[c1, 0, 3, 'EF'], [c2, 1, 6, 'TR'], [c3, 2, 9, 'EF']]) await paso(`inscripción pagada y vigente ${cli}`, () => vigente(cli, conRutina[k % conRutina.length], n, metodo));
  for (const [cli, k, n] of [[c4, 0, 40], [c5, 1, 45], [c6, 0, 50]]) await paso(`inscripción vencida ${cli}`, async () => {
    const m = conRutina[k % conRutina.length], id = await vigente(cli, m, n, 'EF');
    await prisma.inscripcion.update({ where: { id }, data: { fechaInicio: asDate(addDays(hoy, -n)), fechaFin: asDate(addDays(hoy, -n + 30)), estado: 'V' } });
  });
  for (const [cli, k] of [[c4, 0], [c5, 1], [c6, 2]]) await paso(`inscripción web pendiente de pago ${cli}`, () => {
    if (!user[cli]) throw new Error('el cliente no tiene cuenta web');
    return createWebEnrollment(user[cli], { membresiaId: (webPlanes[k % webPlanes.length] || conRutina[0]).id });
  });
  if (pase) for (const [cli, metodo] of [[c4, 'EF'], [c5, 'TR'], [null, 'EF']]) await paso(`pase diario ${cli || 'CONSUMIDOR FINAL'}`, () => sellDayPass(adm, { clienteId: cli, metodoPago: metodo, ...(metodo === 'TR' ? { referencia: 'TRF908172' } : {}) }));
} else if (!aplicar) log('[simulación] 3 inscripciones vigentes, 3 vencidas, 3 web pendientes y 3 pases diarios');

// 12. Rutinas desde las 3 plantillas, para los 3 clientes con plan vigente.
const ent = await prisma.usuario.findUnique({ where: { login: EMPLEADOS[2][6] } });
if (await prisma.rutina.findFirst({ where: { clienteId: { in: demoCli } } })) omitido.push('rutinas (ya existen)');
else if (aplicar) {
  const entUser = ent ? await sessionUser(ent.id) : adm;
  for (const [i, cli] of demoCli.slice(0, 3).entries()) {
    const t = plantillas[i % plantillas.length];
    await paso(`rutina "${t.descripcion}" para ${cli}`, () => createRoutine(entUser, { clienteId: cli, nivelId: t.nivel, objetivo: ['Ganar masa muscular', 'Mejorar resistencia y bajar grasa', 'Fuerza general'][i], detalle: { dias: t.dias }, fechaInicio: hoy, fechaFin: addDays(hoy, 30) }));
  }
} else log('[simulación] 3 rutinas desde plantillas');

// 13, 15, 16. Ventas de mostrador con factura, anuladas y notas de crédito.
async function venta(cli, items, metodo, n) {
  const ya = await prisma.venta.findFirst({ where: { clienteId: cli, detalleVentas: { some: { productoId: items[0].productoId } } }, orderBy: { id: 'asc' } });
  if (ya) { if (!await prisma.factura.findFirst({ where: { ventaId: ya.id } })) await generateInvoice(adm, { ventaId: ya.id, clienteId: cli }); ventasHechas.push(ya.id); return ya.id; }
  const total = Number((await quoteLocalSale({ clienteId: cli, items })).total.toFixed(2));
  const v = await createLocalSale(adm, { clienteId: cli, items, pagos: [{ metodoPago: metodo, monto: total, ...(metodo === 'TR' ? { referencia: `TRF${String(n).padStart(4, '0')}77` } : {}) }] });
  const id = v.id ?? v;
  await prisma.venta.update({ where: { id }, data: { fecha: diasAtras(n, 16) } });
  const f = await generateInvoice(adm, { ventaId: id, clienteId: cli }); facturasHechas.push(f.id);
  await prisma.factura.update({ where: { id: f.id }, data: { fecha: diasAtras(n, 16) } });
  ventasHechas.push(id);
  return id;
}
if (await prisma.notaCredito.findFirst({ where: { clienteId: { in: demoCli } } })) omitido.push('ventas, facturas y notas de crédito (ya existen)');
else if (aplicar) {
  const [c1, c2, c3, c4, c5, c6] = demoCli;
  const ef = [], tr = [];
  // La primera vende las 3 toallas del lote inicial → ese lote queda agotado.
  for (const [cli, items, n] of [[c1, [{ productoId: 'PF0108', cantidad: 3 }], 28], [c2, [{ productoId: 'PF0101', cantidad: 1 }, { productoId: 'PF0109', cantidad: 2 }], 21], [c3, [{ productoId: 'PF0103', cantidad: 4 }], 14]]) ef.push(await paso(`venta en efectivo ${cli}`, () => venta(cli, items, 'EF', n)));
  for (const [cli, items, n] of [[c4, [{ productoId: 'PF0102', cantidad: 1 }], 25], [c5, [{ productoId: 'PF0106', cantidad: 1 }, { productoId: 'PF0110', cantidad: 2 }], 18], [c6, [{ productoId: 'PF0105', cantidad: 1 }], 11]]) tr.push(await paso(`venta por transferencia ${cli}`, () => venta(cli, items, 'TR', n)));
  for (const [cli, items, n, motivo] of [[c1, [{ productoId: 'PF0107', cantidad: 1 }], 20, 'El cliente se equivocó de producto antes de salir'], [c2, [{ productoId: 'PF0110', cantidad: 3 }], 12, 'Cobro duplicado por error de la recepcionista'], [c3, [{ productoId: 'PF0104', cantidad: 1 }], 5, 'El cliente desistió de la compra']]) {
    await paso(`venta anulada (factura por anular en el SRI) ${cli}`, async () => { const id = await venta(cli, items, 'EF', n); if ((await prisma.venta.findUnique({ where: { id } })).estado === 'C') await annulSale(adm, id, motivo); return id; });
  }
  // Notas de crédito sobre 3 ventas facturadas distintas; la primera se usa como pago NC.
  const notas = [];
  for (const [vid, productoId, destino, motivo] of [[ef[1], 'PF0101', 'R', 'Sabor equivocado, producto sellado'], [tr[1], 'PF0106', 'D', 'Costura abierta al primer uso'], [ef[2], 'PF0103', 'R', 'El cliente compró de más']]) {
    if (!vid) { fallas.push(`nota de crédito por ${motivo}: no se creó la venta de origen`); continue; }
    notas.push(await paso(`nota de crédito de la venta ${vid}`, () => customerReturn(adm, vid, { motivo, items: [{ productoId, cantidad: 1, destino }] })));
  }
  if (notas[0]) await paso('venta pagada con nota de crédito', async () => {
    const n = await prisma.notaCredito.findUnique({ where: { id: notas[0] } }), items = [{ productoId: 'PF0102', cantidad: 1 }];
    const total = Number((await quoteLocalSale({ clienteId: n.clienteId, items })).total.toFixed(2)), nc = Math.min(total, Number(n.saldo));
    const pagos = [{ metodoPago: 'NC', notaCreditoId: n.id, monto: nc }, ...(total > nc ? [{ metodoPago: 'EF', monto: Number((total - nc).toFixed(2)) }] : [])];
    return createLocalSale(adm, { clienteId: n.clienteId, items, pagos });
  });
} else log('[simulación] 3 ventas EF, 3 TR, 3 anuladas, sus facturas y 3 notas de crédito (1 usada como pago)');

// 14. Pedidos web.
if (await prisma.pedido.findFirst({ where: { usuario: { login: { in: CLIENTES.map((c) => c[3]) } } } })) omitido.push('pedidos web (ya existen)');
else if (aplicar) {
  const [c1, c2, c3, c4, c5, c6] = demoCli;
  const pedido = async (cli, items, n) => {
    if (!user[cli]) throw new Error('el cliente no tiene cuenta web');
    const p = await createWebOrder(user[cli], { metodoPago: 'EF', items });
    await prisma.pedido.update({ where: { id: p.id }, data: { fechaCreacion: diasAtras(n, 19) } });
    return p.id;
  };
  for (const [cli, items, n] of [[c1, [{ productoId: 'PF0103', cantidad: 2 }], 2], [c2, [{ productoId: 'PF0107', cantidad: 1 }], 1], [c3, [{ productoId: 'PF0101', cantidad: 1 }], 0]]) await paso(`pedido web pendiente ${cli}`, () => pedido(cli, items, n));
  for (const [cli, items, n] of [[c4, [{ productoId: 'PF0104', cantidad: 1 }], 26], [c5, [{ productoId: 'PF0106', cantidad: 1 }], 16], [c6, [{ productoId: 'PF0103', cantidad: 3 }], 8]]) await paso(`pedido web cobrado y entregado ${cli}`, async () => {
    const id = await pedido(cli, items, n), p = await prisma.pedido.findUnique({ where: { id } });
    await changeState(adm, id, { estado: 'C', pagos: [{ metodoPago: 'EF', monto: Number(p.total) }] });
    await changeState(adm, id, { estado: 'E' });
    return id;
  });
  for (const [cli, items, n] of [[c1, [{ productoId: 'PF0111', cantidad: 1 }], 22], [c2, [{ productoId: 'PF0102', cantidad: 1 }], 15], [c3, [{ productoId: 'PF0105', cantidad: 1 }], 7]]) await paso(`pedido web anulado ${cli}`, async () => { const id = await pedido(cli, items, n); await cancelOwn(user[cli], id); return id; });
} else log('[simulación] 3 pedidos pendientes, 3 entregados y 3 anulados');

// 8. Estados de lote: bloqueado, caducado con unidades y caducado dado de baja (sobre lotes de estos productos).
if (await prisma.loteProducto.findFirst({ where: { productoId: { in: demoProd }, estado: { in: ['C', 'B'] } } })) omitido.push('lotes bloqueado/caducados (ya existen)');
else if (aplicar) {
  const lote = (productoId) => prisma.loteProducto.findFirst({ where: { productoId, estado: 'D', cantidadDisponible: { gt: 0 } }, orderBy: { id: 'asc' } });
  const caducar = async (productoId) => { const l = await lote(productoId); if (!l) throw new Error(`sin lote disponible de ${productoId}`); await prisma.loteProducto.update({ where: { id: l.id }, data: { fechaIngreso: asDate(addDays(hoy, -60)), fechaCaducidad: asDate(addDays(hoy, -2)), estado: 'C' } }); return l.id; };
  await paso('lote bloqueado (PF0106)', async () => { const l = await lote('PF0106'); if (!l) throw new Error('sin lote disponible'); await setLotBlock(l.id, true); return l.id; });
  await paso('lote caducado con unidades, pendiente de baja (PF0105)', () => caducar('PF0105'));
  await paso('lote caducado y dado de baja (PF0102)', async () => { const id = await caducar('PF0102'); await writeOffLot(id, 'Baja por caducidad: producto vencido', adm.empleadoId); return id; });
} else log('[simulación] lote bloqueado, caducado con unidades y caducado dado de baja');

// Resumen.
log(`\nCreados: ${creado.length}. Ya existían: ${omitido.length}. Fallas: ${fallas.length}.`);
for (const o of omitido) log(`  ya existía: ${o}`);
for (const f of fallas) log(`  falla: ${f}`);
await prisma.$disconnect();
