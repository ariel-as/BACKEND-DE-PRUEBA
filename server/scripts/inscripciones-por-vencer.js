// Inscripciones por vencer (BACK_INSCRIPCIONES_POR_VENCER.md).
// Uso: npm run datos:vencer (simulación) | npm run datos:vencer -- --aplicar (escribe).
// La base sale de DATABASE_URL. Crea 4 clientes nuevos y una inscripción mensual cobrada en efectivo
// con su factura, usando los services de la app; luego mueve solo sus fechas. Idempotente por cédula.
import { prisma } from '../config/prisma.js';
import { permisosDe } from '../config/permisos.js';
import { userRepository } from '../models/user.repository.js';
import { createRow } from '../factories/repository.factory.js';
import { createLocalEnrollment } from '../services/enrollment.service.js';
import { generateInvoice } from '../services/invoice.service.js';
import { currentShift, openShift } from '../services/cash.service.js';
import { conIva, r2 } from '../utils/money.js';
import { localToday, asDate } from '../utils/dates.js';

const aplicar = process.argv.includes('--aplicar');
const log = (s) => console.log(s);
const creados = [], omitidos = [], fallas = [];

// Cédula ecuatoriana válida a partir de 9 dígitos.
const cedula = (nueve) => nueve + String((10 - [...nueve].reduce((n, d, i) => { let x = Number(d); if (i % 2 === 0) { x *= 2; if (x > 9) x -= 9; } return n + x; }, 0) % 10) % 10);

// cédula, nombre, apellido, correo, teléfono, fechaInicio, fechaFin
const CLIENTES = [
  [cedula('171563482'), 'Fernanda', 'Quishpe Arroyo', 'fernanda.quishpe@gmail.com', '0985214763', '2026-11-08', '2026-12-08'],
  [cedula('171563483'), 'Luis', 'Tapia Granda', 'luis.tapia@hotmail.com', '0997458213', '2026-11-09', '2026-12-09'],
  [cedula('171563484'), 'Camila', 'Navarrete Ruales', 'camila.navarrete@outlook.com', '0983652147', '2026-11-10', '2026-12-10'],
  [cedula('171563485'), 'Mateo', 'Calderón Endara', 'mateo.calderon@gmail.com', '0961478325', '2026-11-11', '2026-12-11']
];

async function sessionUser(id) {
  const u = await userRepository.findSessionUser(id), roles = u.rolesAsignados.map((r) => r.rol.id);
  return { id: u.id, login: u.login, roles, rol: roles.includes('ADM') ? 'admin' : roles.some((r) => r !== 'CLI') ? 'staff' : 'user', clienteId: u.cliente?.id ?? null, empleadoId: u.empleado?.id ?? null, empleadoActivo: u.empleado?.estado === 'A', nombre: u.login, permisos: permisosDe(roles) };
}

log(`Modo: ${aplicar ? 'APLICAR' : 'SIMULACIÓN (no escribe nada)'}`);
const adminRol = await prisma.usuarioRol.findFirst({ where: { rolId: 'ADM', estado: 'A', usuario: { estado: 'A', empleado: { isNot: null } } }, orderBy: { usuarioId: 'asc' } });
if (!adminRol) { log('No hay un administrador con empleado; no se puede continuar.'); await prisma.$disconnect(); process.exit(1); }
const adm = await sessionUser(adminRol.usuarioId);

const filtroPlan = { estado: 'A', tipo: 'T', numPersonas: 1, duracion: 1, unidadDuracion: 'M' };
const plan = await prisma.membresia.findFirst({ where: { ...filtroPlan, id: 'MI1' } }) || await prisma.membresia.findFirst({ where: filtroPlan, orderBy: { id: 'asc' } });
if (!plan) { log('No hay un plan individual mensual activo; no se puede continuar.'); await prisma.$disconnect(); process.exit(1); }
const iva = Number((await prisma.gimnasio.findFirst())?.porcentajeIva ?? 0);
const total = Number(conIva(r2(plan.precio), plan.pagaIva === 'S' ? iva : 0).toFixed(2));
log(`Administrador: ${adm.login}. Plan: ${plan.id} ${plan.nombre} ($${total}). Hoy: ${localToday()}.`);

async function asegurarCaja() {
  try { return await currentShift(); } catch { /* no hay turno abierto */ }
  for (const t of await prisma.turno.findMany({ orderBy: { id: 'asc' } })) {
    try { return await openShift(adm, { turnoId: t.id, saldoInicial: 50 }); } catch { /* turno ya usado */ }
  }
  throw new Error('No se pudo abrir un turno de caja hoy.');
}

let cajaLista = false;
for (const [id, nombre, apellido, correo, telefono, inicio, fin] of CLIENTES) {
  const etiqueta = `${id} ${nombre} ${apellido} (vence ${fin})`;
  if (await prisma.cliente.findUnique({ where: { id } })) { omitidos.push(etiqueta); continue; }
  if (!aplicar) { log(`[simulación] cliente e inscripción ${etiqueta}`); continue; }
  try {
    if (!cajaLista) { await asegurarCaja(); cajaLista = true; }
    await createRow('cliente', { id, nombre, apellido, correo, telefono, esEstudiante: 'N', estado: 'A' });
    const insId = await createLocalEnrollment(adm, { clienteId: id, membresiaId: plan.id, pagos: [{ metodoPago: 'EF', monto: total }] });
    await generateInvoice(adm, { inscripcionId: insId, clienteId: id });
    await prisma.inscripcion.update({ where: { id: insId }, data: { fechaInicio: asDate(inicio), fechaFin: asDate(fin), estado: 'A' } });
    creados.push(etiqueta); log(`[ok] ${etiqueta}`);
  } catch (e) { fallas.push(`${etiqueta}: ${e.mensaje || e.message}`); log(`[falla] ${etiqueta}: ${e.mensaje || e.message}`); }
}

log(`\nCreados: ${creados.length}. Ya existían: ${omitidos.length}. Fallas: ${fallas.length}.`);
for (const o of omitidos) log(`  ya existía: ${o}`);
for (const f of fallas) log(`  falla: ${f}`);
await prisma.$disconnect();
