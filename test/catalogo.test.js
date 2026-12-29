// Fase 4.5: copia compartida del catálogo (functions/api/catalogo.js) y miniaturas (functions/api/pfoto.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { campos } from './ayuda/firestore.js';
import * as Cat from '../functions/api/catalogo.js';
import * as Foto from '../functions/api/pfoto.js';

// Firestore simulado: publicaciones y bajas, con runQuery (igualdad, mayor que, orden y límite) y lectura por id.
function nube() {
  const N = { pubs: new Map(), bajas: new Map(), tiendas: new Map(), fundadores: new Map(), sub: 0, sinIndiceAct: false, pedidos: [] };
  N.fetch = async (url, o = {}) => {
    N.sub++;
    const u = String(url);
    if (u.includes(':runQuery')) {
      const q = JSON.parse(o.body).structuredQuery, col = q.from[0].collectionId;
      const filtros = q.where ? (q.where.compositeFilter ? q.where.compositeFilter.filters : [q.where]).map((x) => x.fieldFilter) : [];
      if (col === 'publicaciones' && N.sinIndiceAct && filtros.some((x) => x.field.fieldPath === 'actualizado')) return new Response('{"error":{"status":"FAILED_PRECONDITION"}}', { status: 400 });
      N.pedidos.push(col + (filtros.some((x) => x.op === 'GREATER_THAN') ? ':inc' : ':todo'));
      const M = { publicaciones: N.pubs, bajas: N.bajas, tiendas: N.tiendas, fundadores: N.fundadores }[col];
      let l = [...M].map(([id, d]) => ({ id, d }));
      for (const x of filtros) {
        const v = Object.values(x.value)[0], k = x.field.fieldPath;
        l = l.filter((e) => (x.op === 'EQUAL' ? e.d[k] === v : Number(e.d[k]) > Number(v)));
      }
      const ob = q.orderBy && q.orderBy[0];
      if (ob) l.sort((a, b) => (ob.direction === 'DESCENDING' ? b.d[ob.field.fieldPath] - a.d[ob.field.fieldPath] : a.d[ob.field.fieldPath] - b.d[ob.field.fieldPath]));
      l = l.slice(0, q.limit || 1e9);
      return new Response(JSON.stringify(l.map((e) => ({ document: { name: `projects/x/databases/(default)/documents/${col}/${e.id}`, fields: campos(e.d) } }))));
    }
    const m = /publicaciones\/([^?]+)\?/.exec(u);
    if (m) {
      const d = N.pubs.get(m[1]);
      if (!d) return new Response('{}', { status: 404 });
      if (d.disponibilidad === 'pausada') return new Response('{}', { status: 403 });
      return new Response(JSON.stringify({ fields: campos({ fotos: d.fotos || [] }) }));
    }
    return new Response('{}', { status: 404 });
  };
  return N;
}
const pub = (i, o = {}) => Object.assign({ uid: 'v' + i, titulo: 'Producto ' + i, precio: 100 + i, disponibilidad: 'disponible', estado: 'nuevo', categoria: 'ropa', provincia: 'Tucumán',
  localidad: 'San Miguel de Tucumán', destacada: false, creado: 1000 + i, actualizado: 1000 + i, nfotos: 1, fotos: ['data:image/jpeg;base64,/9j/AAAA'], palabras: ['producto'] }, o);

async function pedir(N, url = 'https://feria.pekeronapp.com/api/catalogo') {
  const f = globalThis.fetch; globalThis.fetch = N.fetch;
  const espera = [];
  try {
    const r = await Cat.onRequestGet({ request: new Request(url), env: {}, waitUntil: (p) => espera.push(p) });
    await Promise.all(espera);
    return { status: r.status, d: await r.json() };
  } finally { globalThis.fetch = f; }
}
function avanzar(ms) { const real = Date.now; const base = real(); Date.now = () => base + ms; return () => { Date.now = real; }; }

