// Servidor de vinculación (servidor/vinculo.js) contra un Google simulado: claves RSA reales para firmar tokens,
// accounts:lookup con sesiones revocadas y cuentas deshabilitadas, y un Firestore en memoria con transacciones
// (si un documento leído en la transacción cambió antes del commit, el commit falla como en Firestore).
// Las reglas reales se prueban aparte en el emulador oficial (pruebas-reglas/).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../servidor/vinculo.js';

const FERIA = 'feria-pekeron', GEST = 'controlcompraventa';
const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const otraClave = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const txt = (o) => b64(new TextEncoder().encode(JSON.stringify(o)));
let AHORA = Date.UTC(2027, 0, 10, 15);
async function token(proy, uid, o = {}) {
  const t = Math.floor(AHORA / 1000);
  const pl = { iss: 'https://securetoken.google.com/' + proy, aud: proy, sub: uid, iat: t - 10, exp: t + 3600, auth_time: t - 60, email: uid + '@correo.com', ...o.pl };
  const h = txt({ alg: 'RS256', kid: o.kid || 'k1', typ: 'JWT' }), p = txt(pl);
  const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', (o.clave || par).privateKey, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64(new Uint8Array(firma));
}

// ---------- Google y Firestore simulados ----------
let db, usuarios, tx, llamadas;
function nuevoMundo() {
  db = new Map(); usuarios = { [FERIA]: {}, [GEST]: {} }; tx = new Map(); llamadas = [];
  const pon = (p, ruta, d) => db.set(p + '|' + ruta, { d: JSON.parse(JSON.stringify(d)), ver: 1 });
  // Gestión: tienda "urbana" (sid s1) inscripta, con admin a1 y empleado e1; tienda s2 de otro dueño.
  pon(GEST, 'slugs/urbana', { sid: 's1' }); pon(GEST, 'slugs/otra', { sid: 's2' });
  pon(GEST, 'stores/s1/public/info', { enabled: true, name: 'Urbana' }); pon(GEST, 'stores/s2/public/info', { enabled: true, name: 'Otra' });
  pon(GEST, 'feria/s1', { slug: 'urbana', prov: 'Tucumán', loc: 'Yerba Buena', cat: 'ropa', at: 1 });
  pon(GEST, 'feria/s2', { slug: 'otra', prov: 'Tucumán', loc: 'Tafí Viejo', cat: 'ropa', at: 1 });
  pon(GEST, 'stores/s1/members/a1', { role: 'admin' }); pon(GEST, 'stores/s1/members/e1', { role: 'empleado' });
  pon(GEST, 'stores/s2/members/a2', { role: 'admin' });
  pon(FERIA, 'usuarios/v1', { nombre: 'Lucía Vende', tipo: 'comercio' }); pon(FERIA, 'usuarios/v2', { nombre: 'Intruso', tipo: 'comercio' });
  for (const u of ['v1', 'v2', 'verif']) usuarios[FERIA][u] = { localId: u };
  for (const u of ['a1', 'e1', 'a2']) usuarios[GEST][u] = { localId: u };
}
const sub = (h) => { try { return JSON.parse(atob((h.authorization || '').split(' ')[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { return null; } };
const fsVal = (v) => (typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(fsVal) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsVal(x)])) } });
const campos = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, fsVal(v)]));
const r = (cuerpo, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado });
// Reglas mínimas del simulador (las de verdad van al emulador): miembros solo con su propio token;
// todo lo del marketplace que no es perfil, solo el verificador.
function permitido(p, ruta, quien, escribe) {
  if (p === GEST) { if (escribe) return false; const m = ruta.match(/members\/(.+)$/); return !m || m[1] === quien; }
  if (ruta.startsWith('usuarios/')) return !escribe && ruta === 'usuarios/' + quien;
  if (/^vinculo(Pedidos|Limites)\//.test(ruta)) return quien === 'verif';
  if (ruta.startsWith('vinculos/')) return quien === 'verif' || (!escribe && db.get(p + '|' + ruta)?.d.uid === quien);
  return false;
}
async function falsoFetch(url, o = {}) {
  url = String(url); llamadas.push(url);
  const h = o.headers || {}, body = o.body ? JSON.parse(o.body) : {};
  if (url.includes('/jwk/')) return r({ keys: [jwk] });
  if (url.includes('accounts:lookup')) {
    const p = url.includes(V.PROYECTOS.gestion.key) ? GEST : FERIA;
    const u = usuarios[p][JSON.parse(atob(body.idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub];
    return u ? r({ users: [u] }) : r({ error: { message: 'USER_NOT_FOUND' } }, 400);
  }
  if (url.includes('signInWithPassword')) return body.password === 'clave-verif' ? r({ idToken: await token(FERIA, 'verif'), expiresIn: '3600' }) : r({ error: {} }, 400);
  const m = url.match(/projects\/([^/]+)\/databases\/\(default\)\/documents(.*)$/);
  const p = m[1], resto = decodeURIComponent(m[2].split('?')[0]), quien = sub(h);
  if (resto === ':beginTransaction') { const id = 't' + Math.random(); tx.set(id, new Map()); return r({ transaction: id }); }
  if (resto === ':rollback') { tx.delete(body.transaction); return r({}); }
  if (resto === ':batchGet') {
    const out = [];
    for (const n of body.documents) {
      const ruta = n.split('/documents/')[1];
      if (!permitido(p, ruta, quien, false)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
      const x = db.get(p + '|' + ruta);
      out.push(x ? { found: { name: n, fields: campos(x.d) } } : { missing: n });
    }
    return r(out);
  }
  if (resto === ':runQuery') {
    const q = body.structuredQuery, col = q.from[0].collectionId, f = q.where.fieldFilter, val = Object.values(f.value)[0];
    const out = [...db.entries()].filter(([k, x]) => k.startsWith(p + '|' + col + '/') && String(x.d[f.field.fieldPath]) === String(val))
      .filter(([k]) => permitido(p, k.split('|')[1], quien, false)).map(([k, x]) => ({ document: { name: 'x/' + k.split('|')[1], fields: campos(x.d) } }));
    if (col === 'vinculos' && quien !== 'verif' && !(f.field.fieldPath === 'uid' && val === quien)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
    return r(out);
  }
  if (resto === ':commit') {
    const t = body.transaction && tx.get(body.transaction);
    if (body.transaction && !t) return r({ error: { status: 'ABORTED' } }, 409);
    if (t) for (const [k, ver] of t) if ((db.get(k)?.ver || 0) !== ver) { tx.delete(body.transaction); return r({ error: { status: 'ABORTED' } }, 409); }
    for (const w of body.writes) {
      const ruta = (w.update ? w.update.name : w.delete).split('/documents/')[1];
      if (!permitido(p, ruta, quien, true)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
      const ex = db.has(p + '|' + ruta);
      if (w.currentDocument && w.currentDocument.exists === false && ex) return r({ error: { status: 'ALREADY_EXISTS' } }, 409);
      if (w.currentDocument && w.currentDocument.exists === true && !ex) return r({ error: { status: 'NOT_FOUND' } }, 404);
      if (w.currentDocument && w.currentDocument.updateTime && String(db.get(p + '|' + ruta)?.ver) !== w.currentDocument.updateTime) return r({ error: { status: 'FAILED_PRECONDITION' } }, 400);
    }
    for (const w of body.writes) {
      const ruta = (w.update ? w.update.name : w.delete).split('/documents/')[1], k = p + '|' + ruta;
      if (w.delete) db.delete(k); else db.set(k, { d: V.deCampos(w.update.fields), ver: (db.get(k)?.ver || 0) + 1 });
    }
    if (body.transaction) tx.delete(body.transaction);
    return r({});
  }
  const ruta = resto.replace(/^\//, '');
  if (!permitido(p, ruta, quien, false)) return r({ error: { status: 'PERMISSION_DENIED' } }, 403);
  const x = db.get(p + '|' + ruta);
  const t = o.method === 'GET' && url.includes('transaction=') ? tx.get(decodeURIComponent(url.split('transaction=')[1])) : null;
  if (t) t.set(p + '|' + ruta, x ? x.ver : 0);
  return x ? r({ name: ruta, fields: campos(x.d), updateTime: String(x.ver) }) : r({ error: { status: 'NOT_FOUND' } }, 404);
}
const cfg = () => V.configDesdeEnv({ VERIF_EMAIL: 'verif@pekeron', VERIF_PASS: 'clave-verif', VINCULO_PIMIENTA: 'pimienta-de-prueba' }, { fetch: falsoFetch, ahora: () => AHORA });
const leer = (p, ruta) => db.get(p + '|' + ruta)?.d;
// Lo que hace la app de Gestión entre "ver" y "confirmar": guardar la autorización como administrador.
const gestionGuarda = (sid, ver) => db.set(GEST + '|feria/' + sid, { d: { ...leer(GEST, 'feria/' + sid), fu: ver.uid, fg: ver.fg, fa: AHORA }, ver: 9 });
async function vincular(slug = 'urbana', vendedor = 'v1', admin = 'a1') {
  const p = await V.pedir(cfg(), { token: await token(FERIA, vendedor), slug, ip: '1.1.1.1' });
  const vv = await V.ver(cfg(), { token: await token(GEST, admin), codigo: p.codigo, ip: '2.2.2.2' });
  gestionGuarda(vv.sid, vv);
  return { p, vv, c: await V.confirmar(cfg(), { token: await token(GEST, admin), codigo: p.codigo, ip: '2.2.2.2' }) };
}
const rechaza = async (prom, codigo, estado) => {
  await assert.rejects(prom, (e) => { assert.equal(e.codigo, codigo, e.message); if (estado) assert.equal(e.estado, estado); return true; });
};

beforeEach(() => { nuevoMundo(); V._reiniciarCaches(); AHORA = Date.UTC(2027, 0, 10, 15); });

test('códigos: 8 símbolos sin confundibles, distintos, y se guardan solo como hash', async () => {
  const set = new Set(Array.from({ length: 2000 }, () => V.nuevoCodigo()));
  assert.equal(set.size, 2000);
  for (const c of set) assert.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(V.normalizarCodigo(' abcd-efgh '), 'ABCDEFGH');
  assert.equal(V.normalizarCodigo('ABCD-EFG0'), '');                 // 0 no existe en el alfabeto
  const { p } = await vincular().catch(() => ({}));
  void p;
  nuevoMundo(); V._reiniciarCaches();
  const pe = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const guardado = JSON.stringify([...db.entries()].filter(([k]) => k.includes('vinculoPedidos')));
  assert.ok(!guardado.includes(pe.codigo.replace('-', '')), 'el código en claro no queda guardado');
});

test('flujo completo: pide el vendedor, confirma un administrador actual de esa tienda', async () => {
  const { p, vv, c } = await vincular();
  assert.match(p.codigo, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(vv.vendedor.nombre, 'Lucía Vende'); assert.equal(vv.vendedor.email, 'v1•••@correo.com');
  assert.equal(c.vinculo.estado, 'verificado');
  const v = leer(FERIA, 'vinculos/g_s1');
  assert.equal(v.uid, 'v1'); assert.equal(v.gen, 1); assert.equal(v.vence, AHORA + 7 * 864e5);
  assert.ok(!JSON.stringify(v).includes('a1'), 'no guarda el uid del administrador en claro');
  assert.equal([...db.keys()].filter((k) => k.includes('vinculoPedidos')).length, 0, 'el código se borró');
});

test('el código es de un solo uso y vence a los 10 minutos', async () => {
  const { p } = await vincular();
  await rechaza(V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo }), 'codigo', 404);
  nuevoMundo(); V._reiniciarCaches();
  const p2 = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  AHORA += 10 * 60 * 1000 + 1;
  await rechaza(V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p2.codigo }), 'codigo', 404);
});

test('protección contra intentos repetidos: 10 errores por administrador por hora', async () => {
  const t = await token(GEST, 'a1');
  for (let i = 0; i < 10; i++) await rechaza(V.ver(cfg(), { token: t, codigo: 'ABCD-EFGH', ip: '9.9.9.' + i }), 'codigo');
  await rechaza(V.ver(cfg(), { token: t, codigo: 'ABCD-EFGH', ip: '9.9.9.99' }), 'intentos', 429);
  AHORA += 3600001;
  await rechaza(V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: 'ABCD-EFGH', ip: '9.9.9.99' }), 'codigo');
});

test('un empleado (no administrador) o un administrador de otra tienda no pueden confirmar', async () => {
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  await rechaza(V.ver(cfg(), { token: await token(GEST, 'e1'), codigo: p.codigo }), 'admin', 403);
  await rechaza(V.ver(cfg(), { token: await token(GEST, 'a2'), codigo: p.codigo }), 'admin', 403);
  await rechaza(V.confirmar(cfg(), { token: await token(GEST, 'e1'), codigo: p.codigo }), 'admin', 403);
});

test('permiso actual: si al administrador le quitan el rol, ya no puede confirmar', async () => {
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo });
  gestionGuarda('s1', vv);
  db.set(GEST + '|stores/s1/members/a1', { d: { role: 'empleado' }, ver: 2 });
  await rechaza(V.confirmar(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo }), 'admin', 403);
});

