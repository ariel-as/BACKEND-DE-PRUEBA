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
