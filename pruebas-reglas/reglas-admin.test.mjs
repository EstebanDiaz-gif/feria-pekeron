// Fase 4.5: administración, denuncias, publicaciones ocultas y cuentas suspendidas (proyecto aislado demo-feria-admin).
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, query, where, limit, serverTimestamp, getCountFromServer } from 'firebase/firestore';

let env;
const pub = (o = {}) => Object.assign({ uid: 'v1', titulo: 'Zapatillas', precio: 1000, disponibilidad: 'disponible', estado: 'nuevo', fotos: ['x'], destacada: false,
  categoria: 'ropa', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', creado: 1 }, o);
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-feria-admin', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'admins/adm'), { at: 1 });
    await setDoc(doc(db, 'usuarios/v1'), { nombre: 'v1', tipo: 'comercio' });
    await setDoc(doc(db, 'usuarios/c1'), { nombre: 'c1', tipo: 'particular' });
    await setDoc(doc(db, 'publicaciones/p1'), pub());
    await setDoc(doc(db, 'publicaciones/p2'), pub({ disponibilidad: 'pausada' }));
  });
});
const como = (u) => env.authenticatedContext(u).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const denuncia = (u, o = {}) => Object.assign({ pub: 'p1', motivo: 'estafa', detalle: 'Pide seña por adelantado', uid: u, at: serverTimestamp() }, o);

test('admins: cada uno ve solo su marca y nadie se la da desde la app', async () => {
  await assertSucceeds(getDoc(doc(como('adm'), 'admins/adm')));
  await assertSucceeds(getDoc(doc(como('c1'), 'admins/c1')));       // no existe, pero puede preguntar por la suya
  await assertFails(getDoc(doc(como('c1'), 'admins/adm')));
  await assertFails(setDoc(doc(como('c1'), 'admins/c1'), { at: 1 }));
  await assertFails(setDoc(doc(como('adm'), 'admins/c1'), { at: 1 }));
  await assertFails(getDocs(query(collection(como('adm'), 'admins'), limit(5))));
});

test('denuncias: una por persona y publicación, con motivo válido; solo los administradores las ven', async () => {
  await assertSucceeds(setDoc(doc(como('c1'), 'denuncias/p1_c1'), denuncia('c1')));
  await assertFails(setDoc(doc(como('c1'), 'denuncias/p1_c1'), denuncia('c1', { motivo: 'otro' })));   // no se edita
  await assertFails(setDoc(doc(como('c1'), 'denuncias/p1_v1'), denuncia('v1')));                      // a nombre de otro
  await assertFails(setDoc(doc(como('c1'), 'denuncias/x_c1'), denuncia('c1', { pub: 'x' })));         // publicación inexistente
  await assertFails(setDoc(doc(como('c1'), 'denuncias/p2b_c1'), denuncia('c1', { pub: 'p2b' })));
  await assertFails(setDoc(doc(como('v1'), 'denuncias/p1_v1'), denuncia('v1', { motivo: 'cualquiera' })));
  await assertFails(setDoc(doc(como('v1'), 'denuncias/p1_v1'), denuncia('v1', { detalle: 'x'.repeat(301) })));
  await assertFails(setDoc(doc(anon(), 'denuncias/p1_anon'), denuncia('anon')));
  await assertFails(getDoc(doc(como('c1'), 'denuncias/p1_c1')));
  await assertSucceeds(getDocs(query(collection(como('adm'), 'denuncias'), limit(50))));
  await assertSucceeds(deleteDoc(doc(como('adm'), 'denuncias/p1_c1')));
});

test('ocultar: el administrador pausa y marca oculta; el dueño no puede volver a mostrarla, pero sí borrarla', async () => {
  await assertFails(updateDoc(doc(como('c1'), 'publicaciones/p1'), { oculta: true, disponibilidad: 'pausada' }));
  await assertFails(updateDoc(doc(como('adm'), 'publicaciones/p1'), { oculta: true }));                       // oculta sin pausar
  await assertFails(updateDoc(doc(como('adm'), 'publicaciones/p1'), { titulo: 'Cambiado por admin' }));       // nada más
  await assertSucceeds(updateDoc(doc(como('adm'), 'publicaciones/p1'), { oculta: true, disponibilidad: 'pausada', moderado: 1 }));
  await assertFails(getDoc(doc(anon(), 'publicaciones/p1')));
  await assertSucceeds(getDoc(doc(como('v1'), 'publicaciones/p1')));
  await assertFails(updateDoc(doc(como('v1'), 'publicaciones/p1'), { disponibilidad: 'disponible', actualizado: 2 }));
  await assertFails(updateDoc(doc(como('v1'), 'publicaciones/p1'), { oculta: false }));
  await assertSucceeds(updateDoc(doc(como('v1'), 'publicaciones/p1'), { titulo: 'Zapatillas nuevas', actualizado: 2 }));  // sigue pausada
  await assertSucceeds(updateDoc(doc(como('adm'), 'publicaciones/p1'), { oculta: false, disponibilidad: 'disponible' }));
  await assertSucceeds(deleteDoc(doc(como('v1'), 'publicaciones/p1')));
});