test('tokens: firma, proyecto, vencimiento, cuenta deshabilitada y sesión revocada', async () => {
  const c = cfg();
  await rechaza(V.pedir(c, { token: await token(FERIA, 'v1', { clave: otraClave }), slug: 'urbana' }), 'sesion', 401);       // firma falsa
  await rechaza(V.pedir(c, { token: await token(GEST, 'v1'), slug: 'urbana' }), 'sesion', 401);                            // token de otro proyecto
  await rechaza(V.ver(c, { token: await token(FERIA, 'a1'), codigo: 'ABCD-EFGH' }), 'sesion', 401);                         // al revés
  await rechaza(V.pedir(c, { token: await token(FERIA, 'v1', { pl: { exp: Math.floor(AHORA / 1000) - 1 } }), slug: 'urbana' }), 'sesion', 401);
  await rechaza(V.pedir(c, { token: 'basura', slug: 'urbana' }), 'sesion', 401);
  usuarios[FERIA].v1 = { localId: 'v1', disabled: true };
  await rechaza(V.pedir(c, { token: await token(FERIA, 'v1'), slug: 'urbana' }), 'sesion', 401);
  usuarios[FERIA].v1 = { localId: 'v1' };
  usuarios[GEST].a1 = { localId: 'a1', validSince: String(Math.floor(AHORA / 1000)) };                                      // "cerrar todas las sesiones"
  await rechaza(V.ver(c, { token: await token(GEST, 'a1'), codigo: 'ABCD-EFGH' }), 'sesion', 401);
  delete usuarios[GEST].a1;                                                                                                  // cuenta borrada
  await rechaza(V.ver(c, { token: await token(GEST, 'a1'), codigo: 'ABCD-EFGH' }), 'sesion', 401);
});

