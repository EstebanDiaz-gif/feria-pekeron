// Fase 4.3: reglas de las ofertas con productos de Pekeron Gestión, en el emulador oficial (proyecto aislado
// demo-feria-ofertas). Lo central: el vendedor NO puede escribir una oferta integrada por su cuenta (ni con precio,
// producto o tienda inventados); solo la cuenta de ofertas del servidor, y aun así las reglas vuelven a comprobar
// vínculo, solicitud, versión, presupuesto, zona y forma. Las ofertas de vendedores independientes siguen igual.
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, serverTimestamp, Timestamp } from 'firebase/firestore';

const OF = 'OFERTAS-PENDIENTE', VERIF = 'VERIFICADOR-PENDIENTE', VER = 'abcdefghijkl', DIA = 86400000;
let env;
const vinc = (o = {}) => Object.assign({ v: 1, origen: 'gestion', sid: 's1', slug: 'urbana', uid: 'v1', estado: 'verificado', gen: 1, fg: 'F', por: 'x',
  creado: 1, verificado: 1, vence: Date.now() + 5 * DIA, cambio: 1, motivo: '' }, o);
const oferta = (o = {}) => Object.assign({ version: VER, producto: 'g-urbana-adidas', precio: 70000, mensaje: 'Tengo el 40', creado: serverTimestamp(), origen: 'gestion',
  vendedor: 'v1', sid: 's1', k: 'adidas', slug: 'urbana', tienda: 'Urbana Calzados', titulo: 'Zapatillas Adidas', localidad: 'San Miguel de Tucumán',
  provincia: 'Tucumán', categoria: 'ropa', wa: '5493815550101', talle: '40', recargo: 0 }, o);
const sol = (o = {}) => Object.assign({ titulo: 'zapatillas blancas', detalle: '', provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa',
  talle: '40', presupuesto: 80000, paraHoy: false, canal: 'tucuman|san miguel de tucuman|ropa', version: VER, estado: 'abierta', creado: Timestamp.fromMillis(Date.now() - 3600000) }, o);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-feria-ofertas', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [u, t] of [['v1', 'comercio'], ['v2', 'comercio'], ['c1', 'particular']]) await setDoc(doc(db, 'usuarios/' + u), { nombre: u, tipo: t });
    await setDoc(doc(db, 'vinculos/g_s1'), vinc());
    await setDoc(doc(db, 'vinculos/g_s2'), vinc({ sid: 's2', estado: 'revocado', motivo: 'gestion' }));
    await setDoc(doc(db, 'vinculos/g_s3'), vinc({ sid: 's3', vence: Date.now() - 1000 }));
    await setDoc(doc(db, 'vinculos/g_s4'), vinc({ sid: 's4', uid: 'v2' }));
    await setDoc(doc(db, 'solicitudes/c1'), sol());
    await setDoc(doc(db, 'solicitudes/v1'), sol());
    await setDoc(doc(db, 'publicaciones/p1'), { uid: 'v1', titulo: 'Zapatillas', precio: 45000, disponibilidad: 'disponible', estado: 'nuevo', fotos: [], destacada: false, categoria: 'ropa', provincia: 'Tucumán' });
  });
});
const como = (uid) => env.authenticatedContext(uid).firestore();
const of = (db, id = 'g_s1', c = 'c1') => doc(db, `solicitudes/${c}/ofertas/${id}`);

test('el vendedor no puede escribir una oferta integrada directamente (ni con su vínculo válido)', async () => {
  const db = como('v1');
  await assertFails(setDoc(of(db), oferta()));
  await assertFails(setDoc(of(db), oferta({ precio: 1 })));
  await assertFails(setDoc(of(db, 'v1'), oferta()));                                                          // forma integrada en su propio id
  await assertFails(setDoc(of(db, 'v1'), { version: VER, producto: 'g-urbana-adidas', precio: 1, mensaje: '', creado: serverTimestamp() }));   // producto de Gestión como si fuera propio
  await assertFails(setDoc(of(db, 'g_v1'), { version: VER, producto: 'p1', precio: 1000, mensaje: '', creado: serverTimestamp() }));
});

test('cuenta de ofertas: escribe una oferta válida y la puede actualizar', async () => {
  const db = como(OF);
  await assertSucceeds(setDoc(of(db), oferta()));
  await assertSucceeds(setDoc(of(db), oferta({ mensaje: 'Actualizada', precio: 69000 })));
});

