// Solo emulador local con proyecto ficticio. No requiere cuenta Firebase.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, getDocs, collection, query, where, limit, orderBy,
  serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
  throw new Error('Por seguridad, iniciar solo con npm --prefix security test (emulador en 127.0.0.1:8080).');
}
const env = await initializeTestEnvironment({
  projectId: 'demo-ronda',
  firestore: { host: '127.0.0.1', port: 8080,
    rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});
const perfil = (nombre, tipo = 'particular') => ({ nombre, tipo });
const producto = uid => ({ uid, titulo: 'Zapatillas blancas', estado: 'nuevo', precio: 45000,
  destacada: false, disponibilidad: 'disponible', fotos: [], provincia: 'Tucumán',
  localidad: 'San Miguel de Tucumán', categoria: 'ropa', stock: 1, variantes: { talles: ['39'] } });
const solicitud = (extra = {}) => ({ titulo: 'Zapatillas blancas', detalle: '', provincia: 'Tucumán',
  localidad: 'San Miguel de Tucumán', categoria: 'ropa', talle: '39', presupuesto: 50000,
  paraHoy: true, canal: 'tucuman|san miguel de tucuman|ropa', version: 'abc123def456',
  estado: 'abierta', creado: serverTimestamp(), ...extra });
const oferta = (extra = {}) => ({ version: 'abc123def456', producto: 'zapato', precio: 45000,
  mensaje: 'Tengo stock', creado: serverTimestamp(), ...extra });
let total = 0;
async function prueba(nombre, prom, sePermite = true) {
  await (sePermite ? assertSucceeds(prom) : assertFails(prom));
  console.log('OK ' + nombre); total++;
}
try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await Promise.all([
      setDoc(doc(db, 'usuarios/comprador'), perfil('Comprador')),
      setDoc(doc(db, 'usuarios/vendedor'), perfil('Vendedor', 'comercio')),
      setDoc(doc(db, 'usuarios/otro'), perfil('Otro')),
      setDoc(doc(db, 'usuarios/vencido'), perfil('Vencido')),
      setDoc(doc(db, 'publicaciones/zapato'), producto('vendedor')),
      setDoc(doc(db, 'publicaciones/propio'), producto('comprador')),
      setDoc(doc(db, 'publicaciones/pausado'), { ...producto('vendedor'), disponibilidad: 'pausada' }),
      setDoc(doc(db, 'solicitudes/vencido'), solicitud({ creado: Timestamp.fromMillis(Date.now() - 2 * 86400000) })),
    ]);
  });
  const b = env.authenticatedContext('comprador').firestore();
  const v = env.authenticatedContext('vendedor').firestore();
  const o = env.authenticatedContext('otro').firestore();
  const a = env.unauthenticatedContext().firestore();
  const sinPerfil = env.authenticatedContext('sin-perfil').firestore();
  const s = db => doc(db, 'solicitudes/comprador');
  const of = db => doc(db, 'solicitudes/comprador/ofertas/vendedor');
  await prueba('perfil propio', getDoc(doc(b, 'usuarios/comprador')));
  await prueba('perfil ajeno', getDoc(doc(v, 'usuarios/comprador')), false);
  await prueba('producto propio sin destacado ilegal', setDoc(doc(v, 'publicaciones/nuevo'), producto('vendedor')));
  await prueba('vendedor no se puede auto-destacar', updateDoc(doc(v, 'publicaciones/zapato'), { destacada: true }), false);
  await prueba('tercero no modifica producto', updateDoc(doc(o, 'publicaciones/zapato'), { precio: 1 }), false);
  await prueba('consulta anónima denegada', setDoc(doc(a, 'consultas/c1'), {
    vendedor: 'vendedor', pub: 'zapato', titulo: 'Zapatillas blancas', uid: 'anon', at: serverTimestamp(),
  }), false);
  const falsoFundador = writeBatch(b);
  falsoFundador.set(doc(b, 'fundadores/comprador'), { n: 1, at: serverTimestamp(), pub: '' });
  falsoFundador.set(doc(b, 'contadores/fundadores'), { n: 1 });
  await prueba('comprador no reclama fundador sin publicación/comercio', falsoFundador.commit(), false);
  await prueba('solicitud con campo privado', setDoc(s(b), solicitud({ telefono: 'inventado' })), false);
  await prueba('solicitud sin perfil', setDoc(doc(sinPerfil, 'solicitudes/sin-perfil'), solicitud()), false);
  await prueba('crear solicitud propia', setDoc(s(b), solicitud()));
  await prueba('crear/reemplazar solicitud ajena', setDoc(s(v), solicitud()), false);
  await prueba('no reemplazar solicitud vigente', setDoc(s(b), solicitud({ version: 'xyz123abc456' })), false);
  await prueba('consulta anónima de solicitud', getDoc(s(a)), false);
  const oportunidades = db => query(collection(db, 'solicitudes'), where('canal', '==', solicitud().canal),
    where('estado', '==', 'abierta'), orderBy('creado', 'desc'), limit(20));
  const lista = await assertSucceeds(getDocs(oportunidades(v)));
  assert.ok(lista.docs.some(d => d.id === 'comprador'));
  total++; console.log('OK oportunidades acotadas y visibles al vendedor');
  await prueba('consulta de oportunidades sin perfil', getDocs(oportunidades(sinPerfil)), false);
  await prueba('lista sin límite', getDocs(query(collection(v, 'solicitudes'), where('estado', '==', 'abierta'))), false);
  await prueba('lista con exceso de límite', getDocs(query(collection(v, 'solicitudes'), where('estado', '==', 'abierta'), limit(21))), false);
  await prueba('oferta de producto de otro usuario', setDoc(of(v), oferta({ producto: 'propio' })), false);
  await prueba('oferta de producto pausado', setDoc(of(v), oferta({ producto: 'pausado' })), false);
  await prueba('oferta con sobreprecio', setDoc(of(v), oferta({ precio: 51000 })), false);
  await prueba('oferta con versión anterior', setDoc(of(v), oferta({ version: 'xyz123abc456' })), false);
  await prueba('autoferta', setDoc(doc(b, 'solicitudes/comprador/ofertas/comprador'), oferta({ producto: 'propio' })), false);
  await prueba('oferta a solicitud vencida', setDoc(doc(v, 'solicitudes/vencido/ofertas/vendedor'), oferta()), false);
  await prueba('oferta válida', setDoc(of(v), oferta()));
  await prueba('comprador lee oferta', getDoc(of(b)));
  await prueba('vendedor lee su propia oferta', getDoc(of(v)));
  await prueba('tercero no lee oferta', getDoc(of(o)), false);
  await prueba('comprador lista sus ofertas', getDocs(query(collection(b, 'solicitudes/comprador/ofertas'),
    where('version', '==', solicitud().version), limit(30))));
  await prueba('vendedor no lista ofertas ajenas', getDocs(query(collection(v, 'solicitudes/comprador/ofertas'), limit(30))), false);
  await prueba('tercero no cierra solicitud', updateDoc(s(o), { estado: 'cerrada' }), false);
  await prueba('comprador no altera precio al cerrar', updateDoc(s(b), { estado: 'cerrada', presupuesto: 1 }), false);
  await prueba('comprador cierra solicitud', updateDoc(s(b), { estado: 'cerrada' }));
  await prueba('no se acepta oferta tras cerrar', setDoc(of(v), oferta({ precio: 40000 })), false);
  await prueba('no se repite solicitud antes de un minuto', setDoc(s(b), solicitud({ version: 'xyz123abc456' })), false);
  console.log(total + ' verificaciones de reglas superadas.');
} finally {
  await env.cleanup();
}