test('suplantación: la tienda ya vinculada no se puede pedir ni confirmar desde otra cuenta', async () => {
  await vincular();
  await rechaza(V.pedir(cfg(), { token: await token(FERIA, 'v2'), slug: 'urbana' }), 'ocupada', 409);
});

test('confirmar exige que Gestión haya guardado este vendedor y este pedido', async () => {
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  await rechaza(V.confirmar(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo }), 'gestion', 409);
  db.set(GEST + '|feria/s1', { d: { ...leer(GEST, 'feria/s1'), fu: 'v2', fg: 'x' }, ver: 3 });
  await rechaza(V.confirmar(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo }), 'gestion', 409);
});

test('dos confirmaciones simultáneas del mismo código: solo una crea el vínculo', async () => {
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo });
  gestionGuarda('s1', vv);
  const t = await token(GEST, 'a1');
  const res = await Promise.allSettled([V.confirmar(cfg(), { token: t, codigo: p.codigo }), V.confirmar(cfg(), { token: t, codigo: p.codigo })]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(leer(FERIA, 'vinculos/g_s1').gen, 1);
});

test('dos vendedores con códigos distintos para la misma tienda a la vez: uno solo queda vinculado', async () => {
  const p1 = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const p2 = await V.pedir(cfg(), { token: await token(FERIA, 'v2'), slug: 'urbana' });
  const t = await token(GEST, 'a1');
  const w1 = await V.ver(cfg(), { token: t, codigo: p1.codigo }), w2 = await V.ver(cfg(), { token: t, codigo: p2.codigo });
  // Gestión solo guarda una autorización (el último que escribió); la otra confirmación tiene que fallar.
  gestionGuarda('s1', w1); gestionGuarda('s1', w2);
  const res = await Promise.allSettled([V.confirmar(cfg(), { token: t, codigo: p1.codigo }), V.confirmar(cfg(), { token: t, codigo: p2.codigo })]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(leer(FERIA, 'vinculos/g_s1').uid, 'v2');
});

test('carrera: si el vínculo cambia entre la lectura y el commit, se rechaza', async () => {
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo });
  gestionGuarda('s1', vv);
  const f0 = falsoFetch;
  const c = V.configDesdeEnv({ VERIF_EMAIL: 'verif@pekeron', VERIF_PASS: 'clave-verif', VINCULO_PIMIENTA: 'pimienta-de-prueba' }, { ahora: () => AHORA,
    fetch: async (u, o) => { if (String(u).endsWith(':commit')) db.set(FERIA + '|vinculos/g_s1', { d: { estado: 'verificado', uid: 'v2', vence: AHORA + 1e9, gen: 5 }, ver: 77 }); return f0(u, o); } });
  await rechaza(V.confirmar(c, { token: await token(GEST, 'a1'), codigo: p.codigo }), 'concurrente', 409);
});

