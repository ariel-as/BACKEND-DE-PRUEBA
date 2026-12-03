import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api } from './helpers.js';
import { prisma } from '../config/prisma.js';

// RONDA2_BACKEND
test('R2-B1: stockMin opcional al crear producto desde el proveedor', async () => {
  const adm = api((await tokens()).ADM), id = `SM${Date.now()}`.slice(0, 13);
  const r = await adm.post('/admin/proveedores/1790000000001/productos/nuevo', { id, nombre: 'Sin stock mínimo', categoriaId: 'ACC', pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', costoUnit: 2 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.stockMin, 0);
});

test('R2-B2 y R2-B3: valores fijos y formatos en el panel de Tablas', async () => {
  const adm = api((await tokens()).ADM);
  const meta = (await adm.get('/admin/tablas/cliente/meta')).body;
  assert.deepEqual(meta.columnas.find((c) => c.nombre === 'estado').opciones, [{ valor: 'A', texto: 'Activo' }, { valor: 'I', texto: 'Inactivo' }]);
  assert.equal(meta.columnas.find((c) => c.nombre === 'id').patron.regex, String.raw`^\d{10}$`);
  const prv = (await adm.get('/admin/tablas/proveedor/meta')).body.columnas.find((c) => c.nombre === 'id');
  assert.equal(prv.patron.mensaje, 'La cédula tiene 10 dígitos y el RUC 13');
  const x = await adm.post('/admin/tablas/cliente', { id: '1712345675', nombre: 'X', apellido: 'Y', estado: 'X' });
  assert.equal(x.status, 400, JSON.stringify(x.body)); assert.equal(x.body.detalles[0].campo, 'estado', JSON.stringify(x.body));
  const p = await adm.post('/admin/tablas/proveedor', { id: 'PR001', nombre: 'Proveedor malo', telefono: '0999999999' });
  assert.equal(p.status, 400); assert.equal(p.body.mensaje, 'La cédula tiene 10 dígitos y el RUC 13'); assert.equal(p.body.detalles[0].campo, 'id');
  assert.equal((await adm.put('/admin/tablas/proveedor/1790000000001', { id: 'PR001' })).status, 400);
  const c = await adm.get('/admin/proveedores/PR001/productos');
  assert.equal(c.status, 400); assert.match(JSON.stringify(c.body), /La cédula tiene 10 dígitos y el RUC 13/);
});

test('R2-B4: stockVendible excluye lotes caducados sin dar de baja', async () => {
  const tk = await tokens(), adm = api(tk.ADM), rec = api(tk.REC), id = `SV${Date.now()}`.slice(0, 13);
  const futuro = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const c = await adm.post('/productos', { id, nombre: 'Producto caducado', categoriaId: 'ACC', precio: 10, stock: 10, stockMin: 0, costoUnit: 4, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'S', fechaCaducidad: futuro, publicarWeb: 'S', estado: 'A' });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  await prisma.loteProducto.updateMany({ where: { productoId: id }, data: { fechaIngreso: new Date(Date.now() - 10 * 86400000), fechaCaducidad: new Date(Date.now() - 3 * 86400000) } });
  const a = (await adm.get(`/admin/productos/${id}`)).body;
  assert.equal(a.stock, 10); assert.equal(a.stockVendible, 0); assert.equal(a.disponible, false);
  const t = (await api().get(`/productos/${id}`)).body;
  assert.equal(t.stock, 10); assert.equal(t.stockVendible, 0); assert.equal(t.disponible, false);
  const q = await rec.post('/admin/ventas/cotizacion', { items: [{ productoId: id, cantidad: 1 }] });
  assert.equal(q.status, 409); assert.equal(q.body.disponible, 0);
});
