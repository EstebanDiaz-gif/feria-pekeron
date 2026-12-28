// Fase 4.4: límites de consumo de las funciones de Cloudflare (con el Firestore simulado del banco de medición).
import test from 'node:test';
import assert from 'node:assert/strict';
import { crear } from '../herramientas/consumo/falso-firestore.mjs';
import { sembrar, tienda } from '../herramientas/consumo/datos-gestion.mjs';
import { entorno } from '../servidor/entorno.js';
import { crearLimite } from '../servidor/limite.js';

let n = 0;
const nuevo = () => import('../functions/api/gestion.js?c' + (++n));
const URL_G = 'https://feria-pekeron.pages.dev/api/gestion';
async function preparar(tiendas, op) {
  const f = crear(); sembrar(f, tiendas, op); globalThis.fetch = f.fetch; globalThis.caches = f.caches;
  const M = await nuevo(), pend = [];
  const pedir = async (url = URL_G, env = {}) => { const r = await M.onRequestGet({ request: new Request(url), env, waitUntil: (p) => pend.push(p) }); await Promise.all(pend.splice(0)); return r; };
  return { f, M, pedir };
}

test('entorno: producción solo en los dominios reales; pruebas solo con proyectos de prueba; si no, nada', () => {
  assert.equal(entorno('https://feria-pekeron.pages.dev/api/x').tipo, 'produccion');
  assert.equal(entorno('https://ronda-development.feria-pekeron.pages.dev/api/x'), null);
  assert.equal(entorno('http://localhost:8788/api/x', { ENTORNO: 'pruebas' }), null);   // faltan proyectos
  const ok = { ENTORNO: 'pruebas', PROYECTO_FERIA: 'pekeron-mkt-pruebas', PROYECTO_GESTION: 'pekeron-gestion-pruebas', CLAVE_FERIA: 'A'.repeat(39), CLAVE_GESTION: 'B'.repeat(39) };
  assert.equal(entorno('https://ronda-development.feria-pekeron.pages.dev/api/x', ok).tipo, 'pruebas');
  assert.equal(entorno('https://x.pages.dev/', { ...ok, PROYECTO_GESTION: 'controlcompraventa' }), null);   // nunca un proyecto real
  assert.equal(entorno('https://x.pages.dev/', { ...ok, PROYECTO_FERIA: 'feria-pekeron' }), null);
  assert.equal(entorno('https://x.pages.dev/', { ...ok, CLAVE_GESTION: 'AIzaSyDvPJSTst4xGQtzIegLkpftpi7sN6r78b4' }), null);
  // En producción se ignoran las variables (no se puede apuntar la producción a otro proyecto por error)
  assert.equal(entorno('https://feria-pekeron.pages.dev/', ok).gestion.proyecto, 'controlcompraventa');
});

test('/api/gestion fuera de un entorno válido no lee nada', async () => {
  const { f, pedir } = await preparar(5);
  const d = await (await pedir('https://otra.pages.dev/api/gestion')).json();
  assert.equal(d.modo, 'local'); assert.equal(f.st.sub, 0);
});

test('/api/gestion con 300 tiendas: nunca pasa el límite de 50 subsolicitudes y termina de armarse por partes', async () => {
  const { f, pedir } = await preparar(300, { productos: 20 });
  const t0 = Date.now; let reloj = 0; Date.now = () => t0() + reloj;
  try {
    let d, i = 0, max = 0;
    do { f.reiniciar(); d = await (await pedir()).json(); max = Math.max(max, f.st.sub); reloj += 61000; i++; } while (d.parcial && i < 200);
    assert.ok(max <= 40, 'subsolicitudes máx ' + max);
    assert.equal(d.tiendas.length, 300); assert.equal(d.publicaciones.length, 300 * 20);
    assert.ok(!JSON.stringify(d).includes('base64'), 'sin fotos en el JSON');
    // Refresco 16 min después sin cambios: la consulta incremental (feria con ca nuevo) y el respaldo de la tienda Pekeron.
    reloj += 16 * 60000; f.reiniciar(); await pedir();
    assert.ok(f.st.sub <= 2 && (f.st.lect.controlcompraventa || 0) <= 2, `sub ${f.st.sub}, lect ${JSON.stringify(f.st.lect)}`);
    // Una tienda cambia: se lee solo esa (cabecera, info y su bloque).
    reloj += 16 * 60000; tienda(f, 's7', 't7', { productos: 20, cambio: 1 }); f.reiniciar(); await pedir();
    assert.ok((f.st.lect.controlcompraventa || 0) <= 6, JSON.stringify(f.st.lect));
  } finally { Date.now = t0; }
});