test('cuenta de ofertas: las reglas rechazan datos manipulados aunque vengan del servidor', async () => {
  const db = como(OF);
  await assertFails(setDoc(of(db), oferta({ vendedor: 'v2' })));                       // vendedor distinto al del vínculo
  await assertFails(setDoc(of(db), oferta({ sid: 's4' })));                            // id g_s1 con datos de otra tienda
  await assertFails(setDoc(of(db, 'g_s2'), oferta({ sid: 's2' })));                    // vínculo revocado
  await assertFails(setDoc(of(db, 'g_s3'), oferta({ sid: 's3' })));                    // vínculo vencido
  await assertFails(setDoc(of(db, 'g_s9'), oferta({ sid: 's9' })));                    // sin vínculo
  await assertFails(setDoc(of(db), oferta({ precio: 80001 })));                        // supera el presupuesto
  await assertFails(setDoc(of(db), oferta({ version: 'zzzzzzzzzzzz' })));              // otra versión
  await assertFails(setDoc(of(db), oferta({ categoria: 'tecnologia' })));
  await assertFails(setDoc(of(db), oferta({ provincia: 'Salta' })));
  await assertFails(setDoc(of(db), oferta({ costo: 30000 })));                         // campo extra (dato privado)
  await assertFails(setDoc(of(db), oferta({ creado: Timestamp.fromMillis(1) })));
  await assertFails(setDoc(of(db), oferta({ producto: 'p1' })));                       // tiene que ser un producto de Gestión
  await assertFails(setDoc(of(db), oferta({ recargo: 500 })));
  await assertFails(setDoc(of(db, 'v1'), oferta()));                                   // nunca en el id de un vendedor
  await assertFails(setDoc(of(db, 'g_s1', 'v1'), oferta()));                          // solicitud propia del vendedor
});

test('cuenta de ofertas: solicitud cerrada o vencida', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'solicitudes/c1'), sol({ estado: 'cerrada' })); });
  await assertFails(setDoc(of(como(OF)), oferta()));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'solicitudes/c1'), sol({ creado: Timestamp.fromMillis(Date.now() - 8 * DIA) })); });
  await assertFails(setDoc(of(como(OF)), oferta()));
});

test('cuenta de ofertas: permisos mínimos (no opera como cuenta normal ni toca otra cosa)', async () => {
  const db = como(OF);
  await assertSucceeds(getDoc(doc(db, 'vinculos/g_s1')));
  await assertFails(setDoc(doc(db, 'vinculos/g_s5'), vinc({ sid: 's5' })));
  await assertFails(updateDoc(doc(db, 'vinculos/g_s1'), { estado: 'revocado', motivo: 'x', cambio: 2 }));
  await assertFails(getDocs(query(collection(db, 'vinculos'), where('uid', '==', 'v1'), limit(5))));
  await assertFails(getDoc(doc(db, 'usuarios/v1')));
  await assertFails(setDoc(doc(db, `usuarios/${OF}`), { nombre: 'Robot', tipo: 'comercio' }));
  await assertFails(setDoc(doc(db, 'publicaciones/x'), { uid: OF, titulo: 'X', precio: 1, disponibilidad: 'disponible', estado: 'nuevo', fotos: [], destacada: false }));
  await assertFails(setDoc(doc(db, `solicitudes/${OF}`), sol({ creado: serverTimestamp() })));
  await assertFails(getDocs(query(collection(db, 'solicitudes/c1/ofertas'), limit(5))));
  await assertFails(setDoc(doc(db, 'vinculoPedidos/' + 'a'.repeat(64)), { v: 1 }));
  await assertFails(setDoc(doc(db, 'vinculoLimites/x'), { n: 1, desde: 1 }));
  await assertSucceeds(setDoc(of(db), oferta()));
  await assertFails(deleteDoc(of(db)));
});

test('el verificador de la fase 4.2 sigue sin poder escribir ofertas', async () => {
  await assertFails(setDoc(of(como(VERIF)), oferta()));
});

test('lecturas: el comprador ve todas sus ofertas; el vendedor la suya; nadie más', async () => {
  await assertSucceeds(setDoc(of(como(OF)), oferta()));
  await assertSucceeds(getDocs(query(collection(como('c1'), 'solicitudes/c1/ofertas'), where('version', '==', VER), limit(30))));
  await assertSucceeds(getDoc(of(como('c1'))));
  await assertSucceeds(getDoc(of(como('v1'))));
  await assertFails(getDoc(of(como('v2'))));
  await assertFails(getDocs(query(collection(como('v1'), 'solicitudes/c1/ofertas'), limit(30))));
  await assertFails(getDoc(of(env.unauthenticatedContext().firestore())));
});

test('vendedores independientes: su oferta sigue funcionando igual y convive con la integrada', async () => {
  await assertSucceeds(setDoc(of(como(OF)), oferta()));
  await assertSucceeds(setDoc(of(como('v1'), 'v1'), { version: VER, producto: 'p1', precio: 45000, mensaje: '', creado: serverTimestamp() }));
  const r = await getDocs(query(collection(como('c1'), 'solicitudes/c1/ofertas'), where('version', '==', VER), limit(30)));
  if (r.size !== 2) throw new Error('esperaba 2 ofertas, hay ' + r.size);
  await assertFails(setDoc(of(como('v1'), 'v1'), { version: VER, producto: 'p1', precio: 90000, mensaje: '', creado: serverTimestamp() }));   // presupuesto
});