test('destacadas manuales: solo el administrador; el vendedor no se destaca solo ni crea ocultas', async () => {
  await assertFails(updateDoc(doc(como('v1'), 'publicaciones/p1'), { destacada: true }));
  await assertSucceeds(updateDoc(doc(como('adm'), 'publicaciones/p1'), { destacada: true }));
  await assertFails(setDoc(doc(como('v1'), 'publicaciones/p9'), pub({ oculta: false })));
  await assertSucceeds(setDoc(doc(como('v1'), 'publicaciones/p9'), pub()));
});

test('suspendidos: el administrador suspende; la cuenta suspendida no publica, no consulta ni pide, pero puede pausar', async () => {
  await assertFails(setDoc(doc(como('c1'), 'suspendidos/v1'), { motivo: 'x', at: serverTimestamp(), por: 'c1' }));
  await assertFails(setDoc(doc(como('adm'), 'suspendidos/adm'), { motivo: 'x', at: serverTimestamp(), por: 'adm' }));  // a sí mismo no
  await assertSucceeds(setDoc(doc(como('adm'), 'suspendidos/v1'), { motivo: 'Estafas reiteradas', at: serverTimestamp(), por: 'adm' }));
  await assertSucceeds(getDoc(doc(como('v1'), 'suspendidos/v1')));
  await assertFails(getDoc(doc(como('c1'), 'suspendidos/v1')));
  await assertFails(setDoc(doc(como('v1'), 'publicaciones/p9'), pub()));
  await assertFails(updateDoc(doc(como('v1'), 'publicaciones/p1'), { titulo: 'Otra cosa' }));
  await assertSucceeds(updateDoc(doc(como('v1'), 'publicaciones/p1'), { disponibilidad: 'pausada', actualizado: 3 }));
  await assertFails(setDoc(doc(como('v1'), 'tiendas/mi-tienda'), { uid: 'v1', nombre: 'Mi tienda' }));
  await assertSucceeds(deleteDoc(doc(como('adm'), 'suspendidos/v1')));
  await assertSucceeds(setDoc(doc(como('v1'), 'publicaciones/p9'), pub()));
});

test('conteos del panel: solo el administrador cuenta usuarios, publicaciones (también pausadas), solicitudes y ofertas', async () => {
  await assertSucceeds(getCountFromServer(collection(como('adm'), 'usuarios')));
  await assertSucceeds(getCountFromServer(collection(como('adm'), 'publicaciones')));
  await assertSucceeds(getCountFromServer(collection(como('adm'), 'solicitudes')));
  await assertSucceeds(getCountFromServer(collectionGroup(como('adm'), 'ofertas')));
  await assertFails(getCountFromServer(collection(como('c1'), 'usuarios')));
  await assertFails(getCountFromServer(collectionGroup(como('c1'), 'ofertas')));
  await assertFails(getDocs(query(collection(como('c1'), 'publicaciones'), where('disponibilidad', '==', 'pausada'))));
  await assertSucceeds(getDocs(query(collection(anon(), 'publicaciones'), where('disponibilidad', '==', 'disponible'), limit(10))));  // lo público no cambia
});

test('anuncios internos: los lee cualquiera; solo un administrador los cambia', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'config/anuncios')));
  await assertFails(setDoc(doc(como('c1'), 'config/anuncios'), { lista: [], at: 1 }));
  await assertSucceeds(setDoc(doc(como('adm'), 'config/anuncios'), { lista: [{ titulo: 'Hola' }], at: 1 }));
  await assertFails(setDoc(doc(como('adm'), 'config/otra'), { lista: [], at: 1 }));
});

test('bajas (copia compartida): las lee cualquiera; las escribe el dueño de la publicación o un administrador, con su uid y hora actual', async () => {
  const b = (u, o = {}) => Object.assign({ at: Date.now(), uid: u }, o);
  await assertSucceeds(setDoc(doc(como('v1'), 'bajas/p1'), b('v1')));
  await assertSucceeds(getDoc(doc(anon(), 'bajas/p1')));
  await assertSucceeds(getDocs(query(collection(anon(), 'bajas'), where('at', '>', 0), limit(50))));
  await assertFails(setDoc(doc(como('c1'), 'bajas/p1'), b('c1')));                        // publicación ajena
  await assertFails(setDoc(doc(como('v1'), 'bajas/p1'), b('c1')));                        // a nombre de otro
  await assertFails(setDoc(doc(como('v1'), 'bajas/p1'), b('v1', { at: Date.now() - 3600000 })));  // hora vieja
  await assertFails(setDoc(doc(como('v1'), 'bajas/p1'), b('v1', { titulo: 'x' })));      // nada más
  await assertFails(setDoc(doc(como('v1'), 'bajas/nada'), b('v1')));                      // publicación inexistente
  await assertSucceeds(setDoc(doc(como('adm'), 'bajas/p1'), b('adm')));
  await assertFails(deleteDoc(doc(como('v1'), 'bajas/p1')));
  // el administrador puede marcar la hora de cambio al moderar (la copia compartida la usa)
  await assertSucceeds(updateDoc(doc(como('adm'), 'publicaciones/p1'), { destacada: true, actualizado: 5, moderado: 5 }));
});
