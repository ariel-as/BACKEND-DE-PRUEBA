import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api } from './helpers.js';

// CORRECCIONES_BACKEND A2: catálogo del proveedor y orden de compra.
test('A2: catálogo del proveedor y orden de compra', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM), con = api(tk.CON), rec = api(tk.REC);
  const prov = '1790000000001', id = `CP${Date.now()}`.slice(0, 13), otro = `CQ${Date.now()}`.slice(0, 13);
  for (const p of [id, otro]) assert.equal((await adm.post('/productos', { id: p, nombre: `Producto catálogo ${p}`, categoriaId: 'ACC', precio: 10, stock: 0, stockMin: 0, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', publicarWeb: 'N', estado: 'A' })).status, 201);

  await t.test('CRUD del catálogo', async () => {
    assert.equal((await con.put(`/admin/proveedores/${prov}/productos/${id}`, { costoUnit: 3.25 })).status, 403);
    assert.equal((await adm.put(`/admin/proveedores/${prov}/productos/${id}`, { costoUnit: 3.25, extra: 1 })).status, 400);
    const r = await adm.put(`/admin/proveedores/${prov}/productos/${id}`, { costoUnit: 3.25, codigoProveedor: 'ABC-1', cantidadMinima: 2 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, { proveedorId: prov, productoId: id, codigo: id, nombre: `Producto catálogo ${id}`, costoUnit: 3.25, codigoProveedor: 'ABC-1', cantidadMinima: 2, estado: 'A', stock: 0 });
    const l = await con.get(`/admin/proveedores/${prov}/productos`);
    assert.equal(l.status, 200); assert.ok(l.body.some((x) => x.productoId === id && x.costoUnit === 3.25));
    assert.equal((await rec.get(`/admin/proveedores/${prov}/productos`)).status, 403);
    assert.equal((await adm.put(`/admin/proveedores/${prov}/productos/${otro}`, { costoUnit: 1 })).status, 200);
    const d = await adm.delete(`/admin/proveedores/${prov}/productos/${otro}`);
    assert.equal(d.status, 200); assert.equal(d.body.estado, 'I');
    assert.equal((await adm.get(`/admin/productos/${id}/proveedores`)).status, 200);
  });
  await t.test('orden solo con cantidades: el costo sale del catálogo', async () => {
    const o = await adm.post('/admin/compras', { proveedorId: prov, items: [{ productoId: id, cantidad: 4 }] });
    assert.equal(o.status, 201, JSON.stringify(o.body));
    assert.equal(o.body.items[0].costoUnit, 3.25); assert.equal(o.body.monto, 13);
  });
  await t.test('enviar costoUnit → 400; bajo la cantidad mínima → 400', async () => {
    assert.equal((await adm.post('/admin/compras', { proveedorId: prov, items: [{ productoId: id, cantidad: 4, costoUnit: 1 }] })).status, 400);
    const r = await adm.post('/admin/compras', { proveedorId: prov, items: [{ productoId: id, cantidad: 1 }] });
    assert.equal(r.status, 400); assert.match(JSON.stringify(r.body), /items\[0\]\.cantidad/);
  });
  await t.test('producto fuera del catálogo activo → 409', async () => {
    const r = await adm.post('/admin/compras', { proveedorId: prov, items: [{ productoId: otro, cantidad: 1 }] });
    assert.equal(r.status, 409); assert.match(r.body.mensaje, /no está en el catálogo del proveedor/);
  });
});
