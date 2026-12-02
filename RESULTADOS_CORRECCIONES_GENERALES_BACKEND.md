# Resultados: correcciones generales del backend (parte A)

Aplicado sobre `main` según `CORRECCIONES_BACKEND.md`, un commit por punto:

| Punto | Commit | Estado |
|---|---|---|
| A1 Devoluciones con nota de crédito | `A1: devoluciones con nota de crédito` | Hecho |
| A2 Catálogo del proveedor y orden de compra | `A2: catálogo del proveedor y orden de compra desde el catálogo` | Hecho |
| A3 Producto nuevo desde el catálogo del proveedor | `A3: producto nuevo desde el catálogo del proveedor y revisarPrecio` | Hecho |
| Cierre (pruebas.http, Thunder Client, README, pruebas, CI) | `Cierre parte A: documentación y resultados` | Hecho |

Todas las rutas van bajo `/api/v1`. Los importes son números con 2 decimales; los costos unitarios, con hasta 4. Los errores conservan la forma `{ status, mensaje, correlationId, detalles? }`.

## Migraciones

- `20261202000100_notas_credito`: tablas `nota_credito` y `nota_credito_detalle`, columna `pago.ncr_codigo` (FK a la nota que pagó), tipos de kárdex `DCL` (Devolución de cliente, entrada) y `DPR` (Devolución a proveedor, salida), método de pago `NC` (Nota de crédito). El seed también los carga.
- `20261202000200_catalogo_proveedor`: en `producto_proveedor` agrega `ppr_costo_unit` (inicializado con el `costoPromedio` del producto), `ppr_codigo_proveedor`, `ppr_cantidad_minima` y `ppr_estado`.

Render las aplica solo al arrancar (`prisma migrate deploy`).

## Forma de una nota de crédito

`NotaCredito` (listados):

```json
{
  "id": 1, "tipo": "C", "tipoNombre": "Cliente", "numComprobante": "001-001-000000001",
  "fecha": "2026-12-02T20:00:00.000Z", "ventaId": 15, "facturaId": null,
  "clienteId": "1712345675", "cliente": "Ana Pérez",
  "ordenCompraId": null, "proveedorId": null, "proveedor": null,
  "motivo": "Talla equivocada", "subtotal": 20, "valorIva": 3, "total": 23, "saldo": 23,
  "estado": "E", "estadoNombre": "Emitida", "empleadoId": "1711111110",
  "motivoAnula": null, "fechaAnula": null
}
```

- `tipo`: `C` cliente | `P` proveedor (`tipoNombre`: `Cliente` | `Proveedor`).
- `estado`: `E` Emitida (con saldo) | `U` Usada | `X` Anulada.
- `numComprobante`: en `C`, numeración propia `EEE-PPP-#########` (establecimiento y punto de emisión del gimnasio); en `P`, el número que da el proveedor o `null`.

`NotaCreditoDetalle` = `NotaCredito` + `detalle`:

```json
"detalle": [
  { "id": 1, "productoId": "PF0001", "producto": "Guantes", "loteProductoId": 31, "cantidad": 1,
    "precioUnit": 10, "costoUnit": null, "porcentajeIva": 15, "subtotal": 10, "destino": "R" }
]
```

- Cliente: `precioUnit` es el precio neto cobrado (descuento prorrateado), `costoUnit` es `null`; `destino` `R` (reingresa, `loteProductoId` del lote DCL creado) o `D` (dañado, `loteProductoId: null`).
- Proveedor: `costoUnit` es el costo del lote, `precioUnit` `null`, `porcentajeIva` 0, `destino` `D`, `loteProductoId` el lote del que salió.

## Rutas nuevas (A1)

### `POST /admin/ventas/:id/devoluciones`
Permiso `ventas:devolver` (ADM, REC) y cuenta con empleado. Cuerpo `{ motivo, items: [{ productoId, cantidad, destino: 'R'|'D' }] }`.
**201** → `NotaCreditoDetalle` (tipo `C`, `saldo = total`). Cabecera `Location: /api/v1/admin/notas-credito/:id`.
Errores: 404 venta; 409 venta anulada, producto que no está en la venta, o cantidad mayor que lo vendido menos lo ya devuelto (`detalles: [{ productoId, vendido, devuelto, disponible }]`); 400 validación.

### `POST /admin/compras/:id/devoluciones`
Permiso `compras:gestionar` y empleado. Cuerpo `{ motivo, numComprobanteProveedor?, items: [{ productoId, loteId, cantidad }] }`.
**201** → `NotaCreditoDetalle` (tipo `P`, `saldo = total`, `proveedorId`, `ordenCompraId`).
Errores: 404 orden; 409 orden que no está en `M` o `R`, lote que no es de ese producto en la orden, cantidad mayor que lo recibido menos lo devuelto (`detalles: [{ productoId, recibido, devuelto, disponible }]`) o que lo disponible en el lote.

### `GET /admin/notas-credito`
Permiso `facturas:leer`. Filtros `tipo`, `estado`, `clienteId`, `proveedorId`, `page`, `limit` (otros → 400).
**200** → `{ data: NotaCredito[], pagination: { page, limit, total, totalPages } }`.

### `GET /admin/notas-credito/:id`
Permiso `facturas:leer`. **200** → `NotaCreditoDetalle`; 404 si no existe.

### `GET /admin/clientes/:cedula/notas-credito?conSaldo=S`
Permiso `facturas:leer`. **200** → `NotaCredito[]` (arreglo, sin paginar) de tipo `C` del cliente; con `conSaldo=S` solo las `E` con `saldo > 0`.

