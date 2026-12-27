// Reglas de Firestore del marketplace en el emulador oficial (proyecto demo-feria-reglas, aislado de Firebase real).
// Fase 4.2: vínculos con Pekeron Gestión y límites del usuario verificador.
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, serverTimestamp } from 'firebase/firestore';

const VERIF = 'VERIFICADOR-PENDIENTE';
let env;
const DIA = 86400000;
const ahora = () => Date.now();
const vinc = (o = {}) => Object.assign({ v: 1, origen: 'gestion', sid: 's1', slug: 'urbana', uid: 'v1', estado: 'verificado', gen: 1, fg: 'ABCDEFGHJKLMNPQR',
  por: 'hash-admin', creado: ahora(), verificado: ahora(), vence: ahora() + 7 * DIA, cambio: ahora(), motivo: '' }, o);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-feria-reglas', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'usuarios/v1'), { nombre: 'Lucía', tipo: 'comercio', whatsapp: '381' });
    await setDoc(doc(db, 'usuarios/v2'), { nombre: 'Otro', tipo: 'comercio' });
    await setDoc(doc(db, 'vinculos/g_s1'), vinc());
    await setDoc(doc(db, 'vinculos/g_s9'), vinc({ sid: 's9', uid: 'v2' }));
    await setDoc(doc(db, 'publicaciones/p1'), { uid: 'v1', titulo: 'Remera', precio: 1000, disponibilidad: 'disponible', estado: 'nuevo', fotos: [], destacada: false, categoria: 'ropa', provincia: 'Tucumán' });
    await setDoc(doc(db, 'consultas/c1'), { pub: 'p1', vendedor: 'v1', titulo: 'Remera', at: 1, uid: 'v2' });
  });
});
const anon = () => env.unauthenticatedContext().firestore();
const como = (uid) => env.authenticatedContext(uid).firestore();

// ---------- El verificador no opera como una cuenta normal ----------
test('verificador: no puede crear perfil, tienda, publicación, consulta ni solicitud', async () => {
  const db = como(VERIF);
  await assertFails(setDoc(doc(db, `usuarios/${VERIF}`), { nombre: 'Robot', tipo: 'comercio' }));
  await assertFails(setDoc(doc(db, 'tiendas/robot'), { uid: VERIF, nombre: 'Robot' }));
  await assertFails(setDoc(doc(db, 'publicaciones/x'), { uid: VERIF, titulo: 'X', precio: 1, disponibilidad: 'disponible', estado: 'nuevo', fotos: [], destacada: false }));
  await assertFails(setDoc(doc(db, 'consultas/x'), { pub: 'p1', vendedor: 'v1', titulo: 'Remera', at: serverTimestamp(), uid: VERIF }));
  await assertFails(setDoc(doc(db, `solicitudes/${VERIF}`), { titulo: 'Busco', estado: 'abierta' }));
  await assertFails(setDoc(doc(db, `fundadores/${VERIF}`), { n: 1, at: serverTimestamp(), pub: '' }));
});
test('verificador: no puede ofertar ni tocar perfiles o datos privados ajenos', async () => {
  const db = como(VERIF);
  await assertFails(setDoc(doc(db, `solicitudes/v2/ofertas/${VERIF}`), { version: 'x', producto: 'p1', precio: 1, mensaje: '', creado: serverTimestamp() }));
  await assertFails(getDoc(doc(db, 'usuarios/v1')));
  await assertFails(updateDoc(doc(db, 'usuarios/v1'), { nombre: 'Cambiado' }));
  await assertFails(getDocs(collection(db, 'usuarios/v1/favoritos')));
  await assertFails(getDoc(doc(db, 'consultas/c1')));
  await assertFails(updateDoc(doc(db, 'publicaciones/p1'), { titulo: 'Hackeada' }));
  await assertFails(deleteDoc(doc(db, 'publicaciones/p1')));
});
test('verificador: solo lee lo público como cualquier visitante', async () => {
  await assertSucceeds(getDoc(doc(como(VERIF), 'publicaciones/p1')));
});
test('las cuentas normales siguen funcionando igual (sin regresiones)', async () => {
  await assertSucceeds(getDoc(doc(como('v1'), 'usuarios/v1')));
  await assertSucceeds(setDoc(doc(como('v3'), 'usuarios/v3'), { nombre: 'Nuevo', tipo: 'particular' }));
  await assertSucceeds(getDoc(doc(como('v1'), 'consultas/c1')));
});

