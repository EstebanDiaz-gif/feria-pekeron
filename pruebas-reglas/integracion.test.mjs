// Integración: el servidor de vinculación (servidor/vinculo.js) contra el emulador oficial de Firestore, con las
// reglas REALES de los dos proyectos: demo-feria (marketplace) y demo-gestion (Pekeron Gestión, archivo gestion.rules
// que baja el workflow de la rama de desarrollo de Gestión). Comprueba que todo lo que escribe el servidor lo
// aceptan las reglas y que lo prohibido falla. Solo se simula Google Identity (firma y estado de la sesión),
// que se prueba aparte en test/vinculo-servidor.test.js con claves RSA reales.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import * as V from '../servidor/vinculo.js';

const FER = 'demo-feria', GES = 'demo-gestion', VERIF = 'VERIFICADOR-PENDIENTE', IDT = 'http://127.0.0.1:9/identity';
let ef, eg;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tk = (proy, uid) => { const t = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + proy, aud: proy, sub: uid, user_id: uid, iat: t - 5, exp: t + 3600, auth_time: t - 5, email: uid + '@correo.com',
    firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const revocados = new Set();
async function fetchMixto(url, o) {
  url = String(url);
  if (url.startsWith(IDT)) {
    const body = JSON.parse(o.body);
    if (url.includes('signInWithPassword')) return Response.json({ idToken: tk(FER, VERIF), expiresIn: '3600' });
    const sub = JSON.parse(Buffer.from(body.idToken.split('.')[1], 'base64url')).sub;
    return Response.json({ users: [{ localId: sub, ...(revocados.has(sub) ? { validSince: String(Math.floor(Date.now() / 1000) + 60) } : {}) }] });
  }
  return fetch(url, o);
}
const cfg = () => V.configDesdeEnv({ EMULADOR: '1', FS_BASE: 'http://127.0.0.1:8080/v1', IDT_BASE: IDT, PROYECTO_FERIA: FER, PROYECTO_GESTION: GES,
  VERIF_EMAIL: 'verificador@pekeron', VERIF_PASS: 'x', VINCULO_PIMIENTA: 'pimienta' }, { fetch: fetchMixto });

before(async () => {
  ef = await initializeTestEnvironment({ projectId: FER, firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  eg = await initializeTestEnvironment({ projectId: GES, firestore: { rules: readFileSync('gestion.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await ef?.cleanup(); await eg?.cleanup(); });
beforeEach(async () => {
  V._reiniciarCaches(); revocados.clear();
  await ef.clearFirestore(); await eg.clearFirestore();
  await eg.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'slugs/urbana'), { sid: 's1' });
    await setDoc(doc(db, 'stores/s1'), { owner: 'a1' });
    await setDoc(doc(db, 'stores/s1/public/info'), { enabled: true, name: 'Urbana', slug: 'urbana' });
    await setDoc(doc(db, 'stores/s1/members/a1'), { role: 'admin' });
    await setDoc(doc(db, 'stores/s1/members/e1'), { role: 'empleado' });
    await setDoc(doc(db, 'feria/s1'), { slug: 'urbana', prov: 'Tucumán', loc: 'Yerba Buena', cat: 'ropa', at: 1 });
  });
  await ef.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'usuarios/v1'), { nombre: 'Lucía', tipo: 'comercio' });
    await setDoc(doc(c.firestore(), 'usuarios/v2'), { nombre: 'Otro', tipo: 'comercio' });
  });
});
// Lo que hace la app de Gestión (con las reglas reales de Gestión) entre "ver" y "confirmar".
const gestionAutoriza = (uidAdmin, vv) => setDoc(doc(eg.authenticatedContext(uidAdmin).firestore(), 'feria/s1'),
  { slug: 'urbana', prov: 'Tucumán', loc: 'Yerba Buena', cat: 'ropa', at: 1, fu: vv.uid, fg: vv.fg, fa: Date.now() });
// withSecurityRulesDisabled no devuelve el valor del callback: se guarda aparte.
const vinculo = async () => { let d; await ef.withSecurityRulesDisabled(async (c) => { d = (await getDoc(doc(c.firestore(), 'vinculos/g_s1'))).data(); }); return d; };

test('flujo completo con las reglas reales de los dos proyectos', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana', ip: '1' });
  const vv = await V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo, ip: '2' });
  assert.equal(vv.vendedor.nombre, 'Lucía');
  await gestionAutoriza('a1', vv);
  const c = await V.confirmar(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo, ip: '2' });
  assert.equal(c.vinculo.estado, 'verificado');
  assert.equal((await vinculo()).uid, 'v1');
  const e = await V.estado(cfg(), { token: tk(FER, 'v1') });                     // el vendedor consulta con SU token
  assert.equal(e.vinculos.length, 1);
});

