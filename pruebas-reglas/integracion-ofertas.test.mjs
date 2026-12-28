// Fase 4.3, integración: el servidor de ofertas (servidor/ofertas.js) contra el emulador oficial con las reglas REALES
// de los dos proyectos: demo-feria-of (marketplace) y demo-gestion-of (Pekeron Gestión, gestion.rules de la rama de
// desarrollo). Recorrido completo: el vendedor oferta con un producto de su tienda de Gestión, el comprador lo ve, el
// producto se deja de publicar o se revoca el vínculo y la oferta pasa a no disponible. Solo se simula Google Identity.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDocs, setDoc, collection, query, where, limit, serverTimestamp, Timestamp } from 'firebase/firestore';
import * as V from '../servidor/vinculo.js';
import * as O from '../servidor/ofertas.js';

const FER = 'demo-feria-of', GES = 'demo-gestion-of', OF = 'OFERTAS-PENDIENTE', IDT = 'http://127.0.0.1:9/identity', VER = 'abcdefghijkl', DIA = 86400000;
let ef, eg;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tk = (proy, uid) => { const t = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + proy, aud: proy, sub: uid, user_id: uid, iat: t - 5, exp: t + 3600, auth_time: t - 5,
    firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
async function fetchMixto(url, o) {
  url = String(url);
  if (url.startsWith(IDT)) {
    const body = JSON.parse(o.body);
    if (url.includes('signInWithPassword')) return Response.json({ idToken: tk(FER, OF), expiresIn: '3600' });
    return Response.json({ users: [{ localId: JSON.parse(Buffer.from(body.idToken.split('.')[1], 'base64url')).sub }] });
  }
  return fetch(url, o);
}
const cfg = () => V.configDesdeEnv({ EMULADOR: '1', FS_BASE: 'http://127.0.0.1:8080/v1', IDT_BASE: IDT, PROYECTO_FERIA: FER, PROYECTO_GESTION: GES,
  OFERTAS_EMAIL: 'ofertas@pekeron', OFERTAS_PASS: 'x' }, { fetch: fetchMixto });

// Catálogo resumido como lo publica catpub.js (bloque = hash(k) % n).
async function catalogo(db, sid, productos, n = 2) {
  const bl = Array.from({ length: n }, () => []);
  for (const x of productos) bl[parseInt(O.hashK(x.k), 36) % n].push(x);
  await setDoc(doc(db, `stores/${sid}/public/cat`), { v: 1, n, ni: 0, hd: bl.map((b, i) => 'h' + i + '-' + JSON.stringify(b).length), hi: [], count: productos.length, at: 1 });
  for (let i = 0; i < n; i++) await setDoc(doc(db, `stores/${sid}/public/cat_d${i}`), { v: 1, p: bl[i] });
}
async function tiendaG(sid, slug, nombre, productos) {
  await eg.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, `stores/${sid}`), { owner: 'a1' });
    await setDoc(doc(db, `stores/${sid}/public/info`), { enabled: true, name: nombre, slug, wa: '5493815550101' });
    await setDoc(doc(db, `feria/${sid}`), { slug, prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'ropa', at: 1, fu: 'v1', fg: 'FG-' + sid, fa: 1 });
    await catalogo(db, sid, productos);
  });
}
const vinc = (sid, o = {}) => Object.assign({ v: 1, origen: 'gestion', sid, slug: sid, uid: 'v1', estado: 'verificado', gen: 1, fg: 'FG-' + sid, por: 'x',
  creado: 1, verificado: 1, vence: Date.now() + 5 * DIA, cambio: 1, motivo: '' }, o);

