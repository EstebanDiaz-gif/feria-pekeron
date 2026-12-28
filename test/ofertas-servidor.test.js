// Servidor de ofertas con productos de Gestión (fase 4.3): servidor/ofertas.js con un Firestore y un Google simulados.
// Las reglas reales se prueban aparte en el emulador (pruebas-reglas/integracion-ofertas.test.mjs).
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../servidor/vinculo.js';
import * as O from '../servidor/ofertas.js';

const F = 'demo-feria', G = 'demo-gestion', OFERTANTE = 'OFERTAS-PENDIENTE';
let db, escrituras, AHORA, fallarGestion, lecturasG;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tk = (proy, uid) => { const t = Math.floor(AHORA / 1000);
  return b64({ alg: 'none' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + proy, aud: proy, sub: uid, iat: t - 5, exp: t + 3600, auth_time: t - 5 }) + '.'; };
const quien = (h) => { const a = (h && h.authorization) || ''; if (!a) return null; return JSON.parse(Buffer.from(a.split(' ')[1].split('.')[1], 'base64url')).sub; };
function aValor(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } };
  const f = {}; for (const k of Object.keys(v)) f[k] = aValor(v[k]); return { mapValue: { fields: f } };
}
const campos = (o) => aValor(o).mapValue.fields;
const r = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
const vigente = (s) => s && s.estado === 'abierta' && AHORA - s.creado.getTime() < 7 * 864e5;