test('primera vez: una sola consulta con las disponibles, sin fotos (miniatura por enlace) y sin datos privados', async () => {
  Cat._reiniciar(); const N = nube();
  for (let i = 0; i < 30; i++) N.pubs.set('p' + i, pub(i));
  N.pubs.set('pz', pub(99, { disponibilidad: 'pausada' }));
  const { status, d } = await pedir(N);
  assert.equal(status, 200); assert.equal(d.total, 30); assert.equal(d.completo, true);
  assert.equal(d.subsolicitudes, 3); assert.equal(d.lecturas, 32);   // publicaciones + tiendas + fundadores (vacías: 1 lectura cada una)
  assert.ok(d.publicaciones.every((p) => p.fotos.length === 1 && p.fotos[0].startsWith('/api/pfoto?id=')));
  assert.ok(!JSON.stringify(d).includes('base64'), 'sin imágenes dentro del JSON');
  assert.equal(d.publicaciones[0].id, 'p29', 'más recientes primero');
});

test('dentro de 5 minutos responde de memoria (0 subsolicitudes); después, refresco incremental de 3 lecturas', async () => {
  Cat._reiniciar(); const N = nube(); N.fundadores.set('v1', { n: 1 });
  for (let i = 0; i < 30; i++) N.pubs.set('p' + i, pub(i));
  await pedir(N); N.sub = 0;
  await pedir(N); assert.equal(N.sub, 0);
  let fin = avanzar(6 * 60000);
  try { const r = await pedir(N); await pedir(N); assert.equal(N.sub, 3); assert.equal(r.d.total, 30); } finally { fin(); }
  // cambios: una editada, una nueva, una pausada (con baja) y otra borrada (con baja)
  N.pubs.set('p3', pub(3, { titulo: 'Editado', actualizado: 5000 }));
  N.pubs.set('nueva', pub(50, { creado: 6000, actualizado: 6000 }));
  N.pubs.set('p4', pub(4, { disponibilidad: 'pausada', actualizado: 7000 })); N.bajas.set('p4', { at: Date.now() + 13 * 60000, uid: 'v4' });
  N.pubs.delete('p5'); N.bajas.set('p5', { at: Date.now() + 13 * 60000, uid: 'v5' });
  N.tiendas.set('mi-tienda', { uid: 'v1', nombre: 'Mi Tienda', logo: 'data:image/jpeg;base64,AAAA', portada: 'data:image/jpeg;base64,BBBB', actualizado: 6500 });
  N.sub = 0; fin = avanzar(12 * 60000);
  try {
    await pedir(N); const { d } = await pedir(N);
    assert.ok(N.sub <= 3, 'refresco incremental: ' + N.sub);
    assert.equal(d.tiendas.length, 1); assert.equal(d.tiendas[0].logo, '/api/pfoto?t=mi-tienda&v=6500'); assert.ok(!('portada' in d.tiendas[0]));
    assert.deepEqual(d.fundadores, [['v1', 1]]);
    const ids = d.publicaciones.map((p) => p.id);
    assert.ok(ids.includes('nueva') && !ids.includes('p4') && !ids.includes('p5'));
    assert.equal(d.publicaciones.find((p) => p.id === 'p3').titulo, 'Editado');
    assert.equal(d.total, 29);
  } finally { fin(); }
  // los fundadores se vuelven a leer en la lectura completa (son pocos y no cambian)
});

test('sin índice de "actualizado": NO hace una lectura completa cada 5 minutos; la corrige en la lectura completa siguiente', async () => {
  Cat._reiniciar(); const N = nube(); N.sinIndiceAct = true;
  for (let i = 0; i < 10; i++) N.pubs.set('p' + i, pub(i));
  await pedir(N);
  N.pubs.set('p1', pub(1, { disponibilidad: 'vendida', actualizado: 9000 }));   // sin aviso de baja
  N.pedidos = [];
  let fin = avanzar(6 * 60000);
  try { await pedir(N); await pedir(N); assert.ok(!N.pedidos.includes('publicaciones:todo'), 'sin lectura completa a los 6 min'); } finally { fin(); }
  fin = avanzar(16 * 60000);
  try { await pedir(N); const { d } = await pedir(N); assert.ok(!d.publicaciones.some((p) => p.id === 'p1')); assert.equal(d.total, 9); } finally { fin(); }
});