before(async () => {
  ef = await initializeTestEnvironment({ projectId: FER, firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  eg = await initializeTestEnvironment({ projectId: GES, firestore: { rules: readFileSync('gestion.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await ef?.cleanup(); await eg?.cleanup(); });
beforeEach(async () => {
  V._reiniciarCaches(); O._reiniciar(); O._reiniciarEstados();
  await ef.clearFirestore(); await eg.clearFirestore();
  await tiendaG('s1', 'urbana', 'Urbana Calzados', [{ k: 'adidas', n: 'Zapatillas Adidas negras', pn: 70000, z: ['39', '40'] }, { k: 'nike', n: 'Zapatillas Nike', pn: 95000, z: ['40'] }]);
  await tiendaG('s2', 'urbana-centro', 'Urbana Centro', [{ k: 'puma', n: 'Zapatillas Puma', pn: 60000, z: ['40'] }]);
  await ef.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [u, t] of [['v1', 'comercio'], ['c1', 'particular']]) await setDoc(doc(db, 'usuarios/' + u), { nombre: u, tipo: t });
    await setDoc(doc(db, 'vinculos/g_s1'), vinc('s1'));
    await setDoc(doc(db, 'vinculos/g_s2'), vinc('s2'));
    await setDoc(doc(db, 'solicitudes/c1'), { titulo: 'zapatillas', detalle: '', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa', talle: '40',
      presupuesto: 80000, paraHoy: false, canal: 'tucuman|san miguel de tucuman|ropa', version: VER, estado: 'abierta', creado: Timestamp.fromMillis(Date.now() - 3600000) });
    await setDoc(doc(db, 'publicaciones/p1'), { uid: 'v1', titulo: 'Zapatillas', precio: 45000, disponibilidad: 'disponible', estado: 'nuevo', fotos: [], destacada: false, categoria: 'ropa', provincia: 'Tucumán' });
  });
});
const enviar = (o = {}) => O.enviar(cfg(), { token: tk(FER, 'v1'), comprador: 'c1', version: VER, sid: 's1', k: 'adidas', mensaje: 'Tengo el 40', ...o });
const recibidas = async () => (await getDocs(query(collection(ef.authenticatedContext('c1').firestore(), 'solicitudes/c1/ofertas'), where('version', '==', VER), limit(30)))).docs;

test('recorrido completo: el vendedor oferta con su catálogo de Gestión, el comprador la ve y consulta su estado', async () => {
  const r = await enviar({ precio: 1 });
  assert.equal(r.oferta.precio, 70000);
  const docs = await recibidas();
  assert.equal(docs.length, 1);
  const o = docs[0].data();
  assert.equal(docs[0].id, 'g_s1');
  assert.equal(o.vendedor, 'v1'); assert.equal(o.tienda, 'Urbana Calzados'); assert.equal(o.producto, 'g-urbana-adidas'); assert.equal(o.precio, 70000);
  const e = await O.estado(cfg(), { token: tk(FER, 'c1') });
  assert.deepEqual(e.ofertas, [{ id: 'g_s1', estado: 'disponible', motivo: '', producto: 'g-urbana-adidas', disponible: true }]);
});

test('el vendedor no puede saltear el servidor escribiendo la oferta en Firestore', async () => {
  const db = ef.authenticatedContext('v1').firestore();
  await assertFails(setDoc(doc(db, 'solicitudes/c1/ofertas/g_s1'), { version: VER, producto: 'g-urbana-adidas', precio: 1, mensaje: '', creado: serverTimestamp(), origen: 'gestion',
    vendedor: 'v1', sid: 's1', k: 'adidas', slug: 'urbana', tienda: 'Urbana Calzados', titulo: 'x', localidad: 'San Miguel de Tucumán', provincia: 'Tucumán', categoria: 'ropa', wa: '', talle: '', recargo: 0 }));
  assert.equal((await recibidas()).length, 0);
});

test('manipulación: precio por encima del presupuesto, producto de otra tienda, producto inexistente', async () => {
  await assert.rejects(enviar({ k: 'nike' }), (e) => e.codigo === 'presupuesto');
  await assert.rejects(enviar({ k: 'puma' }), (e) => e.codigo === 'producto');          // es de s2, no de s1
  await assert.rejects(enviar({ k: 'inventado' }), (e) => e.codigo === 'producto');
  assert.equal((await recibidas()).length, 0);
});

test('dos tiendas de la misma cuenta, reintentos y envíos simultáneos: una oferta por tienda', async () => {
  await Promise.all([enviar(), enviar(), enviar({ sid: 's2', k: 'puma' }), enviar({ sid: 's2', k: 'puma' })]);
  const docs = await recibidas();
  assert.deepEqual(docs.map((d) => d.id).sort(), ['g_s1', 'g_s2']);
  // y una oferta independiente del mismo vendedor convive con las dos
  await setDoc(doc(ef.authenticatedContext('v1').firestore(), 'solicitudes/c1/ofertas/v1'), { version: VER, producto: 'p1', precio: 45000, mensaje: '', creado: serverTimestamp() });
  assert.equal((await recibidas()).length, 3);
});

test('producto que se deja de publicar o vínculo revocado: la oferta queda como no disponible, con su historial', async () => {
  await enviar(); await enviar({ sid: 's2', k: 'puma' });
  await eg.withSecurityRulesDisabled(async (c) => { await catalogo(c.firestore(), 's2', [], 2); });                       // se vendió la Puma
  await ef.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'vinculos/g_s1'), vinc('s1', { estado: 'revocado', motivo: 'vendedor' })); });
  const e = await O.estado(cfg(), { token: tk(FER, 'c1') });
  assert.deepEqual(Object.fromEntries(e.ofertas.map((x) => [x.id, [x.disponible, x.motivo]])), { g_s1: [false, 'vinculo'], g_s2: [false, 'producto'] });
  assert.equal((await recibidas()).length, 2);                                                                             // el historial sigue
  await assert.rejects(enviar(), (e) => e.codigo === 'vinculo');                                                           // y no se puede volver a ofertar
});

test('Gestión retira la autorización (borra fu/fg): no se aceptan ofertas nuevas', async () => {
  await eg.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'feria/s1'), { slug: 'urbana', prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'ropa', at: 1 }); });
  await assert.rejects(enviar(), (e) => e.codigo === 'vinculo');
});

test('solicitud cerrada antes de que llegue la escritura: las reglas la rechazan', async () => {
  const c0 = cfg(), f0 = c0.fetch;
  c0.fetch = async (u, o) => {
    if (String(u).endsWith(':commit') && o.body.includes('ofertas/g_s1')) await ef.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'solicitudes/c1'), { estado: 'cerrada' }, { merge: true }); });
    return f0(u, o);
  };
  await assert.rejects(O.enviar(c0, { token: tk(FER, 'v1'), comprador: 'c1', version: VER, sid: 's1', k: 'adidas' }), (e) => e.codigo === 'solicitud');
  assert.equal((await recibidas()).length, 0);
});