### `PATCH /admin/notas-credito/:id/anular`
Permiso `facturas:sri` y empleado. Cuerpo `{ motivo }` (5 a 200).
**200** → `NotaCreditoDetalle` con `estado: 'X'`, `saldo: 0`, `motivoAnula`, `fechaAnula`.
Revierte el stock: cliente con `destino='R'` sale del lote DCL (`AJN`); proveedor reingresa al mismo lote (`AJP`). 409 si ya se usó (total o parcialmente) o ya está anulada.

## Rutas modificadas (A1): pago con nota de crédito

En `POST /admin/ventas`, `POST /admin/inscripciones`, `POST /admin/inscripciones/:id/cobrar`, `POST /admin/inscripciones/:id/renovar` y el cobro de pedidos web que usan `pagos`, cada pago puede ser:

```json
{ "metodoPagoId": "NC", "notaCreditoId": 1, "monto": 11.5 }
```

(también vale `"metodoPago": "NC"`). Se combina con EF/TR (hasta 3 pagos si uno es NC). La nota debe ser del mismo cliente (o de CONSUMIDOR FINAL), estar `E` y tener saldo; baja el saldo, pasa a `U` al llegar a 0 y **no crea movimiento de caja**. Si todos los pagos son NC no hace falta caja abierta. Errores: 404 nota inexistente, 409 de otro cliente / no emitida / saldo insuficiente. Al anular la venta o inscripción, el monto vuelve al saldo de la nota (sin DEV de caja).
La respuesta de la venta no cambia: en `pagos[]` el pago aparece con `metodoPago: "NC"`.

## Rutas nuevas (A2): catálogo del proveedor

Forma `CatalogoItem`:

```json
{ "proveedorId": "1790000000001", "productoId": "PF0001", "codigo": "PF0001", "nombre": "Guantes",
  "costoUnit": 3.25, "codigoProveedor": "ABC-1", "cantidadMinima": 2, "estado": "A", "stock": 30 }
```

- `GET /admin/proveedores/:id/productos` (`compras:leer` o `compras:gestionar`) → **200** `CatalogoItem[]` (activos e inactivos); 404 proveedor.
- `PUT /admin/proveedores/:id/productos/:productoId` (`compras:gestionar`), cuerpo exacto `{ costoUnit, codigoProveedor?, cantidadMinima?, estado? }` → **200** `CatalogoItem` (crea o actualiza); 404 proveedor o producto; 400 campos extra.
- `DELETE /admin/proveedores/:id/productos/:productoId` (`compras:gestionar`) → **200** `CatalogoItem` con `estado: 'I'` (no borra); 404 si no está en el catálogo.
- `GET/PUT /admin/productos/:id/proveedores` siguen igual.

## Ruta modificada (A2): `POST /admin/compras`

Cuerpo `{ proveedorId, fechaEntrega?, items: [{ productoId, cantidad }] }`. Enviar `costoUnit` → 400. El costo de cada línea es el `costoUnit` del catálogo activo del proveedor.
409 `"El producto <nombre> no está en el catálogo del proveedor"`; 400 bajo la cantidad mínima con `detalles: [{ campo: "items[0].cantidad", mensaje }]`. La respuesta 201 es la misma de antes (detalle de la orden).

## Ruta nueva (A3)

### `POST /admin/proveedores/:id/productos/nuevo`
Permisos `inventario:gestionar` y `compras:gestionar`. Cuerpo: los campos de crear producto **sin** `precio`/`stock` (`id?`, `nombre`, `categoriaId`, `unidadMedidaId?`, `contenido?`, `talla?`, `descripcion?`, `stockMin?`, `pagaIva?`, `esContable?`, `controlaCaducidad?`, `diasAlertaCad?`, `imagenUrl?`) más `costoUnit`, `codigoProveedor?`, `cantidadMinima?`.
**201** → producto con la misma forma de `GET /admin/productos/:id` (`stock: 0`, `publicarWeb: 'N'`, `estado: 'A'`, `precio` = costo pactado, `revisarPrecio: true`); queda en el catálogo del proveedor. 400 con `precio`, 404 proveedor, 409 código repetido.

## Respuestas modificadas (A3)

`GET /admin/productos` (cada elemento de `data`) y `GET /admin/productos/:id` agregan `revisarPrecio: boolean`: `true` si `precio` (sin IVA) ≤ costo, donde el costo es `costoPromedio` si hay stock, o el mayor costo pactado activo si aún no hay stock (sin catálogo, `costoPromedio`). Las demás rutas de productos no cambian.

## Pruebas

- Nuevas: `tests/notas-credito.test.js` (A1), `tests/catalogo-proveedor.test.js` (A2), `tests/producto-desde-catalogo.test.js` (A3).
- `tests/prioridad3.test.js`: la orden de compra ahora carga antes el catálogo y no envía `costoUnit`, porque A2 cambia ese contrato a propósito (enviarlo da 400).
- `npm test` completo en una base vacía con `npm run db:deploy` y el seed (como el CI): **164 pruebas, 164 pasan, 0 fallan**.

## Observaciones (no tocadas)

- `checkExact()` no rechaza campos extra dentro de objetos de arreglos (`items.*.x`); por eso A2 agrega una regla explícita para `items.*.costoUnit`. El resto de rutas sigue igual.
- El README dice "48 tablas"; con A1 son 50.
- `PUT /admin/productos/:id/proveedores` borra filas del catálogo que no vengan en la lista (en vez de inactivarlas) y crea las nuevas con costo 0; convendría unificarlo con el catálogo.
- La respuesta de `PUT /productos/:id` y `POST /productos` no incluye `revisarPrecio` (solo las dos rutas pedidas).
- Las notas de proveedor (`P`) quedan con saldo a favor del gimnasio, pero aún no hay un flujo para aplicarlo en una orden de compra.
