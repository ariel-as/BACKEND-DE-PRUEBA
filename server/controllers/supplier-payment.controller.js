import { pagination, pageResult } from '../utils/pagination.js';
import { num } from '../utils/money.js';
import * as service from '../services/supplier-payment.service.js';

const ESTADOS_PAGO = { N: 'Por pagar', P: 'Pagada en parte', C: 'Pagada' };
export const summaryDto = (s) => ({ valorRecibido: num(s.valorRecibido), notasCredito: num(s.notasCredito), totalPagado: num(s.totalPagado), saldo: num(s.saldo), estadoPago: s.estadoPago, estadoPagoNombre: ESTADOS_PAGO[s.estadoPago] ?? null, vencida: s.vencida, fechaVencPago: s.fechaVencPago });
// Campos de pago que se agregan a las respuestas de las órdenes de compra.
export const paymentFields = (s) => ({ estadoPago: s?.estadoPago ?? null, totalPagado: num(s?.totalPagado ?? 0), saldo: num(s?.saldo ?? 0), vencida: s?.vencida ?? false, fechaVencPago: s?.fechaVencPago ?? null });
const paymentDto = (p) => ({ id: p.id, ordenCompraId: p.ordenCompraId, fecha: p.fecha, monto: num(p.monto), metodoPago: p.metodoPagoId, referencia: p.referencia, observacion: p.observacion, movimientoCajaId: p.movimientoCajaId, empleadoId: p.empleadoId, empleado: p.empleado ? `${p.empleado.nombre} ${p.empleado.apellido}` : null });

async function paymentsBody(id) {
  const { pagos, resumen } = await service.paymentsOf(id);
  return { ordenCompraId: id, pagos: pagos.map(paymentDto), resumen: summaryDto(resumen) };
}
export async function list(req, res) { res.json(await paymentsBody(Number(req.params.id))); }
export async function create(req, res) {
  const id = Number(req.params.id);
  const pago = await service.registerPayment(id, req.body, req.user);
  res.status(201).json({ pago: paymentDto(pago), ...(await paymentsBody(id)) });
}
export async function payables(req, res) {
  const { page, limit, skip } = pagination(req.query);
  const rows = await service.payables({ proveedorId: req.query.proveedorId, vencidas: req.query.vencidas });
  const data = rows.slice(skip, skip + limit).map(({ o, s }) => ({ id: o.id, proveedorId: o.proveedorId, proveedor: o.proveedorIdRef1?.nombre, fecha: o.fecha, monto: num(o.monto), estado: o.estado, ...summaryDto(s) }));
  res.json(pageResult(data, page, limit, rows.length));
}
