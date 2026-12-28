// Fase 4.4: reglas de lo que cambió para gastar menos (proyecto aislado demo-feria-consumo):
// fotos completas aparte (fotosPub/{id}), miniatura + nfotos + prefijos en la publicación, búsqueda por prefijos y
// ofertas de a tandas de 30 (más de 30 ofertas en una solicitud).
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, deleteDoc, writeBatch, collection, query, where, orderBy, limit, startAfter, documentId, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const pub = (o = {}) => Object.assign({ uid: 'v1', titulo: 'Zapatillas', precio: 1000, disponibilidad: 'disponible', estado: 'nuevo', fotos: ['data:image/jpeg;base64,AA'], destacada: false,
  categoria: 'ropa', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', nfotos: 2, pre: ['zap', 'zapa', 'zapat'], creado: 1 }, o);
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-feria-consumo', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'usuarios/v1'), { nombre: 'v1', tipo: 'comercio' });
    await setDoc(doc(db, 'usuarios/c1'), { nombre: 'c1', tipo: 'particular' });
    await setDoc(doc(db, 'publicaciones/p1'), pub());
    await setDoc(doc(db, 'fotosPub/p1'), { uid: 'v1', fotos: ['data:image/jpeg;base64,AA', 'data:image/jpeg;base64,BB'] });
    await setDoc(doc(db, 'publicaciones/p2'), pub({ disponibilidad: 'pausada' }));
    await setDoc(doc(db, 'fotosPub/p2'), { uid: 'v1', fotos: ['x'] });
  });
});
const como = (u) => env.authenticatedContext(u).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('fotos completas: se ven como la publicación (pausada solo el dueño); nadie las lista', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'fotosPub/p1')));
  await assertFails(getDoc(doc(anon(), 'fotosPub/p2')));
  await assertFails(getDoc(doc(como('c1'), 'fotosPub/p2')));
  await assertSucceeds(getDoc(doc(como('v1'), 'fotosPub/p2')));
  await assertFails(getDocs(query(collection(anon(), 'fotosPub'), limit(5))));
});
test('fotos completas: solo el dueño, junto con su publicación', async () => {
  const b = writeBatch(como('v1'));
  b.set(doc(como('v1'), 'publicaciones/p3'), pub({ creado: 2 })); b.set(doc(como('v1'), 'fotosPub/p3'), { uid: 'v1', fotos: ['a', 'b'] });
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(como('c1'), 'fotosPub/p1'), { uid: 'c1', fotos: [] }));                  // ajena
  await assertFails(setDoc(doc(como('c1'), 'fotosPub/p9'), { uid: 'c1', fotos: [] }));                  // sin publicación
  await assertFails(setDoc(doc(como('v1'), 'fotosPub/p1'), { uid: 'v1', fotos: Array(7).fill('x') }));   // más de 6
  await assertFails(setDoc(doc(como('v1'), 'fotosPub/p1'), { uid: 'v1', fotos: [], extra: 1 }));
  await assertFails(deleteDoc(doc(como('c1'), 'fotosPub/p1')));
  const d = writeBatch(como('v1')); d.delete(doc(como('v1'), 'fotosPub/p1')); d.delete(doc(como('v1'), 'publicaciones/p1'));
  await assertSucceeds(d.commit());
});
test('publicación: nfotos y prefijos con forma válida', async () => {
  await assertSucceeds(setDoc(doc(como('v1'), 'publicaciones/p4'), pub({ creado: 3 })));
  await assertFails(setDoc(doc(como('v1'), 'publicaciones/p5'), pub({ nfotos: 9 })));
  await assertFails(setDoc(doc(como('v1'), 'publicaciones/p6'), pub({ pre: 'zapa' })));
  const vieja = pub(); delete vieja.nfotos; delete vieja.pre;
  await assertSucceeds(setDoc(doc(como('v1'), 'publicaciones/p7'), vieja));   // publicaciones viejas (sin los campos nuevos)
});
test('búsqueda por prefijo: la consulta del marketplace está permitida (solo disponibles)', async () => {
  await assertSucceeds(getDocs(query(collection(anon(), 'publicaciones'), where('disponibilidad', '==', 'disponible'), where('pre', 'array-contains', 'zapa'), orderBy('creado', 'desc'), limit(48))));
  await assertFails(getDocs(query(collection(anon(), 'publicaciones'), where('pre', 'array-contains', 'zapa'), limit(48))));
});
test('más de 30 ofertas: el comprador las recorre de a 30 (orden por id)', async () => {
  const V = 'abcdefghijkl';
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'solicitudes/c1'), { titulo: 'zapatillas', detalle: '', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa', talle: '', presupuesto: 0, paraHoy: false,
      canal: 'x', version: V, estado: 'abierta', creado: Timestamp.fromMillis(Date.now() - 1000) });
    for (let i = 0; i < 35; i++) await setDoc(doc(db, `solicitudes/c1/ofertas/u${String(i).padStart(2, '0')}`), { version: V, producto: 'p1', precio: 1000 + i, mensaje: '', creado: Timestamp.now() });
  });
  const db = como('c1');
  const a = await getDocs(query(collection(db, 'solicitudes/c1/ofertas'), where('version', '==', V), orderBy(documentId()), limit(30)));
  const b = await getDocs(query(collection(db, 'solicitudes/c1/ofertas'), where('version', '==', V), orderBy(documentId()), startAfter(a.docs[29].id), limit(30)));
  if (a.size !== 30 || b.size !== 5) throw new Error(`tandas: ${a.size} + ${b.size}`);
  await assertFails(getDocs(query(collection(db, 'solicitudes/c1/ofertas'), where('version', '==', V), orderBy(documentId()), limit(31))));
});
