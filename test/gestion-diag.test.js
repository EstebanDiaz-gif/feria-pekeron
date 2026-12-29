// Fase 4.5: diagnóstico público de una tienda de Gestión en el marketplace (functions/api/gestion-diag.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { campos, fetchFirestore } from './ayuda/firestore.js';
import { onRequestGet, _reiniciar } from '../functions/api/gestion-diag.js';

const G = 'projects/controlcompraventa/databases/(default)/documents/';
async function pedir(docs, tienda = 'pekeron', url = 'https://feria.pekeronapp.com', ip = '1.1.1.1') {
  const pedidas = [], f = globalThis.fetch;
  globalThis.fetch = fetchFirestore(Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, campos(v)])), [], pedidas);
  try {
    const r = await onRequestGet({ request: new Request(url + '/api/gestion-diag?tienda=' + tienda, { headers: { 'cf-connecting-ip': ip } }), env: {} });
    return { status: r.status, d: await r.json(), pedidas };
  } finally { globalThis.fetch = f; }
}

test('tienda sin feria ni resumen: dice exactamente qué falta y no lee nada privado', async () => {
  _reiniciar();
  const { status, d, pedidas } = await pedir({ 'slugs/pekeron': { sid: 'kv1' }, 'stores/kv1/public/info': { enabled: true, alm: false, name: 'Pekeron' } });
  assert.equal(status, 200);
  assert.equal(d.existe, true); assert.equal(d.listo, false);
  assert.equal(d.feria.inscripta, false); assert.equal(d.resumen.publicado, false); assert.equal(d.catalogo.activo, true);
  assert.equal(d.pasos.length, 2);
  assert.ok(pedidas.every((p) => p === 'slugs/pekeron' || p === 'feria/kv1' || p.startsWith('stores/kv1/public/')), 'solo documentos públicos');
  assert.ok(!JSON.stringify(d).includes('kv1'), 'no expone el id interno de la tienda');
});

test('tienda lista: inscripta, catálogo activo y resumen con productos', async () => {
  _reiniciar();
  const { d } = await pedir({ 'slugs/pekeron': { sid: 'kv1' }, 'feria/kv1': { slug: 'pekeron', loc: 'Yerba Buena', cat: 'ropa', ca: 5, fu: 'u1' },
    'stores/kv1/public/info': { enabled: true }, 'stores/kv1/public/cat': { v: 1, n: 1, ni: 0, count: 49, at: 10, on: true } });
  assert.equal(d.listo, true); assert.equal(d.resumen.productos, 49); assert.equal(d.feria.conectada, true);
});

test('link inexistente, link inválido, dominio ajeno y freno por IP', async () => {
  _reiniciar();
  assert.equal((await pedir({}, 'nada')).d.existe, false);
  assert.equal((await pedir({}, 'X Y')).status, 400);
  assert.equal((await pedir({}, 'pekeron', 'https://otro.example.com')).status, 404);
  _reiniciar();
  let ultimo;
  for (let i = 0; i < 31; i++) ultimo = await pedir({ 'slugs/pekeron': { sid: 'kv1' } }, 'pekeron', 'https://feria.pekeronapp.com', '9.9.9.9');
  assert.equal(ultimo.status, 429);
});
