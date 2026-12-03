// Valores fijos y formatos de los campos del panel de Tablas (RONDA2_BACKEND R2-B2 y R2-B3).
// Se indexan por el nombre de la columna en la base (dbName); la meta y la validación salen de aquí.
const o = (pares) => Object.entries(pares).map(([valor, texto]) => ({ valor, texto }));
const AI = o({ A: 'Activo', I: 'Inactivo' });
const SN = o({ S: 'Sí', N: 'No' });
const AS = o({ A: 'Activo', S: 'Suspendido' });
const CANAL = o({ W: 'Web', L: 'Local' });

export const opcionesCampo = {
  cli_estado: AI, emp_estado: AI, mem_estado: AI, pal_estado: AI, ppr_estado: AI, url_estado: AI, usr_estado: AI,
  cli_es_estudiante: SN, hat_abierto: SN, icl_es_titular: SN, mem_es_estudiantil: SN, mem_incluye_rutina: SN, mem_paga_iva: SN, mem_publicar_web: SN,
  prd_controla_caducidad: SN, prd_es_contable: SN, prd_paga_iva: SN, prd_publicar_web: SN, prm_requiere_autoriz: SN,
  cla_estado: AS, clh_estado: AS, srv_estado: AS,
  ins_canal: CANAL, ven_canal: CANAL,
  fac_estado: o({ P: 'Pendiente', E: 'Emitida', A: 'Anulada' }),
  ins_estado: o({ P: 'Pendiente de pago', A: 'Activa', V: 'Vencida', S: 'Suspendida', X: 'Anulada' }),
  lot_estado: o({ D: 'Disponible', A: 'Agotado', C: 'Caducado', B: 'Bloqueado' }),
  mct_estado: o({ P: 'Pendiente', R: 'Registrado' }),
  mem_tipo: o({ T: 'Titular', I: 'Individual' }),
  mem_unidad_duracion: o({ D: 'Días', M: 'Meses' }),
  ncd_destino: o({ R: 'Reingresa', D: 'Dañado' }),
  ncr_estado: o({ E: 'Emitida', U: 'Usada', X: 'Anulada' }),
  ncr_tipo: o({ C: 'Cliente', P: 'Proveedor' }),
  not_canal: o({ W: 'Web', C: 'Correo', S: 'SMS' }),
  not_estado: o({ P: 'Pendiente', E: 'Enviada', F: 'Fallida', L: 'Leída' }),
  not_tipo: o({ V: 'Membresía por vencer', P: 'Promoción', L: 'Pedido listo', K: 'Lote por caducar', S: 'Stock mínimo' }),
  orc_estado: o({ P: 'Pendiente', A: 'Autorizada', M: 'Recibida parcialmente', R: 'Recibida completa', X: 'Anulada' }),
  pag_estado: o({ V: 'Vigente', A: 'Anulado' }),
  ped_estado: o({ P: 'Pendiente de pago', R: 'Pago reportado', C: 'Pagado', E: 'Retirado', X: 'Cancelado' }),
  prd_estado: o({ A: 'Activo', P: 'Pendiente', I: 'Inactivo' }),
  prd_metodo_salida: o({ E: 'FEFO', F: 'FIFO' }),
  prd_metodo_valora: o({ P: 'Promedio ponderado' }),
  rol_tipo: o({ A: 'Administrativo', U: 'Usuario' }),
  srv_tipo: o({ I: 'Incluido', A: 'Adicional' }),
  sus_estado: o({ A: 'Activa', X: 'Anulada' }),
  tmv_aplica_a: o({ K: 'Kárdex', C: 'Caja' }),
  tmv_tipo: o({ I: 'Ingreso', E: 'Egreso' }),
  ven_estado: o({ C: 'Cobrada', X: 'Anulada' }),
};

const CEDULA = { regex: '^\\d{10}$', mensaje: 'La cédula tiene 10 dígitos' };
export const patronCampo = {
  cli_cedula: CEDULA, emp_cedula: CEDULA,
  prv_ci_ruc: { regex: '^\\d{10}(\\d{3})?$', mensaje: 'La cédula tiene 10 dígitos y el RUC 13' },
};
