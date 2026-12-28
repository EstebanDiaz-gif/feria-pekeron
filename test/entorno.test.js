import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esOrigenReal, usarDatosReales } from '../js/lib/entorno.js';
import { onRequestGet } from '../functions/api/gestion.js';

const reales = ['https://feria.pekeronapp.com', 'https://feria-pekeron.pages.dev'];
const pruebas = [
  'https://ronda-development.feria-pekeron.pages.dev', 'https://abc123.feria-pekeron.pages.dev',
  'https://prueba.feria.pekeronapp.com', 'https://feria.pekeronapp.com.evil.test',
  'https://feria-pekeron.pages.dev.evil.test', 'https://feria.pekeronapp.com:8443',
  'http://feria.pekeronapp.com', 'http://localhost:8080', 'http://127.0.0.1:8080',
  'https://feria.pekeronapp.com@evil.test', 'file:///index.html', 'null', '',
];

test('solo los dos orígenes reales HTTPS habilitan Firebase', () => {
  for (const url of reales) {
    assert.equal(esOrigenReal(url), true, url);
    assert.equal(usarDatosReales(url), true, url);
    assert.equal(usarDatosReales(url, 'local'), false, url);
  }
});

test('una vista previa nunca puede forzar Firebase con localStorage', () => {
  for (const url of pruebas) {
    assert.equal(esOrigenReal(url), false, url);
    assert.equal(usarDatosReales(url, 'firebase'), false, url);
    assert.equal(usarDatosReales(url), false, url);
  }
});

test('la API de Gestión bloquea previews antes de cualquier fetch o caché', async () => {
  const origFetch = globalThis.fetch;
  const origCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  let accesos = 0;
  try {
    globalThis.fetch = () => { accesos++; throw new Error('No se debe consultar Gestión'); };
    Object.defineProperty(globalThis, 'caches', { configurable: true, get() {
      accesos++; throw new Error('No se debe consultar la caché');
    } });
    for (const url of pruebas.filter((u) => /^https?:/.test(u) && !u.includes('@'))) {
      const r = await onRequestGet({ request: new Request(url + '/api/gestion'), waitUntil() { accesos++; } });
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await r.json(), { tiendas: [], publicaciones: [], errores: [], modo: 'local' });
    }
    assert.equal(accesos, 0);
  } finally {
    globalThis.fetch = origFetch;
    if (origCaches) Object.defineProperty(globalThis, 'caches', origCaches);
    else delete globalThis.caches;
  }
});

test('la app en preview permite recorrer catálogo y tiendas sin tráfico a Gestión', async () => {
  const originales = { fetch: globalThis.fetch, location: globalThis.location, localStorage: globalThis.localStorage };
  const mem = new Map([['feria.modo', 'firebase']]);
  let accesos = 0;
  try {
    globalThis.location = new URL('https://ronda-development.feria-pekeron.pages.dev');
    globalThis.localStorage = { getItem: k => mem.get(k) || null, setItem: (k,v) => mem.set(k,v), removeItem: k => mem.delete(k) };
    globalThis.fetch = () => { accesos++; throw new Error('No debe haber tráfico real'); };
    const { iniciarDatos } = await import('../js/datos/index.js');
    const d = await iniciarDatos();
    assert.equal(d.modo, 'local');
    await d.listar();
    await d.listarTiendas();
    await d.tienda('inexistente');
    assert.equal(await d.publicacion('g-inexistente'), null);
    assert.equal(accesos, 0);
  } finally {
    for (const [k,v] of Object.entries(originales)) {
      if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
    }
  }
});

test('fase 4.4: modo de datos por dominio (real, pruebas o local)', async () => {
  const { modoDatos } = await import('../js/lib/entorno.js');
  assert.equal(modoDatos('https://feria-pekeron.pages.dev'), 'real');
  assert.equal(modoDatos('https://ronda-development.feria-pekeron.pages.dev'), 'pruebas');
  assert.equal(modoDatos('https://pekeron-mkt-pruebas.pages.dev'), 'pruebas');
  assert.equal(modoDatos('https://abc123.pekeron-mkt-pruebas.pages.dev'), 'pruebas');
  assert.equal(modoDatos('http://ronda-development.feria-pekeron.pages.dev'), 'local');          // sin https
  assert.equal(modoDatos('https://ronda-development.feria-pekeron.pages.dev:8443'), 'local');
  assert.equal(modoDatos('https://evil.com/?x=feria-pekeron.pages.dev'), 'local');
  assert.equal(modoDatos('https://a.b.feria-pekeron.pages.dev'), 'local');
  assert.equal(modoDatos('http://localhost:8080'), 'local');
  assert.equal(modoDatos('https://ronda-development.feria-pekeron.pages.dev', 'local'), 'local');
});