// ---------- Vínculos ----------
test('vínculos: el vendedor ve solo los suyos', async () => {
  await assertSucceeds(getDoc(doc(como('v1'), 'vinculos/g_s1')));
  await assertFails(getDoc(doc(como('v1'), 'vinculos/g_s9')));
  await assertFails(getDoc(doc(anon(), 'vinculos/g_s1')));
  await assertSucceeds(getDocs(query(collection(como('v1'), 'vinculos'), where('uid', '==', 'v1'), limit(20))));
  await assertFails(getDocs(query(collection(como('v1'), 'vinculos'), limit(20))));
  await assertFails(getDocs(query(collection(como('v1'), 'vinculos'), where('uid', '==', 'v2'), limit(20))));
});
test('vínculos: ninguna cuenta normal los crea ni los modifica a su favor', async () => {
  await assertFails(setDoc(doc(como('v2'), 'vinculos/g_s2'), vinc({ sid: 's2', uid: 'v2' })));
  await assertFails(updateDoc(doc(como('v1'), 'vinculos/g_s1'), { vence: ahora() + 30 * DIA }));
  await assertFails(updateDoc(doc(como('v1'), 'vinculos/g_s1'), { uid: 'v2' }));
  await assertFails(updateDoc(doc(como('v2'), 'vinculos/g_s1'), { estado: 'revocado', motivo: 'vendedor', cambio: 1 }));
  await assertFails(deleteDoc(doc(como('v1'), 'vinculos/g_s1')));
  await assertFails(deleteDoc(doc(como(VERIF), 'vinculos/g_s1')));
});
test('vínculos: el vendedor puede desconectar el suyo (y nada más)', async () => {
  await assertFails(updateDoc(doc(como('v1'), 'vinculos/g_s1'), { estado: 'revocado', motivo: 'gestion', cambio: 1 }));
  await assertSucceeds(updateDoc(doc(como('v1'), 'vinculos/g_s1'), { estado: 'revocado', motivo: 'vendedor', cambio: 1 }));
  await assertFails(updateDoc(doc(como('v1'), 'vinculos/g_s1'), { estado: 'verificado', motivo: '', cambio: 2 }));
});
test('verificador: crea vínculos nuevos solo con forma válida', async () => {
  const db = como(VERIF);
  await assertSucceeds(setDoc(doc(db, 'vinculos/g_s2'), vinc({ sid: 's2' })));
  await assertFails(setDoc(doc(db, 'vinculos/g_s3'), vinc({ sid: 's3', gen: 2 })));
  await assertFails(setDoc(doc(db, 'vinculos/g_s3'), vinc({ sid: 's3', estado: 'revocado' })));
  await assertFails(setDoc(doc(db, 'vinculos/g_s3'), vinc({ sid: 's3', vence: ahora() + 30 * DIA })));
  await assertFails(setDoc(doc(db, 'vinculos/otro'), vinc({ sid: 's3' })));
  await assertFails(setDoc(doc(db, 'vinculos/g_s3'), Object.assign(vinc({ sid: 's3' }), { extra: 1 })));
});
test('verificador: renueva solo si no venció y da de baja; revocado no vuelve sin generación nueva', async () => {
  const db = como(VERIF);
  await assertSucceeds(updateDoc(doc(db, 'vinculos/g_s1'), { vence: ahora() + 7 * DIA, cambio: ahora() }));
  await assertFails(updateDoc(doc(db, 'vinculos/g_s1'), { uid: 'v2', cambio: ahora() }));                 // misma generación: no cambia de dueño
  await assertSucceeds(updateDoc(doc(db, 'vinculos/g_s1'), { estado: 'revocado', motivo: 'gestion', cambio: ahora() }));
  await assertFails(updateDoc(doc(db, 'vinculos/g_s1'), { estado: 'verificado', motivo: '', cambio: ahora() }));
  await assertSucceeds(setDoc(doc(db, 'vinculos/g_s1'), vinc({ gen: 2 })));                              // autorización nueva
});
test('verificador: un vínculo vencido no se renueva', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'vinculos/g_s1'), vinc({ vence: ahora() - 1000 })));
  await assertFails(updateDoc(doc(como(VERIF), 'vinculos/g_s1'), { vence: ahora() + 7 * DIA, cambio: ahora() }));
  await assertSucceeds(updateDoc(doc(como(VERIF), 'vinculos/g_s1'), { estado: 'vencido', motivo: 'vencido', cambio: ahora() }));
});

// ---------- Códigos y límites ----------
const H = 'a'.repeat(64);
test('códigos pendientes y límites: solo el verificador', async () => {
  const p = { v: 1, uid: 'v1', sid: 's1', slug: 'urbana', nombre: 'Lucía', email: 'lu•••@x.com', n: 'N', creado: ahora(), vence: ahora() + 10 * 60000 };
  await assertSucceeds(setDoc(doc(como(VERIF), `vinculoPedidos/${H}`), p));
  await assertFails(setDoc(doc(como(VERIF), 'vinculoPedidos/no-es-hash'), p));
  await assertFails(setDoc(doc(como(VERIF), `vinculoPedidos/${'b'.repeat(64)}`), { ...p, vence: ahora() + 60 * 60000 }));
  await assertFails(getDoc(doc(como('v1'), `vinculoPedidos/${H}`)));
  await assertFails(setDoc(doc(como('v1'), `vinculoPedidos/${'c'.repeat(64)}`), p));
  await assertFails(getDocs(collection(anon(), 'vinculoPedidos')));
  await assertSucceeds(setDoc(doc(como(VERIF), 'vinculoLimites/x'), { n: 1, desde: ahora() }));
  await assertFails(setDoc(doc(como('v1'), 'vinculoLimites/x'), { n: 0, desde: ahora() }));
  await assertFails(getDoc(doc(como('v1'), 'vinculoLimites/x')));
});
