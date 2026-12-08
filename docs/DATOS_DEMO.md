# Datos demo: Planeta Fitness

Script: `server/scripts/datos-demo.js`.

- Simulación: `npm run datos:demo`.
- Aplicar: `npm run datos:demo -- --aplicar`.
- La base sale de `DATABASE_URL`, que se pasa solo como variable de entorno del comando.
- La clave de los usuarios demo sale de `DEMO_CLAVE`. Si no existe, el script usa una clave por defecto, que no se escribe aquí.

Los datos se crean con los services de la app, así que kárdex, lotes, costo promedio, caja y facturas quedan igual que en la página. El script es idempotente: usa cédulas, correos y códigos fijos, verifica cada sección antes de crearla, y el catálogo es un upsert. No borra ni edita datos existentes.

## Estado por base

| Base | Simulación | Aplicado |
|---|---|---|
| Local | OK | **Completo** (94 registros/pasos en la primera corrida; las corridas siguientes no duplican) |
| Render | OK | **Parcial**: lo marcado "Render: sí" en la tabla de abajo. El proceso de la segunda corrida se detuvo por poca memoria del equipo (no por la base) y no se relanzó |

Para completar Render, hay que volver a correr `npm run datos:demo -- --aplicar` con la `DATABASE_URL` externa. Las ventas, pedidos y estados de lote que faltan se crean sin duplicar lo que ya está. La primera corrida en Render perdió la conexión al puerto 5432 en un ajuste; la segunda completó los ajustes que faltaban.

## Qué se creó

| # | Actividad | Detalle | Render |
|---|---|---|---|
| 1 | Usuarios del personal (rol: login) | REC: `gabriela.andrade@planetafitness.ec`; CON: `patricia.chiriboga@planetafitness.ec`; ENT: `diego.villacis@planetafitness.ec`. ADM ya existía | sí |
| 1 | Clientes con cuenta web (rol CLI) | María José Guamán Toapanta (`mariajose.guaman@gmail.com`), Carlos Benítez Yépez (`carlos.benitez@hotmail.com`), Daniela Pazmiño Rivera (`daniela.pazmino@gmail.com`), Sebastián Herrera Lasso (`sebastian.herrera@outlook.com`), Valeria Espinosa Cueva (`valeria.espinosa@gmail.com`), Andrés Montalvo Proaño (`andres.montalvo@yahoo.com`). Cédulas válidas 172093841x a 172093846x | sí |
| 2 | Entrenadores | Diego Villacís Mora (Musculación), Andrea Paredes Jácome (Funcional y HIIT), Javier Cevallos Ortiz (Crossfit). También están los empleados Gabriela Andrade (REC) y Patricia Chiriboga (CON) | sí |
| 3 | Categorías | Ya había 3 o más (Proteínas, Suplementos, Accesorios, Bebidas, Snacks); no se creó ninguna | — |
| 4 | Proveedores | Importadora Andina de Suplementos S.A. (RUC 1793184527001), Comercial Deportiva Pichincha Cía. Ltda. (1791842365001) y Nutrición Total del Ecuador S.A. (0992741853001), que reemplaza en la práctica a PR001 | sí |
| 5 | Catálogo de proveedor | 4 productos por proveedor, con costo pactado, código del proveedor y cantidad mínima | sí |
| 6 | Productos (PF0101–PF0111) | FEFO: Proteína Whey Gold Standard 2 lb, Creatina monohidratada 300 g, Barra proteica Quest 60 g, Electrolitos en polvo 20 sobres, Pre-entreno C4 Original. FIFO: Guantes de entrenamiento, Banda elástica, Toalla de microfibra, Cuerda para saltar. Solo mostrador (sin publicar en la web): Agua Vivant 500 ml, Gatorade Naranja 500 ml. Stock bajo: Cuerda para saltar (stock 2, mínimo 6) | sí |
| 7 | Órdenes de compra | 3 pendientes, 3 autorizadas, 3 recibidas, 1 recibida parcialmente y 3 anuladas. Las recibidas crean lotes | sí |
| 8 | Lotes | Disponibles (varios). Agotado: el lote inicial de la toalla. Bloqueado: guantes. Caducado con unidades (para "Dar de baja"): pre-entreno. Caducado y dado de baja: creatina. Que caducan en 15 días: proteína (+9), electrolitos (+5) y barra (+13). En local hay 5 lotes que caducan en 15 días | disponibles, agotado y por caducar: sí. Bloqueado y caducados: pendiente |
| 9 | Ajustes de inventario | Entradas: guantes +2 ("Conteo físico: sobrante en bodega"), banda +3, cuerda +1. Salidas: banda −1 ("Banda rota durante la exhibición"), agua −2 ("Botellas dañadas en el transporte"), guantes −1 ("Par de guantes con costura defectuosa") | sí |
| 10 | Planes | Ya había 3 o más con el pase diario (local 8, Render 6); no se creó ninguno | — |
| 11 | Inscripciones | 3 pagadas y vigentes (EF/TR, con factura), 3 vencidas (con fechas hace 40–50 días), 3 web pendientes de pago y 3 pases diarios. En Render hay 2 pases diarios: uno falló (ver abajo) | sí (2 pases) |
| 12 | Rutinas | Las 3 plantillas ("3 días de cuerpo completo", "4 días: torso y pierna", "5 días por grupo muscular"), asignadas por el entrenador Diego Villacís a los 3 clientes con plan vigente | sí |
| 13 | Ventas de mostrador | 3 en efectivo, 3 por transferencia y 3 anuladas con motivo, todas con factura. Además, 1 venta pagada con nota de crédito | 1 de 10 |
| 14 | Pedidos web | 3 pendientes, 3 cobrados y entregados (estado E) y 3 cancelados por el cliente (X) | pendiente |
| 15 | Facturas | Una por cada venta e inscripción (estado E). Las 3 de ventas anuladas quedan en "por anular en el SRI" (`GET /admin/facturas/por-anular`) | 6 (inscripciones) |
| 16 | Notas de crédito | 3, sobre 3 facturas distintas (2 con reingreso y 1 dañada). La primera se usó como pago NC en una venta | pendiente |
| 17 | Fechas | Ventas, facturas, pedidos, órdenes de compra e inscripciones repartidas en los últimos 30 días (las vencidas, entre 40 y 50 días) | sí, en lo aplicado |

