import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campos } from './ayuda/firestore.js';

// Fase 4.1: el marketplace lee solo el resumen público y reutiliza los bloques que no cambiaron.
const IMG = 'data:image/webp;base64,BBBB';
const docs = {
  'stores/s1/public/info': campos({ enabled: true, name: 'Tienda Uno', slug: 'uno', wa: '5493810000001' }),
  'stores/s2/public/info': campos({ enabled: true, name: 'Sin resumen', slug: 'dos', wa: '5493810000002' }),
};
const feria = [
  { name: '.../feria/s1', fields: campos({ slug: 'uno', prov: 'Tucumán', loc: 'Yerba Buena', cat: 'ropa' }) },
  { name: '.../feria/s2', fields: campos({ slug: 'dos', prov: 'Tucumán', loc: 'Tafí Viejo', cat: 'ropa' }) },
];
function publicar(precio, h) {
  docs['stores/s1/public/cat'] = campos({ v: 1, n: 2, ni: 1, hd: [h, 'fijo'], hi: ['f1'], count: 2, at: 1, q: false, on: true, ih: 'info1' });
  docs['stores/s1/public/cat_d0'] = campos({ v: 1, p: [{ k: 'remera', n: 'Remera', pn: precio, u: 1, f: 1 }] });
  docs['stores/s1/public/cat_d1'] = campos({ v: 1, p: [{ k: 'buzo', n: 'Buzo', pn: 30000, z: ['M', 'L'] }] });
  docs['stores/s1/public/cat_i0'] = campos({ v: 1, f: [{ k: 'remera', f: IMG }] });
}
const pedidas = [];
globalThis.fetch = async (url) => {
  const ruta = decodeURIComponent(url.split('/documents/')[1].split('?')[0]);
  pedidas.push(ruta);
  if (ruta === 'feria') return new Response(JSON.stringify({ documents: feria }));
  if (docs[ruta]) return new Response(JSON.stringify({ fields: docs[ruta] }));
  return new Response('{}', { status: 404 });
};

test('lee el resumen, no el stock; la tienda sin resumen queda pendiente', async () => {
  publicar(9000, 'a');
  const { armar } = await import('../functions/api/gestion.js?resumen');
  const d = await armar({});
  assert.deepEqual(d.errores, []);
  assert.deepEqual(d.pendientes, ['dos']);
  assert.deepEqual(d.tiendas.map((t) => t.slug), ['uno']);
  const r = d.publicaciones.find((p) => p.titulo === 'Remera');
  assert.equal(r.precio, 9000); assert.equal(r.stock, null); assert.equal(r.ultimas, true); assert.deepEqual(r.fotos, [IMG]);
  assert.deepEqual(d.publicaciones.find((p) => p.titulo === 'Buzo').variantes.talles, ['L', 'M']);
  assert.ok(!pedidas.some((x) => x.includes('/stock')));
});

test('en el siguiente refresco solo se baja el bloque que cambió', async () => {
  const { armar } = await import('../functions/api/gestion.js?resumen');
  pedidas.length = 0;
  const d1 = await armar({});
  // feria + (pekeron de respaldo: slug) + 2 tiendas × (info + cabecera); ningún bloque (ya estaban por hash)
  assert.ok(!pedidas.some((x) => /cat_[di]\d/.test(x)), pedidas.join(', '));
  assert.ok(!pedidas.includes('stores/s1/public/info'), 'public/info no se relee si su huella no cambió');
  assert.equal(d1.lecturas, pedidas.length);
  publicar(9500, 'b');
  pedidas.length = 0;
  const d2 = await armar({});
  assert.deepEqual(pedidas.filter((x) => /cat_[di]\d/.test(x)), ['stores/s1/public/cat_d0']);
  assert.equal(d2.publicaciones.find((p) => p.titulo === 'Remera').precio, 9500);
});

test('catálogo apagado (on: false): la tienda deja de aparecer sin leer nada más', async () => {
  const { armar } = await import('../functions/api/gestion.js?resumen');
  docs['stores/s1/public/cat'] = campos({ v: 1, n: 1, ni: 0, hd: ['x'], hi: [], count: 0, at: 2, q: false, on: false, ih: 'info2' });
  pedidas.length = 0;
  const d = await armar({});
  assert.ok(!d.tiendas.some((t) => t.slug === 'uno'));
  assert.ok(!pedidas.some((x) => x.startsWith('stores/s1/') && !x.endsWith('/cat')));
});

test('con GESTION_KV, una ubicación usa el refresco que hizo otra (sin leer Firestore)', async () => {
  const { onRequestGet } = await import('../functions/api/gestion.js?kv');
  const kv = new Map();
  const env = { GESTION_KV: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); } } };
  const esperas = [];
  const req = () => new Request('https://feria.pekeronapp.com/api/gestion');
  publicar(9000, 'c');
  await onRequestGet({ request: req(), env, waitUntil: (p) => esperas.push(p) });
  await Promise.all(esperas);
  assert.ok(kv.has('gestion-v4'));
  // otra ubicación = otro módulo sin memoria
  const otra = await import('../functions/api/gestion.js?kv2');
  pedidas.length = 0;
  const d = await (await otra.onRequestGet({ request: req(), env, waitUntil() {} })).json();
  assert.equal(pedidas.length, 0);
  assert.ok(d.tiendas.some((t) => t.slug === 'uno'));
});
