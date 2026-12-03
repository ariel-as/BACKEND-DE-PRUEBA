# Resultados: ronda 2 del backend

Aplicado sobre `main` según `RONDA2_BACKEND.md`:

| Punto | Commit | Estado |
|---|---|---|
| R2-B1 Stock mínimo opcional | `R2-B1: stock mínimo opcional al crear producto desde el proveedor` | Hecho |
| R2-B2 Cédula o RUC del proveedor | `R2-B2 y R2-B3: cédula o RUC del proveedor y valores fijos en el panel de Tablas` | Hecho |
| R2-B3 Valores fijos en el panel de Tablas | (mismo commit que R2-B2, porque R2-B2 usa la misma configuración y validación) | Hecho |
| R2-B4 Stock vendible | `R2-B4: stock vendible` | Hecho |
| Cierre | `Cierre ronda 2: pruebas.http, README y resultados` | Hecho |

Todas las rutas van bajo `/api/v1`. Los errores conservan la forma `{ status, mensaje, correlationId, detalles? }`. No hay migraciones nuevas.

## R2-B1. `POST /admin/proveedores/:id/productos/nuevo`

`stockMin` es opcional. Si no llega, el producto se crea con `stockMin: 0`. El resto de la respuesta 201 no cambia.

## R2-B2. Id del proveedor

- Rutas `/admin/proveedores/:id/productos`, `PUT`/`DELETE /admin/proveedores/:id/productos/:productoId` y `POST /admin/proveedores/:id/productos/nuevo`: el `:id` debe cumplir `^\d{10}(\d{3})?$`. Si no, responde:

```json
{ "status": "error", "mensaje": "Revisa los datos enviados.", "correlationId": "...",
  "detalles": [{ "campo": "id", "mensaje": "La cédula tiene 10 dígitos y el RUC 13" }] }
```

- `POST /admin/tablas/proveedor` y `PUT /admin/tablas/proveedor/:id` con un `id` que no sea cédula o RUC responden:

```json
{ "status": "error", "mensaje": "La cédula tiene 10 dígitos y el RUC 13", "correlationId": "...",
  "detalles": [{ "campo": "id", "mensaje": "La cédula tiene 10 dígitos y el RUC 13" }] }
```

- No se borró ni se cambió ningún proveedor existente.

## R2-B3. Meta y validación del panel de Tablas

`GET /admin/tablas/:tabla/meta`: cada elemento de `columnas` conserva sus campos (`nombre`, `tipo`, `requerido`, `esId`, `autoincremental`, `longitudMaxima`, `referencia`) y, cuando corresponde, agrega:

```json
{ "nombre": "estado", "tipo": "String", "requerido": true, "esId": false, "autoincremental": false,
  "longitudMaxima": ["1"], "referencia": null,
  "opciones": [{ "valor": "A", "texto": "Activo" }, { "valor": "I", "texto": "Inactivo" }] }
```

```json
{ "nombre": "id", "tipo": "String", "requerido": true, "esId": true, "autoincremental": false,
  "longitudMaxima": ["10"], "referencia": null,
  "patron": { "regex": "^\\d{10}$", "mensaje": "La cédula tiene 10 dígitos" } }
```

- `opciones: [{ valor, texto }]` aparece en todos los campos con valores fijos de la base: estados `A`/`I` ("Activo"/"Inactivo"), campos `S`/`N` ("Sí"/"No") y los demás estados y tipos (lote, factura, inscripción, pedido, orden de compra, nota de crédito, etc.).
- `patron: { regex, mensaje }` se usa con `new RegExp(regex)`:
  - `cliente.id` y `empleado.id`: `^\d{10}$`, "La cédula tiene 10 dígitos".
  - `proveedor.id`: `^\d{10}(\d{3})?$`, "La cédula tiene 10 dígitos y el RUC 13".
- Un solo lugar: `server/config/campos-tabla.js`, indexado por el nombre de la columna en la base.

`POST /admin/tablas/:tabla` y `PUT /admin/tablas/:tabla/:id` validan con esas reglas los campos que llegan (los `null` se omiten):

- Valor fuera de las opciones → 400:

