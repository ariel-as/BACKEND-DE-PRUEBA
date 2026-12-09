import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, api } from './helpers.js';

// Unidades por empaque en el catálogo del proveedor: la cantidad y el costo siguen siendo por unidad.
test('Unidades por empaque en el catálogo del proveedor', async (t) => {
  const tk = await tokens(), adm = api(tk.ADM);
  const prov = '1790000000001', id = `UE${Date.now()}`.slice(0, 13);
  assert.equal((await adm.post('/productos', { id, nombre: `Producto empaque ${id}`, categoriaId: 'ACC', precio: 10, stock: 0, stockMin: 0, pagaIva: 'S', esContable: 'S', controlaCaducidad: 'N', publicarWeb: 'N', estado: 'A' })).status, 201);
  const url = `/admin/proveedores/${prov}/productos/${id}`;
  const orden = (cantidad) => adm.post('/admin/compras', { proveedorId: prov, items: [{ productoId: id, cantidad }] });
  const enCatalogo = async () => (await adm.get(`/admin/proveedores/${prov}/productos`)).body.find((x) => x.productoId === id);

  await t.test('con factor 1 todo sigue igual', async () => {
    const r = await adm.put(url, { costoUnit: 0.1234 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const x = await enCatalogo();
    assert.equal(x.unidadesEmpaque, 1); assert.equal(x.nombreEmpaque, null); assert.equal(x.permiteSueltas, 'N');
    assert.equal((await orden(7)).status, 201);
  });
  await t.test('factor y costo de 4 decimales → 400, también con el factor ya guardado', async () => {
    const r = await adm.put(url, { costoUnit: 0.1234, unidadesEmpaque: 24 });
    assert.equal(r.status, 400); assert.equal(r.body.mensaje, 'El costo por unidad debe tener máximo 2 decimales; ajusta el costo del empaque.');
    assert.equal((await adm.put(url, { costoUnit: 0.5, unidadesEmpaque: 24, nombreEmpaque: 'cajas' })).status, 200);
    assert.equal((await adm.put(url, { costoUnit: 0.1234 })).status, 400);
    for (const mal of [{ unidadesEmpaque: 0 }, { unidadesEmpaque: 1001 }, { permiteSueltas: 'X' }, { nombreEmpaque: 'x'.repeat(21) }]) assert.equal((await adm.put(url, { costoUnit: 0.5, ...mal })).status, 400, JSON.stringify(mal));
    const item = await enCatalogo();
    assert.equal(item.unidadesEmpaque, 24); assert.equal(item.nombreEmpaque, 'cajas'); assert.equal(item.permiteSueltas, 'N'); assert.equal(item.costoUnit, 0.5);
  });
  await t.test('factor 24 sin sueltas: 48 se crea y 52 da 400', async () => {
    const ok = await orden(48);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const l = ok.body.items[0];
    assert.equal(l.cantidad, 48); assert.equal(l.unidadesEmpaque, 24); assert.equal(l.nombreEmpaque, 'cajas'); assert.equal(l.permiteSueltas, 'N'); assert.equal(ok.body.monto, 24);
    const mal = await orden(52);
    assert.equal(mal.status, 400);
    assert.match(JSON.stringify(mal.body), /items\[0\]\.cantidad/);
    assert.match(JSON.stringify(mal.body), /Este proveedor solo vende cajas completos: múltiplos de 24 unidades\./);
  });
  await t.test('factor 24 con sueltas: 52 se crea y al recibirlas entran 52 unidades al stock', async () => {
    assert.equal((await adm.put(url, { costoUnit: 0.5, permiteSueltas: 'S' })).status, 200);
    const o = await orden(52);
    assert.equal(o.status, 201, JSON.stringify(o.body));
    const antes = (await enCatalogo()).stock;
    assert.equal((await adm.patch(`/admin/compras/${o.body.id}/autorizar`)).status, 200);
    const r = await adm.post(`/admin/compras/${o.body.id}/recepciones`, { items: [{ productoId: id, cantidad: 52 }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await enCatalogo()).stock, antes + 52);
    assert.equal(r.body.items[0].lotes[0].cantidad, 52); assert.equal(r.body.items[0].lotes[0].costoUnit, 0.5);
  });
});
