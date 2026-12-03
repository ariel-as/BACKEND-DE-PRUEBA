import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api } from './helpers.js';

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
