import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api } from './helpers.js';

// CORRECCIONES_BACKEND A3: producto nuevo desde el catálogo del proveedor.
test('A3: producto nuevo desde el catálogo del proveedor', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM), con = api(tk.CON);
  const prov = '1790000000001', id = `PN${Date.now()}`.slice(0, 13);
  const body = { id, nombre: 'Producto nuevo del proveedor', categoriaId: 'ACC', pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', stockMin: 2, costoUnit: 5.4, codigoProveedor: 'PRV-77', cantidadMinima: 6 };

  await t.test('permisos y validación', async () => {
    assert.equal((await con.post(`/admin/proveedores/${prov}/productos/nuevo`, body)).status, 403);
    assert.equal((await adm.post(`/admin/proveedores/${prov}/productos/nuevo`, { ...body, precio: 10 })).status, 400);
  });
  await t.test('se crea con stock 0, sin publicar, precio igual al costo y revisarPrecio: true', async () => {
    const r = await adm.post(`/admin/proveedores/${prov}/productos/nuevo`, body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.stock, 0); assert.equal(r.body.publicarWeb, 'N'); assert.equal(r.body.estado, 'A'); assert.equal(r.body.precio, 5.4); assert.equal(r.body.revisarPrecio, true);
    const c = (await adm.get(`/admin/proveedores/${prov}/productos`)).body.find((x) => x.productoId === id);
    assert.equal(c.costoUnit, 5.4); assert.equal(c.codigoProveedor, 'PRV-77'); assert.equal(c.cantidadMinima, 6); assert.equal(c.estado, 'A');
    assert.equal((await adm.get(`/admin/productos/${id}`)).body.revisarPrecio, true);
    const l = await adm.get('/admin/productos?limit=100');
    assert.ok(l.body.data.every((p) => typeof p.revisarPrecio === 'boolean'));
  });
  await t.test('al subir el precio pasa a false', async () => {
    assert.equal((await adm.put(`/productos/${id}`, { precio: 9 })).status, 200);
    assert.equal((await adm.get(`/admin/productos/${id}`)).body.revisarPrecio, false);
  });
});