```json
{ "status": "error", "mensaje": "El valor de estado debe ser A (Activo), I (Inactivo).", "correlationId": "...",
  "detalles": [{ "campo": "estado", "mensaje": "El valor de estado debe ser A (Activo), I (Inactivo)." }] }
```

- Patrón incumplido → 400 con `mensaje` igual al del patrón y `detalles: [{ campo, mensaje }]`.
- En cliente y empleado se sigue aplicando después la validación de cédula ecuatoriana ("La cédula ecuatoriana no es válida.").

## R2-B4. Stock vendible

Las respuestas de productos agregan `stockVendible` (entero):

- Tienda: `GET /productos` (cada elemento de `data`) y `GET /productos/:id`.
- Panel: `GET /admin/productos` (cada elemento de `data`) y `GET /admin/productos/:id`.

```json
{ "id": "PF0001", "stock": 10, "stockVendible": 0, "disponible": false }
```

- `stockVendible` es la suma de `cantidadDisponible` de los lotes en estado `D` cuya `fechaCaducidad` es nula o desde hoy. En productos no contables (`esContable: 'N'`, sin lotes) es igual a `stock`.
- `disponible` = `estado === 'A' && stockVendible > 0`.
- `stock` no cambia: sigue incluyendo las unidades caducadas pendientes de baja (el kárdex sigue igual).
- `POST /pedidos`, `POST /admin/ventas/cotizacion` y la validación previa de stock comparan contra `stockVendible`. El 409 es el mismo de antes ("No hay stock suficiente para uno o más productos.") con `disponible` vendible:

```json
{ "status": "error", "mensaje": "No hay stock suficiente para uno o más productos.", "correlationId": "...",
  "detalles": [{ "productoId": "PF0001", "nombre": "...", "disponible": 0 }], "productoId": "PF0001", "nombre": "...", "disponible": 0 }
```

- En la venta (`POST /admin/ventas` y cobro de pedidos), el 409 "No hay lotes disponibles suficientes para esta salida." ahora trae en `disponible` las unidades vendibles, no `stock`.

### Estados de lote (`lot_estado`)

| Estado | Significado |
|---|---|
| `D` | Disponible: tiene unidades y se puede vender si no está vencido |
| `A` | Agotado: sin unidades |
| `B` | Bloqueado: no se vende |
| `C` | Caducado: con unidades = pendiente de baja; sin unidades = dado de baja |

Un lote `D` con `fechaCaducidad` pasada aún no está dado de baja: cuenta en `stock` pero no en `stockVendible`.

## Pruebas

- Nueva: `server/tests/ronda2.test.js` (R2-B1, R2-B2/R2-B3 y R2-B4).
- No se cambió ninguna prueba existente.
- `npm test` completo en una base vacía con `prisma migrate deploy` y el seed (como el CI): **167 pruebas, 167 pasan, 0 fallan**.
- CI de GitHub Actions en `main` (commit `b1af712`): **success**, verificado con la API pública de GitHub.

## Observaciones (no tocadas)

- R2-B2 y R2-B3 quedaron en un solo commit porque comparten la configuración y la validación.
- `POST /productos`, `PUT /productos/:id` y `POST /admin/proveedores/:id/productos/nuevo` no traen `stockVendible`, porque el servicio no carga los lotes. En productos contables, su `disponible` sigue usando `stock`. Solo se cambiaron las cuatro rutas de lectura pedidas.
- Algunos textos de `opciones` de estados que no tenían nombre en el código son propuestos y se ajustan en `config/campos-tabla.js`: `mct_estado`, `fac_estado`, `rol_tipo`, `srv_tipo`, `mem_tipo`, `not_canal`, `not_estado`, `tmv_*`, `prd_metodo_*`, `sus_estado`, `pag_estado`, `cla/clh/srv_estado`.
- La validación por opciones también aplica en `PUT` a tablas que antes aceptaban cualquier texto. Los registros existentes con valores fuera de la lista no se modificaron.
- Las cédulas guardadas en otras columnas (claves foráneas como `empleadoId`) no tienen `patron`; se validan por la referencia.
- El README de la raíz del servidor sigue diciendo "48 tablas" (son 50).