test('renovación: solo si Gestión sigue autorizando; revocado o vencido no vuelve solo', async () => {
  await vincular();
  AHORA += 5 * 864e5;                                         // faltan 2 días: se renueva
  let e = await V.estado(cfg(), { token: await token(FERIA, 'v1') });
  assert.equal(e.vinculos[0].estado, 'verificado'); assert.equal(leer(FERIA, 'vinculos/g_s1').vence, AHORA + 7 * 864e5);
  // Un administrador desconecta en Gestión (borra fu/fg): se revoca.
  const f = leer(GEST, 'feria/s1'); delete f.fu; delete f.fg; db.set(GEST + '|feria/s1', { d: f, ver: 20 });
  e = await V.estado(cfg(), { token: await token(FERIA, 'v1') });
  assert.equal(e.vinculos[0].estado, 'revocado'); assert.equal(e.vinculos[0].motivo, 'gestion');
  // Aunque Gestión vuelva a escribir el mismo vendedor y el mismo pedido, no se reactiva sin código nuevo.
  db.set(GEST + '|feria/s1', { d: { ...f, fu: 'v1', fg: leer(FERIA, 'vinculos/g_s1').fg }, ver: 21 });
  e = await V.estado(cfg(), { token: await token(FERIA, 'v1') });
  assert.equal(e.vinculos[0].estado, 'revocado');
  assert.equal(V.decidir(leer(FERIA, 'vinculos/g_s1'), { feria: leer(GEST, 'feria/s1'), activa: true }, AHORA).accion, 'nada');
  // Con un código nuevo sí: generación 2.
  const p = await V.pedir(cfg(), { token: await token(FERIA, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo }); gestionGuarda('s1', vv);
  await V.confirmar(cfg(), { token: await token(GEST, 'a1'), codigo: p.codigo });
  assert.equal(leer(FERIA, 'vinculos/g_s1').gen, 2); assert.equal(leer(FERIA, 'vinculos/g_s1').estado, 'verificado');
});

test('vencido: pasa a "vencido" y no se renueva', async () => {
  await vincular();
  AHORA += 7 * 864e5 + 1;
  const e = await V.estado(cfg(), { token: await token(FERIA, 'v1') });
  assert.equal(e.vinculos[0].estado, 'vencido');
});

test('catálogo apagado o tienda fuera del marketplace revocan en el refresco', async () => {
  await vincular();
  const r1 = await V.revisarTodos(cfg(), { feriaPorSid: { s1: leer(GEST, 'feria/s1') }, activas: new Set(['s1']) });
  assert.equal(r1.cambios, 0);
  const r2 = await V.revisarTodos(cfg(), { feriaPorSid: { s1: leer(GEST, 'feria/s1') }, activas: new Set() });
  assert.equal(r2.cambios, 1); assert.equal(leer(FERIA, 'vinculos/g_s1').motivo, 'catalogo-apagado');
});

test('desvincular: el vendedor desde el marketplace y el administrador desde Gestión', async () => {
  await vincular();
  await rechaza(V.desvincularVendedor(cfg(), { token: await token(FERIA, 'v2'), sid: 's1' }), 'vinculo', 404);
  await V.desvincularVendedor(cfg(), { token: await token(FERIA, 'v1'), sid: 's1' });
  assert.equal(leer(FERIA, 'vinculos/g_s1').estado, 'revocado');
  nuevoMundo(); V._reiniciarCaches();
  await vincular();
  await rechaza(V.desvincularGestion(cfg(), { token: await token(GEST, 'e1'), sid: 's1' }), 'admin', 403);
  await V.desvincularGestion(cfg(), { token: await token(GEST, 'a1'), sid: 's1' });
  assert.equal(leer(FERIA, 'vinculos/g_s1').motivo, 'gestion');
});

test('varias tiendas o sucursales: un vínculo por tienda, el vendedor ve todos los suyos', async () => {
  await vincular('urbana', 'v1', 'a1');
  await vincular('otra', 'v1', 'a2');
  const e = await V.estado(cfg(), { token: await token(FERIA, 'v1') });
  assert.deepEqual(e.vinculos.map((x) => x.sid).sort(), ['s1', 's2']);
});

test('fase 4.3: la comprobación en vivo mira Gestión, no una copia', async () => {
  await vincular();
  assert.equal(await V.vinculoVigente(cfg(), 'v1', 's1'), true);
  assert.equal(await V.vinculoVigente(cfg(), 'v2', 's1'), false);
  const f = leer(GEST, 'feria/s1'); db.set(GEST + '|feria/s1', { d: { ...f, fu: 'otro' }, ver: 30 });
  assert.equal(await V.vinculoVigente(cfg(), 'v1', 's1'), false);
});

test('sin el verificador configurado, no está habilitado', () => {
  assert.equal(V.habilitado(V.configDesdeEnv({})), false);
  assert.equal(V.configDesdeEnv({ EMULADOR: '1' }).emulador, false, 'el modo emulador nunca se activa contra Google');
});