// Permisos mínimos que imitan las reglas reales de lectura del marketplace.
function puedeLeer(p, ruta, uid) {
  if (p === G) return true;                                         // catálogo público de Gestión
  const [col, id, sub] = ruta.split('/');
  const d = db.get(p + '|' + ruta);
  if (col === 'usuarios') return uid === id;
  if (col === 'vinculos') return uid === OFERTANTE || (d && d.uid === uid);
  if (col === 'solicitudes' && !sub) return uid === id || (d && d.estado === 'abierta' && db.has(F + '|usuarios/' + uid));
  if (col === 'solicitudes' && sub === 'ofertas') return uid === id;          // el comprador ve sus ofertas
  return false;
}
async function fetchFalso(url, o = {}) {
  url = String(url);
  const body = o.body ? JSON.parse(o.body) : {};
  if (url.includes('accounts:lookup')) return r({ users: [{ localId: JSON.parse(Buffer.from(body.idToken.split('.')[1], 'base64url')).sub }] });
  if (url.includes('signInWithPassword')) return body.password === 'clave' ? r({ idToken: tk(F, OFERTANTE), expiresIn: '3600' }) : r({ error: {} }, 400);
  const m = url.match(/projects\/([^/]+)\/databases\/\(default\)\/documents\/?(.*)$/);
  const p = m[1], resto = decodeURIComponent(m[2].split('?')[0]), uid = quien(o.headers);
  if (p === G) { lecturasG.sub = (lecturasG.sub || 0) + 1; if (fallarGestion) return r({ error: { status: 'UNAVAILABLE' } }, 503); }
  if (resto === ':batchGet') {
    const out = [];
    for (const n of body.documents) {
      const ruta = n.split('/documents/')[1];
      if (p === G) lecturasG.n++;
      if (!puedeLeer(p, ruta, uid)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
      const x = db.get(p + '|' + ruta);
      out.push(x ? { found: { name: n, fields: campos(x) } } : { missing: n });
    }
    return r(out);
  }
  if (p === G) lecturasG.n++;
  if (resto === ':commit') {
    if (uid !== OFERTANTE) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
    for (const w of body.writes) {
      const ruta = w.update.name.split('/documents/')[1];
      const [, comprador] = ruta.split('/'), s = db.get(F + '|solicitudes/' + comprador), d = V.deCampos(w.update.fields);
      // lo esencial de la regla: solicitud vigente, misma versión, presupuesto
      if (!vigente(s) || s.version !== d.version || (s.presupuesto && d.precio > s.presupuesto)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
      escrituras.push({ ruta, d, transform: w.updateTransforms });
      db.set(F + '|' + ruta, { ...d, creado: new Date(AHORA) });
    }
    return r({});
  }
  if (resto.endsWith(':runQuery')) {
    const padre = resto.slice(0, -':runQuery'.length).replace(/^\//, ''), q = body.structuredQuery;
    if (padre !== 'solicitudes/' + uid) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
    const pref = F + '|' + padre + '/' + q.from[0].collectionId + '/';
    return r([...db.entries()].filter(([k, x]) => k.startsWith(pref) && x.version === Object.values(q.where.fieldFilter.value)[0])
      .map(([k, x]) => ({ document: { name: 'x/' + k.split('|')[1], fields: campos(x) } })));
  }
  if (!puedeLeer(p, resto, uid)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
  const x = db.get(p + '|' + resto);
  return x ? r({ name: resto, fields: campos(x), updateTime: '1' }) : r({ error: { status: 'NOT_FOUND' } }, 404);
}
const cfg = (extra = {}) => V.configDesdeEnv({ EMULADOR: '1', FS_BASE: 'http://127.0.0.1:1/v1', IDT_BASE: 'http://127.0.0.1:1/idt', PROYECTO_FERIA: F, PROYECTO_GESTION: G,
  OFERTAS_EMAIL: 'ofertas@pekeron', OFERTAS_PASS: 'clave' }, { fetch: fetchFalso, ahora: () => AHORA, ...extra });

// Catálogo resumido de Gestión repartido como lo hace catpub.js: bloque = hash(k) % n.
function catalogo(sid, productos, n = 4) {
  const bloques = Array.from({ length: n }, () => []);
  for (const x of productos) bloques[parseInt(O.hashK(x.k), 36) % n].push(x);
  db.set(`${G}|stores/${sid}/public/cat`, { v: 1, n, ni: 0, hd: bloques.map((_, i) => 'h' + i + JSON.stringify(bloques[i]).length), hi: [], count: productos.length });
  bloques.forEach((p, i) => db.set(`${G}|stores/${sid}/public/cat_d${i}`, { v: 1, p }));
}
function tienda(sid, slug, nombre, fu, fg, extra = {}) {
  db.set(`${G}|feria/${sid}`, { slug, prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'ropa', at: 1, fu, fg, fa: 1 });
  db.set(`${G}|stores/${sid}/public/info`, { enabled: true, name: nombre, slug, wa: '5493815550101', ...extra });
}
function vinculo(sid, uid, extra = {}) {
  db.set(`${F}|vinculos/g_${sid}`, { v: 1, origen: 'gestion', sid, slug: sid, uid, estado: 'verificado', gen: 1, fg: 'FG-' + sid, por: 'x', creado: 1, verificado: 1, vence: AHORA + 5 * 864e5, cambio: 1, motivo: '', ...extra });
}
const SOL = { titulo: 'zapatillas blancas', detalle: '', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa', talle: '40', presupuesto: 80000, paraHoy: false, canal: 'x', version: 'abcdefghijkl', estado: 'abierta' };
const enviar = (extra = {}) => O.enviar(cfg(), { token: tk(F, 'vend'), comprador: 'comp', version: 'abcdefghijkl', sid: 's1', k: 'adidas-negra', mensaje: 'Tengo el 40', ...extra });
const rechaza = (p, codigo, estado) => assert.rejects(p, (e) => { assert.equal(e.codigo, codigo, e.message); if (estado) assert.equal(e.estado, estado); return true; });

beforeEach(() => {
  AHORA = Date.UTC(2027, 0, 10, 15, 0); db = new Map(); escrituras = []; fallarGestion = false; lecturasG = { n: 0 };
  V._reiniciarCaches(); O._reiniciar(); O._reiniciarEstados();
  db.set(F + '|usuarios/vend', { nombre: 'Norte', tipo: 'comercio' });
  db.set(F + '|usuarios/comp', { nombre: 'Ana', tipo: 'particular' });
  db.set(F + '|solicitudes/comp', { ...SOL, creado: new Date(AHORA - 3600000) });
  tienda('s1', 'urbana', 'Urbana Calzados', 'vend', 'FG-s1');
  catalogo('s1', [
    { k: 'adidas-negra', n: 'Zapatillas Adidas negras', pn: 70000, pm: 60000, z: ['39', '40', '41'], cat: 'Zapatillas' },
    { k: 'nike-blanca', n: 'Zapatillas Nike blancas', pn: 85000, z: ['40'] },
    { k: 'oculta', n: 'No mostrar en Pekeron', pn: 50000, z: ['40'], nf: 1 },
    { k: 'ejemplo', n: 'Producto de ejemplo', pn: 50000, z: ['40'], dm: 1 },
    { k: 'sin-40', n: 'Zapatillas sin el 40', pn: 50000, z: ['38'] },
  ]);
  vinculo('s1', 'vend');
});

test('identificador: el id público coincide con el del catálogo del marketplace (enlaces y favoritos no cambian)', () => {
  assert.equal(O.idPublico('urbana', 'adidas-negra'), 'g-urbana-adidas-negra');
  assert.equal(O.idPublico('urbana', 'Remera M/L'), 'g-urbana-' + encodeURIComponent('Remera M/L'));
  assert.equal(O.idPublico('almacen', 'l:123'), 'g-almacen-123');
  assert.equal(O.idOferta('s1'), 'g_s1');
});

test('oferta válida: precio del catálogo calculado en el servidor, una sola lectura de bloque, escrita por la cuenta de ofertas', async () => {
  const res = await enviar({ precio: 1, producto: 'g-urbana-nike-blanca', vendedor: 'otro', tienda: 'Falsa' });  // campos inventados: se ignoran
  assert.equal(res.oferta.precio, 70000);
  assert.equal(escrituras.length, 1);
  const { ruta, d, transform } = escrituras[0];
  assert.equal(ruta, 'solicitudes/comp/ofertas/g_s1');
  assert.deepEqual({ precio: d.precio, producto: d.producto, vendedor: d.vendedor, tienda: d.tienda, sid: d.sid, k: d.k, talle: d.talle, recargo: d.recargo, origen: d.origen },
    { precio: 70000, producto: 'g-urbana-adidas-negra', vendedor: 'vend', tienda: 'Urbana Calzados', sid: 's1', k: 'adidas-negra', talle: '40', recargo: 0, origen: 'gestion' });
  assert.deepEqual(transform, [{ fieldPath: 'creado', setToServerValue: 'REQUEST_TIME' }]);
  for (const privado of ['pm', 'costo', 'q', 'stock', 'pa']) assert.ok(!(privado in d), privado);
  assert.equal(lecturasG.n, 4);   // feria + info + cabecera + 1 bloque
  assert.equal(lecturasG.sub, 2); // fase 4.4: en 2 subsolicitudes (las tres primeras juntas)
});

test('manipular el producto o la tienda: otra clave, otra tienda o una tienda no vinculada', async () => {
  await rechaza(enviar({ k: 'no-existe' }), 'producto', 409);
  tienda('s2', 'otra', 'Otra tienda', 'otro', 'FG-s2'); catalogo('s2', [{ k: 'adidas-negra', n: 'Zapatillas', pn: 1000, z: ['40'] }]);
  await rechaza(enviar({ sid: 's2' }), 'vinculo', 409);          // sin vínculo propio con s2 (el vendedor no puede leerlo)
  vinculo('s2', 'otro');
  await rechaza(enviar({ sid: 's2' }), 'vinculo');               // vínculo de otra cuenta
  await rechaza(enviar({ sid: 's1/../s2' }), 'datos', 400);
  await rechaza(enviar({ version: 'ABC' }), 'datos', 400);
  assert.equal(escrituras.length, 0);
});

test('productos ocultos, de ejemplo, sin talle o eliminados no se pueden ofertar', async () => {
  await rechaza(enviar({ k: 'oculta' }), 'producto');
  await rechaza(enviar({ k: 'ejemplo' }), 'producto');
  await rechaza(enviar({ k: 'sin-40' }), 'talle');
  catalogo('s1', [{ k: 'nike-blanca', n: 'Zapatillas Nike blancas', pn: 85000, z: ['40'] }], 2);   // se vendió la Adidas
  await rechaza(enviar(), 'producto');
  db.set(`${G}|stores/s1/public/cat`, { v: 1, on: false, n: 2, hd: [] });                          // catálogo apagado
  await rechaza(enviar(), 'producto');
  db.set(`${G}|stores/s1/public/info`, { enabled: true, susp: true, name: 'x', slug: 'urbana' });
  await rechaza(enviar(), 'tienda');
  assert.equal(escrituras.length, 0);
});

test('vínculo vencido, revocado o sin autorización actual en Gestión', async () => {
  vinculo('s1', 'vend', { vence: AHORA - 1 }); await rechaza(enviar(), 'vinculo', 403);
  vinculo('s1', 'vend', { estado: 'revocado', motivo: 'gestion' }); await rechaza(enviar(), 'vinculo', 403);
  vinculo('s1', 'vend');
  tienda('s1', 'urbana', 'Urbana Calzados', 'vend', 'OTRO-PEDIDO'); await rechaza(enviar(), 'vinculo', 403);   // Gestión autorizó otro vínculo
  tienda('s1', 'urbana', 'Urbana Calzados', 'otra-cuenta', 'FG-s1'); await rechaza(enviar(), 'vinculo', 403);
  db.delete(`${G}|feria/s1`); await rechaza(enviar(), 'tienda');                                             // la tienda salió del marketplace
  assert.equal(escrituras.length, 0);
});

test('solicitud: cerrada, vencida, con otra versión o propia', async () => {
  await rechaza(O.enviar(cfg(), { token: tk(F, 'comp'), comprador: 'comp', version: 'abcdefghijkl', sid: 's1', k: 'adidas-negra' }), 'propia', 400);
  await rechaza(enviar({ version: 'zzzzzzzzzzzz' }), 'version', 409);
  db.set(F + '|solicitudes/comp', { ...SOL, creado: new Date(AHORA - 8 * 864e5) }); await rechaza(enviar(), 'solicitud', 409);
  db.set(F + '|solicitudes/comp', { ...SOL, estado: 'cerrada', creado: new Date(AHORA - 3600000) }); await rechaza(enviar(), 'solicitud', 409);
  db.delete(F + '|usuarios/vend'); db.set(F + '|solicitudes/comp', { ...SOL, creado: new Date(AHORA - 3600000) }); await rechaza(enviar(), 'perfil');
  assert.equal(escrituras.length, 0);
});

test('solicitud cerrada mientras se enviaba: las reglas la rechazan en la misma escritura', async () => {
  const fetchOriginal = fetchFalso;
  const c = cfg({ fetch: async (u, o) => { if (String(u).endsWith(':commit')) db.set(F + '|solicitudes/comp', { ...SOL, estado: 'cerrada', creado: new Date(AHORA - 3600000) }); return fetchOriginal(u, o); } });
  await rechaza(O.enviar(c, { token: tk(F, 'vend'), comprador: 'comp', version: 'abcdefghijkl', sid: 's1', k: 'adidas-negra' }), 'solicitud', 409);
  assert.equal(escrituras.length, 0);
});

test('zona y categoría tienen que coincidir con la solicitud', async () => {
  db.set(`${G}|feria/s1`, { slug: 'urbana', prov: 'Tucumán', loc: 'Yerba Buena', cat: 'ropa', at: 1, fu: 'vend', fg: 'FG-s1' });
  await rechaza(enviar(), 'zona');
  db.set(`${G}|feria/s1`, { slug: 'urbana', prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'deportes', at: 1, fu: 'vend', fg: 'FG-s1' });
  await rechaza(enviar(), 'zona');
});

test('presupuesto y recargo nocturno: el precio incluye el recargo que la tienda muestra en su catálogo', async () => {
  await rechaza(enviar({ k: 'nike-blanca' }), 'presupuesto', 409);          // 85.000 > 80.000
  // 23:30 en Argentina, recargo del 10 % visible en el catálogo, redondeo a 100
  AHORA = Date.UTC(2027, 0, 11, 2, 30); db.set(F + '|solicitudes/comp', { ...SOL, presupuesto: 0, creado: new Date(AHORA - 3600000) });
  tienda('s1', 'urbana', 'Urbana Calzados', 'vend', 'FG-s1', { noc: { p: 10, auto: true, desde: '22:00', hasta: '06:00', cat: true, red: 100 } });
  vinculo('s1', 'vend');
  const r1 = await enviar();
  assert.deepEqual([r1.oferta.precio, r1.oferta.recargo], [77000, 10]);
  // si la tienda no lo muestra en el catálogo, no se suma
  tienda('s1', 'urbana', 'Urbana Calzados', 'vend', 'FG-s1', { noc: { p: 10, auto: true, desde: '22:00', hasta: '06:00', cat: false } });
  assert.equal((await enviar()).oferta.precio, 70000);
  // con recargo supera el presupuesto: se rechaza
  db.set(F + '|solicitudes/comp', { ...SOL, presupuesto: 75000, creado: new Date(AHORA - 3600000) });
  tienda('s1', 'urbana', 'Urbana Calzados', 'vend', 'FG-s1', { noc: { p: 10, man: 'on', cat: true } });
  await rechaza(enviar(), 'presupuesto');
  assert.equal(O.minutoArgentina(Date.UTC(2027, 0, 11, 2, 30)), 23 * 60 + 30);
});

test('error al leer Gestión: no se acepta la oferta', async () => {
  fallarGestion = true;
  await rechaza(enviar(), 'verificacion', 503);
  assert.equal(escrituras.length, 0);
});

test('varias tiendas de la misma cuenta: una oferta por tienda, sin pisarse; reintentos y envíos simultáneos', async () => {
  tienda('s2', 'urbana-centro', 'Urbana Centro', 'vend', 'FG-s2'); catalogo('s2', [{ k: 'puma', n: 'Zapatillas Puma', pn: 60000, z: ['40'] }]); vinculo('s2', 'vend');
  await Promise.all([enviar(), enviar(), enviar({ sid: 's2', k: 'puma' })]);
  const docs = [...db.keys()].filter((k) => k.startsWith(F + '|solicitudes/comp/ofertas/'));
  assert.deepEqual(docs.sort(), [F + '|solicitudes/comp/ofertas/g_s1', F + '|solicitudes/comp/ofertas/g_s2']);
  assert.equal(db.get(F + '|solicitudes/comp/ofertas/g_s1').precio, 70000);
  assert.equal(db.get(F + '|solicitudes/comp/ofertas/g_s2').tienda, 'Urbana Centro');
});

test('límite de envíos por vendedor', async () => {
  for (let i = 0; i < O.LIMITE.envios; i++) await enviar();
  await rechaza(enviar(), 'intentos', 429);
});

test('almacén: producto de la lista de precios (l:id)', async () => {
  tienda('a1', 'almacen-sur', 'Almacén Sur', 'vend', 'FG-a1', { alm: true }); vinculo('a1', 'vend');
  db.set(`${G}|feria/a1`, { slug: 'almacen-sur', prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'ropa', at: 1, fu: 'vend', fg: 'FG-a1' });
  db.set(F + '|solicitudes/comp', { ...SOL, talle: '', creado: new Date(AHORA - 3600000) });
  db.set(`${G}|stores/a1/public/lista`, { n: 2, h: 'hh' });
  db.set(`${G}|stores/a1/public/lista_d0`, { p: [{ i: 7, n: 'Yerba 1 kg', p: 4500, q: 3 }] });
  db.set(`${G}|stores/a1/public/lista_d1`, { p: [{ i: 9, n: 'Azúcar', p: 1200, q: 0 }] });
  const r1 = await O.enviar(cfg(), { token: tk(F, 'vend'), comprador: 'comp', version: 'abcdefghijkl', sid: 'a1', k: 'l:7' });
  assert.deepEqual([r1.oferta.precio, r1.oferta.producto], [4500, 'g-almacen-sur-7']);
  await rechaza(O.enviar(cfg(), { token: tk(F, 'vend'), comprador: 'comp', version: 'abcdefghijkl', sid: 'a1', k: 'l:9' }), 'producto');   // sin stock
});

test('sin sesión o con token de otro proyecto: rechazado', async () => {
  await rechaza(O.enviar(cfg(), { token: 'basura', comprador: 'comp', version: 'abcdefghijkl', sid: 's1', k: 'adidas-negra' }), 'sesion', 401);
  await rechaza(O.enviar(cfg(), { token: tk(G, 'vend'), comprador: 'comp', version: 'abcdefghijkl', sid: 's1', k: 'adidas-negra' }), 'sesion', 401);
});

test('estado para el comprador: disponible, producto que se dejó de publicar, vínculo revocado y error de verificación', async () => {
  tienda('s2', 'urbana-centro', 'Urbana Centro', 'vend', 'FG-s2'); catalogo('s2', [{ k: 'puma', n: 'Zapatillas Puma', pn: 60000, z: ['40'] }]); vinculo('s2', 'vend');
  await enviar(); await enviar({ sid: 's2', k: 'puma' });
  db.set(F + '|solicitudes/comp/ofertas/vend', { version: 'abcdefghijkl', producto: 'p1', precio: 1000, mensaje: '' });   // independiente: no se toca
  let e = await O.estado(cfg(), { token: tk(F, 'comp') });
  assert.deepEqual(e.ofertas.map((x) => [x.id, x.disponible]).sort(), [['g_s1', true], ['g_s2', true]]);
  catalogo('s2', [], 1); vinculo('s1', 'vend', { estado: 'revocado', motivo: 'vendedor' }); O._reiniciarEstados();
  e = await O.estado(cfg(), { token: tk(F, 'comp') });
  assert.deepEqual(Object.fromEntries(e.ofertas.map((x) => [x.id, x.motivo])), { g_s1: 'vinculo', g_s2: 'producto' });
  O._reiniciarEstados(); fallarGestion = true; vinculo('s1', 'vend');
  e = await O.estado(cfg(), { token: tk(F, 'comp') });
  assert.ok(e.ofertas.every((x) => x.disponible === false && x.motivo === 'verificacion'));
  // otra cuenta no puede ver el estado de las ofertas del comprador: solo las de su propia solicitud (ninguna)
  assert.deepEqual((await O.estado(cfg(), { token: tk(F, 'vend') })).ofertas, []);
});

test('sin la cuenta de ofertas configurada, el servicio no está habilitado', () => {
  assert.equal(O.habilitado(V.configDesdeEnv({})), false);
  assert.equal(O.habilitado(cfg()), true);
});

// ---------- Fase 4.4: consumo y estados ----------
const ofertaDirecta = (sid, k, talle = '40') => db.set(`${F}|solicitudes/comp/ofertas/g_${sid}`, { version: 'abcdefghijkl', producto: 'g-x-' + k, precio: 50000, mensaje: '', origen: 'gestion',
  vendedor: 'vend', sid, k, slug: sid, tienda: sid, titulo: 'x', localidad: 'San Miguel de Tucumán', provincia: 'Tucumán', categoria: 'ropa', wa: '', talle, recargo: 0, creado: new Date(AHORA) });
function muchasTiendas(n) {
  for (let i = 0; i < n; i++) {
    const sid = 'm' + i; tienda(sid, 'tienda-' + i, 'Tienda ' + i, 'vend', 'FG-' + sid);
    catalogo(sid, [{ k: 'zapa', n: 'Zapatillas ' + i, pn: 50000, z: ['40'] }], 2); vinculo(sid, 'vend');
  }
}
test('estado de 30 ofertas de 30 tiendas: subsolicitudes constantes (no una por oferta)', async () => {
  muchasTiendas(30);
  for (let i = 0; i < 30; i++) ofertaDirecta('m' + i, 'zapa');
  O._reiniciarEstados(); O._reiniciar(); lecturasG.sub = 0;
  const e = await O.estado(cfg(), { token: tk(F, 'comp'), ids: Array.from({ length: 30 }, (_, i) => 'g_m' + i) });
  assert.equal(e.ofertas.length, 30);
  assert.ok(e.ofertas.every((x) => x.estado === 'disponible'));
  assert.ok(lecturasG.sub <= 3, 'subsolicitudes a Gestión: ' + lecturasG.sub);
});
test('más de 30 ofertas: cada pedido revisa hasta 30 (el comprador pide de a tandas)', async () => {
  muchasTiendas(35);
  for (let i = 0; i < 35; i++) ofertaDirecta('m' + i, 'zapa');
  O._reiniciar();
  const ids = Array.from({ length: 35 }, (_, i) => 'g_m' + i);
  const a = await O.estado(cfg(), { token: tk(F, 'comp'), ids });
  const b = await O.estado(cfg(), { token: tk(F, 'comp'), ids: ids.slice(30) });
  assert.equal(a.ofertas.length, 30); assert.equal(b.ofertas.length, 5);
});
test('distingue "no disponible" (definitivo) de "sin verificar" (error temporal) y revisa el talle ofertado', async () => {
  await enviar();
  O._reiniciarEstados();
  catalogo('s1', [{ k: 'adidas-negra', n: 'Zapatillas Adidas negras', pn: 70000, z: ['39', '41'] }]);   // se agotó el 40
  let e = await O.estado(cfg(), { token: tk(F, 'comp'), ids: ['g_s1'] });
  assert.deepEqual([e.ofertas[0].estado, e.ofertas[0].motivo], ['no-disponible', 'talle']);
  O._reiniciarEstados(); fallarGestion = true;
  e = await O.estado(cfg(), { token: tk(F, 'comp'), ids: ['g_s1'] });
  assert.deepEqual([e.ofertas[0].estado, e.ofertas[0].disponible], ['sin-verificar', false]);
  // un error temporal no queda guardado: cuando vuelve la conexión se ve el estado real
  fallarGestion = false; catalogo('s1', [{ k: 'adidas-negra', n: 'Zapatillas Adidas negras', pn: 70000, z: ['40'] }]);
  e = await O.estado(cfg(), { token: tk(F, 'comp'), ids: ['g_s1'] });
  assert.equal(e.ofertas[0].estado, 'disponible');
});
test('ids inválidos u ofertas de otra solicitud no se revisan', async () => {
  await enviar();
  const e = await O.estado(cfg(), { token: tk(F, 'comp'), ids: ['../x', 'g_s1/../../y', 'v1', 'g_s1'] });
  assert.deepEqual(e.ofertas.map((x) => x.id), ['g_s1']);
});
test('freno por IP antes de verificar el token (no gasta lecturas)', async () => {
  let n = 0;
  for (let i = 0; i < 70; i++) { try { await O.enviar(cfg(), { token: 'basura', ip: '1.2.3.4' }); } catch (e) { if (e.codigo === 'intentos') n++; } }
  assert.equal(n, 10);
});