test('un empleado no puede ni ver ni autorizar en Gestión', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  await assert.rejects(V.ver(cfg(), { token: tk(GES, 'e1'), codigo: p.codigo }), (e) => e.codigo === 'admin');
  await assertFails(setDoc(doc(eg.authenticatedContext('e1').firestore(), 'feria/s1'), { slug: 'urbana', prov: 'T', loc: 'Y', cat: 'ropa', at: 1, fu: 'v1', fg: 'X', fa: 1 }));
});

test('sesión revocada del administrador: rechazada aunque el token no haya vencido', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  revocados.add('a1');
  await assert.rejects(V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo }), (e) => e.codigo === 'sesion');
});

test('dos confirmaciones simultáneas: la transacción deja un solo vínculo', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo });
  await gestionAutoriza('a1', vv);
  const r = await Promise.allSettled([1, 2, 3].map(() => V.confirmar(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo })));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(r.map((x) => x.reason && x.reason.codigo)));
  assert.equal((await vinculo()).gen, 1);
});

test('revocar desde Gestión y que no se reactive solo; con autorización nueva sí', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo });
  await gestionAutoriza('a1', vv);
  await V.confirmar(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo });
  await V.desvincularGestion(cfg(), { token: tk(GES, 'a1'), sid: 's1' });
  assert.equal((await vinculo()).estado, 'revocado');
  await V.estado(cfg(), { token: tk(FER, 'v1') });
  assert.equal((await vinculo()).estado, 'revocado');
  // Aunque el verificador lo intentara directo, las reglas lo impiden en la misma generación.
  await assertFails(updateDoc(doc(ef.authenticatedContext(VERIF).firestore(), 'vinculos/g_s1'), { estado: 'verificado', motivo: '', cambio: Date.now() }));
  const p2 = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  const v2 = await V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p2.codigo });
  await gestionAutoriza('a1', v2);
  await V.confirmar(cfg(), { token: tk(GES, 'a1'), codigo: p2.codigo });
  const v = await vinculo(); assert.equal(v.estado, 'verificado'); assert.equal(v.gen, 2);
});

test('renovación aceptada por las reglas; vencido pasa a "vencido"', async () => {
  const base = { v: 1, origen: 'gestion', sid: 's1', slug: 'urbana', uid: 'v1', estado: 'verificado', gen: 1, fg: 'FG1', por: 'x', creado: 1, verificado: 1, cambio: 1, motivo: '' };
  await eg.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'feria/s1'), { slug: 'urbana', prov: 'T', loc: 'Y', cat: 'ropa', at: 1, fu: 'v1', fg: 'FG1', fa: 1 }));
  await ef.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'vinculos/g_s1'), { ...base, vence: Date.now() + 86400000 }));
  await V.estado(cfg(), { token: tk(FER, 'v1') });
  assert.ok((await vinculo()).vence > Date.now() + 6 * 86400000, 'renovado por 7 días');
  await ef.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'vinculos/g_s1'), { ...base, vence: Date.now() - 1000 }));
  await V.estado(cfg(), { token: tk(FER, 'v1') });
  assert.equal((await vinculo()).estado, 'vencido');
});

test('el vendedor desconecta su tienda desde el marketplace', async () => {
  const p = await V.pedir(cfg(), { token: tk(FER, 'v1'), slug: 'urbana' });
  const vv = await V.ver(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo });
  await gestionAutoriza('a1', vv);
  await V.confirmar(cfg(), { token: tk(GES, 'a1'), codigo: p.codigo });
  await assert.rejects(V.desvincularVendedor(cfg(), { token: tk(FER, 'v2'), sid: 's1' }), (e) => e.codigo === 'vinculo');
  await V.desvincularVendedor(cfg(), { token: tk(FER, 'v1'), sid: 's1' });
  assert.equal((await vinculo()).motivo, 'vendedor');
});