test('/api/gestion: 20 pedidos simultáneos en frío hacen UN solo refresco', async () => {
  const { f, M } = await preparar(30, { productos: 20 });
  const pend = [];
  await Promise.all(Array.from({ length: 20 }, () => M.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil: (p) => pend.push(p) })));
  await Promise.all(pend);
  assert.ok(f.st.sub <= 8, 'subsolicitudes ' + f.st.sub);
});

test('/api/gestion: si Gestión falla, responde con lo que tiene y reintenta en 1 minuto (no en cada visita)', async () => {
  const { f, pedir } = await preparar(10, { productos: 10 });
  f.fallarSi((u) => u.includes(':batchGet'));
  const r = await pedir(); const d = await r.json();
  assert.ok(d.errores.length > 0);
  assert.match(r.headers.get('cache-control'), /s-maxage=60/);
});

test('tiendas con Gestión viejo (sin ca): siguen funcionando con el método anterior', async () => {
  const { f, pedir } = await preparar(5, { productos: 10, sinCa: true });
  const d = await (await pedir()).json();
  assert.equal(d.tiendas.length, 5);
  const t0 = Date.now; Date.now = () => t0() + 16 * 60000;
  try { f.reiniciar(); await pedir(); assert.ok(f.st.lect.controlcompraventa >= 5, 'relee sus cabeceras'); } finally { Date.now = t0; }
});

test('/api/gfoto: una lectura por bloque sirve todas sus fotos; dirección inválida no lee nada', async () => {
  const f = crear(); sembrar(f, 1, { productos: 20 }); globalThis.fetch = f.fetch; globalThis.caches = f.caches;
  const G = await import('../functions/api/gestion.js?gf'), F = await import('../functions/api/gfoto.js');
  const pend = [];
  const d = await (await G.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil: (p) => pend.push(p) })).json(); await Promise.all(pend.splice(0));
  const urls = d.publicaciones.map((p) => p.fotos[0]).filter(Boolean);
  assert.ok(urls.length >= 10);
  f.reiniciar();
  for (const u of urls) { const r = await F.onRequestGet({ request: new Request('https://feria-pekeron.pages.dev' + u), env: {}, waitUntil: (p) => pend.push(p) }); await Promise.all(pend.splice(0));
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /^image\//); assert.match(r.headers.get('cache-control'), /immutable/); }
  assert.ok(f.st.sub <= 2, 'lecturas de Firestore para ' + urls.length + ' fotos: ' + f.st.sub);
  f.reiniciar();
  const malo = await F.onRequestGet({ request: new Request('https://feria-pekeron.pages.dev/api/gfoto?s=../../x&b=0&h=x&k=y'), env: {}, waitUntil() {} });
  assert.equal(malo.status, 404); assert.equal(f.st.sub, 0);
  const fuera = await F.onRequestGet({ request: new Request('https://otro.dev/api/gfoto?s=s0&b=0&h=x&k=y'), env: {}, waitUntil() {} });
  assert.equal(fuera.status, 404); assert.equal(f.st.sub, 0);
});

test('límite en memoria: corta después de max pedidos y se reinicia con la ventana', () => {
  const l = crearLimite({ max: 3, minutos: 1 });
  assert.deepEqual([1, 2, 3, 4].map(() => l.tomar('ip', 1000)), [true, true, true, false]);
  assert.equal(l.tomar('ip', 1000 + 61000), true);
  assert.equal(l.tomar('otra', 1000), true);
});