test('?fresco=1 (quien acaba de publicar): refresca enseguida, pero como mucho una vez cada 30 s', async () => {
  Cat._reiniciar(); const N = nube();
  for (let i = 0; i < 5; i++) N.pubs.set('p' + i, pub(i));
  await pedir(N);
  N.pubs.set('nueva', pub(9, { creado: 9000, actualizado: 9000 }));
  let r = await pedir(N, 'https://feria.pekeronapp.com/api/catalogo?fresco=1');
  assert.ok(!r.d.publicaciones.some((p) => p.id === 'nueva'), 'antes de 30 s no fuerza');
  const fin = avanzar(31000);
  try { r = await pedir(N, 'https://feria.pekeronapp.com/api/catalogo?fresco=1'); assert.ok(r.d.publicaciones.some((p) => p.id === 'nueva')); } finally { fin(); }
});

test('la lectura completa periódica corrige bajas que no llegaron; su intervalo se adapta para no pasar ~6.000 lecturas por día', async () => {
  assert.equal(Cat.intervaloCompleto(10), 15 * 60000);
  assert.equal(Cat.intervaloCompleto(1000), 240 * 60000);
  assert.equal(Cat.intervaloCompleto(100000), 360 * 60000);
  Cat._reiniciar(); const N = nube();
  for (let i = 0; i < 10; i++) N.pubs.set('p' + i, pub(i));
  await pedir(N);
  N.pubs.set('p2', pub(2, { disponibilidad: 'vendida', actualizado: 9000 }));   // sin baja: el incremental no lo ve
  let fin = avanzar(6 * 60000);
  try { await pedir(N); const { d } = await pedir(N); assert.ok(d.publicaciones.some((p) => p.id === 'p2')); } finally { fin(); }
  fin = avanzar(20 * 60000);
  try { await pedir(N); const { d } = await pedir(N); assert.ok(!d.publicaciones.some((p) => p.id === 'p2'), 'corregido en la lectura completa'); } finally { fin(); }
});

test('fuera de un dominio válido no lee nada; se puede apagar con CATALOGO_COMPARTIDO=0', async () => {
  Cat._reiniciar(); const N = nube();
  assert.equal((await pedir(N, 'https://otro.example.com/api/catalogo')).status, 404);
  assert.equal(N.sub, 0);
  const f = globalThis.fetch; globalThis.fetch = N.fetch;
  try { assert.equal((await Cat.onRequestGet({ request: new Request('https://feria.pekeronapp.com/api/catalogo'), env: { CATALOGO_COMPARTIDO: '0' } })).status, 503); } finally { globalThis.fetch = f; }
});

test('pfoto: devuelve la imagen con caché de un año; pausada o inexistente da 404; id inválido 400', async () => {
  const N = nube();
  N.pubs.set('p1', pub(1)); N.pubs.set('pp', pub(2, { disponibilidad: 'pausada' }));
  const f = globalThis.fetch; globalThis.fetch = N.fetch;
  const pedirF = (q) => Foto.onRequestGet({ request: new Request('https://feria.pekeronapp.com/api/pfoto?' + q), env: {} });
  try {
    const r = await pedirF('id=p1&v=1001');
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.match(r.headers.get('cache-control'), /immutable/);
    assert.equal((await r.arrayBuffer()).byteLength, 6);
    assert.equal((await pedirF('id=pp&v=1')).status, 404);
    assert.equal((await pedirF('id=nada&v=1')).status, 404);
    assert.equal((await pedirF('id=../x&v=1')).status, 400);
  } finally { globalThis.fetch = f; }
});
