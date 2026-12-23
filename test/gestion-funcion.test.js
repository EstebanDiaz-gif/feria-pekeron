import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campos } from './ayuda/firestore.js';

const S = (v) => ({ stringValue: v }), I = (v) => ({ integerValue: String(v) }), B = (v) => ({ booleanValue: v });
const IMG = 'data:image/jpeg;base64,AAAA';
const docs = {
  'slugs/pekeron': { sid: S('kvku2jzkrf') },
  'stores/kvku2jzkrf/public/info': { enabled: B(true), name: S('Pekeron'), wa: S('5493815123456'), tag: S('Ropa y zapatillas'), slug: S('pekeron') },
};
const cat = {
  'stores/kvku2jzkrf/public/cat': campos({ v: 1, n: 1, ni: 1, hd: ['h1'], hi: ['i1'], count: 2, at: 1, q: false }),
  'stores/kvku2jzkrf/public/cat_d0': campos({ v: 1, p: [
    { k: 'zu1', i: 'a1', n: 'Zapatilla Urbana', s: 'ZU1', cat: 'Zapatillas', pn: 45000, z: ['40', '38'], f: 1 },
    { k: 'solo local', n: 'Solo en mi catálogo', pn: 100, nf: 1 },
    { k: 'demo', n: 'Producto de ejemplo', pn: 100, dm: 1 },
  ] }),
  'stores/kvku2jzkrf/public/cat_i0': campos({ v: 1, f: [{ k: 'zu1', f: IMG }] }),
};
Object.assign(docs, cat);
const pedidas = [];
globalThis.fetch = async (url) => {
  const ruta = decodeURIComponent(url.split('/documents/')[1].split('?')[0]);
  pedidas.push(ruta);
  if (docs[ruta]) return new Response(JSON.stringify({ fields: docs[ruta] }));
  return new Response('{}', { status: 404 });
};

test('la función arma tienda y publicaciones desde el catálogo público de Gestión', async () => {
  const { onRequestGet } = await import('../functions/api/gestion.js');
  const r = await onRequestGet({ request: new Request('https://feria.pekeronapp.com/api/gestion'), waitUntil() {} });
  const d = await r.json();
  assert.deepEqual(d.errores, []);
  assert.equal(d.tiendas.length, 1);
  assert.equal(d.tiendas[0].nombre, 'Pekeron');
  assert.equal(d.tiendas[0].linkCatalogo, 'https://pekeronapp.com/pekeron');
  assert.equal(d.publicaciones.length, 1);
  const p = d.publicaciones[0];
  assert.equal(p.titulo, 'Zapatilla Urbana');
  assert.equal(p.precio, 45000);
  assert.equal(p.stock, null);   // sin cantidades exactas
  assert.ok(!pedidas.some((r) => r.includes('/stock')), 'nunca lee el stock');
  assert.ok(!d.publicaciones.some((x) => x.titulo === 'Solo en mi catálogo' || x.titulo === 'Producto de ejemplo'));
  assert.deepEqual(p.variantes.talles, ['38', '40']);
  assert.equal(p.subcategoria, 'Zapatillas');
  assert.deepEqual(p.fotos, [IMG]);
  assert.equal(p.tienda, 'pekeron');
  assert.match(r.headers.get('cache-control'), /s-maxage=900/);
});