Hay un turno de caja abierto del día de la corrida, para los cobros, con saldo inicial 50.

## Qué no se pudo crear y por qué

- **Pase diario de Sebastián Herrera en Render**: el service lo rechazó (409) sin mensaje. Ese cliente tiene una inscripción web pendiente de pago. Quedaron 2 pases diarios (otro cliente y CONSUMIDOR FINAL).
- **Motivo al anular una orden de compra**: el service `annul(id)` no recibe motivo, así que las 3 órdenes anuladas no lo tienen.
- **Lote "caducado con unidades"**: el sistema no deja recibir mercadería con la fecha vencida. El script crea el lote vigente, retrasa sus fechas y lo pasa a `C`, igual que la tarea diaria. El lote "dado de baja" pasa además por `writeOffLot`.
- **Fechas pasadas**: los services fechan todo hoy. El script mueve la fecha de sus propias ventas, facturas, pedidos, órdenes e inscripciones. La caja y el kárdex quedan con la fecha de la corrida.
- **Render incompleto**: faltan 9 ventas, 9 pedidos, 3 notas de crédito y los lotes bloqueado/caducados, por la detención descrita arriba.

## PR001

En Render existe el proveedor "PR001" (ANGELO DÍAZ), con una identificación inválida. **No se tocó.** Se puede inactivar o reemplazar a mano; en su lugar está "Nutrición Total del Ecuador S.A." con RUC válido. En local no existe.

## Pruebas

En local, después de aplicar, `npm test` da 165 de 167. Falla `fase3-inventario.test.js` ("productos y lotes exponen FEFO/FIFO…") con su prueba padre: busca su producto en `GET /admin/productos?limit=100` y, con los 11 productos nuevos en una base que ya tenía más de 400, queda fuera de esa primera página. No es un error de la app. En el CI (base vacía) no pasa.
