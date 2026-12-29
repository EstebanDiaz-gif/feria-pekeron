// BACKEND REAL: Firebase Authentication (correo y contraseña) + Firestore.
// Proyecto de Firebase PROPIO de la Feria: nunca el de Pekerón Gestión (`controlcompraventa`),
// que ya usa colecciones como users/, stores/ y productos/.
//
// Proyecto: feria-pekeron (Firestore en southamerica-east1). SDK 10.12.2, el mismo que usa Pekerón Gestión.
// Índices compuestos creados en la consola: publicaciones (disponibilidad, [tienda|localidad|categoria|provincia], creado desc).
import { palabras, prefijos, terminoServidor, idNuevo, slug as aSlug } from '../lib/util.js';
import { miniatura } from '../lib/fotos.js';
import { filtrar, ordenar } from './filtro.js';
import { limiteCatalogo, PAGINA } from './limites.js';
import { validarSolicitud, validarOferta, vigente, fecha, MAX_OFERTAS, MAX_OPORTUNIDADES } from './solicitudes.js';

const V = 'https://www.gstatic.com/firebasejs/10.12.2/';
let A, F, auth0, db;

export const modo = 'firebase';
let actual = null;
const oyentes = new Set();
const avisar = () => { for (const f of oyentes) f(actual); };

export async function iniciar(config) {
  const [app, a, f] = await Promise.all([
    import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-firestore.js'),
  ]);
  A = a; F = f;
  const ap = app.initializeApp(config);
  auth0 = a.getAuth(ap);
  db = f.getFirestore(ap);
  await new Promise((listo) => {
    let primera = true;
    a.onAuthStateChanged(auth0, async (u) => {
      MEMO.clear();   // fase 4.4: lo guardado de una cuenta no pasa a otra
      actual = u ? await perfilDe(u.uid) : null;
      if (primera) { primera = false; listo(); } else avisar();
    });
  });
}

async function perfilDe(uid) {
  const s = await F.getDoc(F.doc(db, 'usuarios', uid));
  if (s.exists()) return { uid, ...s.data() };
  // Cuenta sin perfil (por ejemplo, recién entró con Google): falta elegir tipo, WhatsApp y zona.
  const u = auth0 && auth0.currentUser;
  return { uid, nombre: (u && u.displayName) || '', tipo: 'particular', incompleto: true };
}

const msg = (e) => {
  const c = (e && e.code) || '';
  if (c.includes('email-already-in-use')) return 'Ya hay una cuenta con ese correo. Probá ingresar.';
  if (c.includes('invalid-email')) return 'El correo no es válido.';
  if (c.includes('weak-password')) return 'La contraseña tiene que tener al menos 6 caracteres.';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Correo o contraseña incorrectos.';
  if (c.includes('popup-closed-by-user') || c.includes('cancelled-popup-request')) return 'Se cerró la ventana de Google antes de terminar.';
  if (c.includes('unauthorized-domain')) return 'Falta autorizar este dominio para entrar con Google (Firebase → Authentication → Configuración).';
  if (c.includes('operation-not-allowed')) return 'El ingreso con Google todavía no está activado.';
  if (c.includes('account-exists-with-different-credential')) return 'Ya tenés cuenta con ese correo: ingresá con tu contraseña.';
  if (c.includes('too-many-requests')) return 'Demasiados intentos. Esperá unos minutos.';
  if (c.includes('permission-denied')) return 'No tenés permiso para hacer eso.';
  if (c.includes('unavailable') || c.includes('network')) return 'Sin conexión. Probá de nuevo.';
  return (e && e.message) || 'Ocurrió un error. Probá de nuevo.';
};
const seguro = (fn) => async (...x) => { try { return await fn(...x); } catch (e) { throw new Error(msg(e)); } };

export const auth = {
  actual: () => actual,
  alCambiar(f) { oyentes.add(f); return () => oyentes.delete(f); },
  registrar: seguro(async (d) => {
    const c = await A.createUserWithEmailAndPassword(auth0, d.email.trim(), d.clave);
    const p = {
      nombre: d.nombre.trim(), tipo: d.tipo === 'comercio' ? 'comercio' : 'particular',
      whatsapp: d.whatsapp || '', provincia: d.provincia || '', localidad: d.localidad || '', barrio: d.barrio || '',
      creado: Date.now(),
    };
    await F.setDoc(F.doc(db, 'usuarios', c.user.uid), p);
    actual = { uid: c.user.uid, ...p }; avisar();
    return actual;
  }),
  ingresar: seguro(async ({ email, clave }) => {
    const c = await A.signInWithEmailAndPassword(auth0, email.trim(), clave);
    actual = await perfilDe(c.user.uid); avisar();
    return actual;
  }),
  // Entrar con Google (ventana emergente; si el navegador la bloquea, redirige y vuelve).
  conGoogle: seguro(async () => {
    const prov = new A.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account' });
    let c;
    try { c = await A.signInWithPopup(auth0, prov); }
    catch (e) {
      if (/popup-blocked|operation-not-supported-in-this-environment/.test((e && e.code) || '')) { await A.signInWithRedirect(auth0, prov); return null; }
      throw e;
    }
    actual = await perfilDe(c.user.uid); avisar();
    return actual;
  }),
  recuperar: seguro(async (email) => { await A.sendPasswordResetEmail(auth0, email.trim()); }),
  salir: seguro(async () => { await A.signOut(auth0); actual = null; avisar(); }),
  // Token de la sesión para el servidor (fase 4.2: /api/vinculo). Se renueva solo si venció.
  token: async () => (auth0 && auth0.currentUser ? auth0.currentUser.getIdToken() : ''),
};

// ---------- Fase 4.4: memoria de consultas públicas ----------
// Lo público (publicaciones, tiendas, fundadores) se reutiliza unos minutos en vez de volver a leerse en cada
// pantalla; dos pedidos iguales al mismo tiempo comparten una sola consulta. Lo privado de la cuenta (favoritos,
// solicitudes, ofertas) no pasa por acá. Una escritura propia olvida lo guardado.
const MEMO = new Map(), TTL_PUBLICO = 3 * 60000;
function memo(clave, ttl, fn) {
  const x = MEMO.get(clave), ahora = Date.now();
  if (x && ahora - x.t < ttl) return x.p;
  const p = fn(); MEMO.set(clave, { t: ahora, p });
  p.catch(() => MEMO.delete(clave));
  if (MEMO.size > 300) MEMO.delete(MEMO.keys().next().value);
  return p;
}
export function olvidarConsultas() { MEMO.clear(); CAT = { t: 0, p: null, fallo: 0, fresco: true }; }
// Después de una escritura propia también se vuelve a pedir la copia compartida (la propia publicación tarda hasta 5 min en verse ahí).

export const guardarPerfil = seguro(async (cambios) => {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const { uid, incompleto, ...resto } = { ...actual, ...cambios };
  await F.setDoc(F.doc(db, 'usuarios', actual.uid), resto, { merge: true });
  actual = { uid: actual.uid, ...resto }; avisar();
  await copiarEnPublicaciones({ vendedorNombre: actual.nombre, whatsapp: actual.whatsapp });
  return actual;
});

async function copiarEnPublicaciones(campos) {
  const q = F.query(F.collection(db, 'publicaciones'), F.where('uid', '==', actual.uid));
  const s = await F.getDocs(q);
  let b = F.writeBatch(db), n = 0;
  for (const d of s.docs) {
    b.update(d.ref, campos);
    if (++n === 450) { await b.commit(); b = F.writeBatch(db); n = 0; }
  }
  if (n) await b.commit();
}

// ---------- Tiendas (documento = tiendas/{slug}) ----------
export const tienda = seguro(async (s) => {
  const d = await F.getDoc(F.doc(db, 'tiendas', s));
  return d.exists() ? { slug: s, ...d.data() } : null;
});
export const tiendaDeUsuario = seguro(async (uid) => {
  const s = await F.getDocs(F.query(F.collection(db, 'tiendas'), F.where('uid', '==', uid), F.limit(1)));
  return s.empty ? null : { slug: s.docs[0].id, ...s.docs[0].data() };
});
export const listarTiendas = seguro(async ({ localidad, limite } = {}) => {
  const max = !localidad && Number.isInteger(limite) && limite > 0 ? Math.min(limite, 200) : 200;
  const c = await catalogoCompartido();   // fase 4.5: de la copia compartida (sin portada; logo por enlace)
  if (c && Array.isArray(c.tiendas)) { const l = c.tiendas.slice(0, max); return localidad ? l.filter((t) => t.localidad === localidad) : l; }
  // La lista más grande ya pedida sirve también para las más chicas (no se vuelve a leer).
  const grande = MEMO.get('tiendas|200');
  const s = await (grande && Date.now() - grande.t < TTL_PUBLICO ? grande.p
    : memo('tiendas|' + max, TTL_PUBLICO, () => F.getDocs(F.query(F.collection(db, 'tiendas'), F.orderBy('actualizado', 'desc'), F.limit(max)))));
  const l = s.docs.slice(0, max).map((d) => ({ slug: d.id, ...d.data() }));
  return localidad ? l.filter((t) => t.localidad === localidad) : l;
});
export const guardarTienda = seguro(async (d) => {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const previa = await tiendaDeUsuario(actual.uid);
  const s = previa ? previa.slug : aSlug(d.nombre);
  if (!s || s.length < 3) throw new Error('El nombre de la tienda es muy corto.');
  const ref = F.doc(db, 'tiendas', s);
  const base = { ...d, uid: actual.uid, actualizado: Date.now() };
  await F.runTransaction(db, async (tx) => {
    const x = await tx.get(ref);
    if (x.exists() && x.data().uid !== actual.uid) throw new Error('Ya hay una tienda con ese nombre. Probá con otro.');
    tx.set(ref, x.exists() ? base : { ...base, creado: Date.now() }, { merge: true });
  });
  await copiarEnPublicaciones({ tienda: s, tiendaNombre: d.nombre });
  return { slug: s, ...(previa || {}), ...base };
});

// ---------- Publicaciones ----------
export const publicacion = seguro(async (id) => {
  const d = await memo('pub|' + id, TTL_PUBLICO, () => F.getDoc(F.doc(db, 'publicaciones', id)));
  return d.exists() ? { id, ...d.data() } : null;
});
// Varias publicaciones por id (favoritos, ofertas), en paralelo y con la misma memoria que publicacion(): una
// consulta "documentId in" no sirve acá porque las reglas no la pueden autorizar (podría incluir pausadas ajenas).
export const publicacionesPorId = seguro(async (ids) => {
  let u = [...new Set(ids.filter((x) => x && !String(x).startsWith('g-')))];
  const out = new Map();
  // Fase 4.5: las disponibles salen de la copia compartida (0 lecturas); solo se leen las que no están ahí
  // (pausadas, vendidas o borradas: la campanita necesita saber si se vendió).
  const c = u.length ? await catalogoCompartido() : null;
  if (c) { const m = new Map(c.publicaciones.map((p) => [p.id, p])); for (const id of u) if (m.has(id)) out.set(id, m.get(id)); u = u.filter((id) => !out.has(id)); }
  const r = await Promise.all(u.map((id) => publicacion(id).catch(() => null)));
  r.forEach((p, i) => { if (p) out.set(u[i], p); });
  return out;
});
// Fase 4.4: las fotos completas van en fotosPub/{id}; la publicación lleva solo una miniatura (nfotos = cuántas
// hay). Las publicaciones viejas (sin nfotos) siguen con sus fotos adentro.
export const fotosDe = seguro(async (p) => {
  if (!p || !p.nfotos) return (p && p.fotos) || [];
  const d = await memo('fotos|' + p.id + '|' + (p.actualizado || 0), 10 * 60000, () => F.getDoc(F.doc(db, 'fotosPub', p.id)));
  return d.exists() ? d.data().fotos || [] : p.fotos || [];
});

// Consulta en el servidor: disponibles + UN filtro (tienda, localidad, categoría o provincia), ordenadas por fecha.
// Cada combinación tiene su índice compuesto (disponibilidad, campo, creado desc). El resto de los filtros y el orden
// por precio se aplican en el celular.
// Fase 4.4:
//   - Páginas de PAGINA (48) con "Ver más" (f.pagina / cursor): antes se leían 300 documentos por búsqueda.
//   - Búsqueda de texto en el servidor por prefijos de palabra (campo `pre`, índice disponibilidad + pre + creado):
//     lee solo lo que coincide. Si el índice todavía no existe, se usa el método anterior (300 más recientes).
//   - Memoria de 3 minutos por consulta y una sola consulta para pedidos iguales simultáneos.
let sinIndiceTexto = false;
async function consultaPub(w, lim, cursor) {
  const c = [F.collection(db, 'publicaciones'), ...w, F.orderBy('creado', 'desc')];
  if (cursor) c.push(F.startAfter(cursor));
  c.push(F.limit(lim));
  return F.getDocs(F.query(...c));
}
// Fase 4.5: copia compartida del catálogo público (/api/catalogo, en Cloudflare). Todas las listas públicas salen de un
// solo JSON que comparten todos los visitantes: 0 lecturas de Firestore por pantalla. Si no está disponible (o tiene más
// de 1000 publicaciones y no alcanza), se consulta Firestore como antes. Solo información pública.
let CAT = { t: 0, p: null, fallo: 0, fresco: false };
async function catalogoCompartido() {
  const ahora = Date.now();
  if (CAT.p && ahora - CAT.t < TTL_PUBLICO) return CAT.p;
  if (ahora - CAT.fallo < 5 * 60000 || typeof fetch !== 'function') return null;
  const fresco = CAT.fresco;
  const p = fetch(fresco ? '/api/catalogo?fresco=1' : '/api/catalogo', fresco ? { cache: 'no-store' } : undefined).then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.v === 1 && d.completo && Array.isArray(d.publicaciones) ? d : null))
    .catch(() => null).then((d) => { if (!d) { CAT = { t: 0, p: null, fallo: Date.now() }; } return d; });
  CAT = { t: ahora, p, fallo: 0 };
  return p;
}
export const listar = seguro(async (f = {}) => {
  if (!f.uid && !f.incluirOcultas) {
    const c = await catalogoCompartido();
    if (c) {
      let l = ordenar(filtrar(c.publicaciones, f), f.orden), mas = false;
      if (f.paginar) { const n = f.pagina || 0; mas = (n + 1) * PAGINA < l.length; l = l.slice(n * PAGINA, (n + 1) * PAGINA); }
      if (f.limite) l = l.slice(0, f.limite);
      Object.defineProperty(l, 'mas', { value: mas, enumerable: false });
      Object.defineProperty(l, 'cursor', { value: null, enumerable: false });
      return l;
    }
  }
  if (f.uid) {
    // Mis publicaciones: todas (incluye pausadas y vendidas). Solo filtra por dueño: no necesita índice.
    const s = await memo('mias|' + f.uid, 30000, () => F.getDocs(F.query(F.collection(db, 'publicaciones'), F.where('uid', '==', f.uid))));
    let l = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!f.incluirOcultas) l = l.filter((p) => p.disponibilidad === 'disponible');
    l = ordenar(filtrar(l, { ...f, uid: undefined }), f.orden);
    return f.limite ? l.slice(0, f.limite) : l;
  }
  const w = [F.where('disponibilidad', '==', 'disponible')];
  const campo = ['tienda', 'localidad', 'categoria', 'provincia'].find((k) => f[k]);
  let s, lim, porTexto = false;
  if (f.soloDestacadas && !campo && !f.q && !f.sub && !f.estado && (!f.orden || f.orden === 'recientes')) {
    try {
      s = await memo('dest|' + (f.limite || 30), TTL_PUBLICO, () => F.getDocs(F.query(F.collection(db, 'publicaciones'), ...w, F.where('destacada', '==', true),
        F.orderBy('creado', 'desc'), F.limit(Math.min(f.limite || 30, 300)))));
    } catch (e) { if (!/precondition|índice|index/i.test(e.message)) throw e; console.warn('Falta índice para destacados; ver ROADMAP.md'); }
  }
  const termino = f.q ? terminoServidor(f.q) : '';
  if (!s && termino && !sinIndiceTexto) {
    lim = PAGINA;
    try {
      s = await memo(`q|${termino}|${f.pagina || 0}|${f.cursor || ''}`, TTL_PUBLICO, () => consultaPub([...w, F.where('pre', 'array-contains', termino)], lim, f.cursor));
      porTexto = true;
    } catch (e) { if (!/precondition|índice|index/i.test(e.message)) throw e; sinIndiceTexto = true; console.warn('Falta el índice de búsqueda (pre); ver docs/FASE-4-4'); }
  }
  if (!s) {
    if (campo) w.push(F.where(campo, '==', f[campo]));
    // Sin filtros del celular y con límite chico, alcanza con ese límite; si no, una página (o 300 sin paginar
    // para quien no pide páginas, como hasta la fase 4.3).
    lim = f.paginar ? PAGINA : limiteCatalogo(f, campo);
    const grande = !f.paginar && MEMO.get(`base|${campo}|${f[campo] || ''}|300|`);
    s = await (grande && Date.now() - grande.t < TTL_PUBLICO ? grande.p
      : memo(`base|${campo}|${f[campo] || ''}|${lim}|${f.cursor || ''}`, TTL_PUBLICO, () => consultaPub(w, lim, f.cursor)));
  }
  const docs = s.docs;
  const ultimo = docs.length ? docs[docs.length - 1] : null;
  let l = ordenar(filtrar(docs.map((d) => ({ id: d.id, ...d.data() })), f), f.orden);
  if (f.limite) l = l.slice(0, f.limite);
  // Para "Ver más": hay más si la página vino llena.
  Object.defineProperty(l, 'mas', { value: !!(lim && docs.length >= lim && (f.paginar || porTexto)), enumerable: false });
  Object.defineProperty(l, 'cursor', { value: ultimo ? (ultimo.data().creado ?? null) : null, enumerable: false });
  return l;
});

export const guardarPublicacion = seguro(async (d) => {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const id = d.id || idNuevo();
  const ref = F.doc(db, 'publicaciones', id);
  const t = await tiendaDeUsuario(actual.uid);
  const pal = palabras(d.titulo, d.descripcion, d.subcategoria);
  // Fase 4.4: la publicación guarda una miniatura; las fotos completas van en fotosPub/{id} (misma escritura).
  const completas = (d.fotos || []).filter(Boolean);
  const mini = completas.length ? await miniatura(completas[0]) : '';
  const datos = {
    ...d, uid: actual.uid,
    vendedorNombre: actual.nombre, whatsapp: actual.whatsapp,
    tienda: t ? t.slug : '', tiendaNombre: t ? t.nombre : '',
    palabras: pal, pre: prefijos(pal),
    fotos: mini ? [mini] : completas.slice(0, 1), nfotos: completas.length,
    actualizado: Date.now(),
  };
  delete datos.id;
  const b = F.writeBatch(db);
  if (d.id) b.update(ref, datos);
  else b.set(ref, { ...datos, destacada: false, creado: Date.now() });
  b.set(F.doc(db, 'fotosPub', id), { uid: actual.uid, fotos: completas });
  await b.commit();
  olvidarConsultas();
  return id;
});

// Fase 4.5: aviso público de baja (bajas/{id}) para que la copia compartida del catálogo saque enseguida lo pausado,
// vendido, oculto o borrado. Si falla (por ejemplo, reglas todavía sin publicar) no frena nada: la copia lo corrige en
// su próxima lectura completa.
const avisarBaja = (id) => F.setDoc(F.doc(db, 'bajas', id), { at: Date.now(), uid: actual ? actual.uid : '' }).catch(() => {});
export const cambiarDisponibilidad = seguro(async (id, disponibilidad) => {
  await F.updateDoc(F.doc(db, 'publicaciones', id), { disponibilidad, actualizado: Date.now() });
  if (disponibilidad !== 'disponible') await avisarBaja(id);
  olvidarConsultas();
});
export const borrarPublicacion = seguro(async (id) => {
  await avisarBaja(id);   // antes de borrar: las reglas comprueban que la publicación sea de quien avisa
  const b = F.writeBatch(db);
  b.delete(F.doc(db, 'fotosPub', id)); b.delete(F.doc(db, 'publicaciones', id));
  await b.commit(); olvidarConsultas();
});

// ---------- Consultas (toques en "Consultar por WhatsApp") ----------
// Se guarda que alguien consultó (y su uid si está logueado), nunca su número ni el mensaje.
export async function registrarConsulta(p) {
  if (!actual || !p || !p.id || String(p.id).startsWith('g-') || !p.uid || p.uid === actual.uid) return;
  const d = { pub: p.id, vendedor: p.uid, titulo: String(p.titulo || '').slice(0, 80), at: F.serverTimestamp(), uid: actual.uid };
  try { await F.addDoc(F.collection(db, 'consultas'), d); } catch (e) { console.warn('consulta', e); }
  if (actual) {
    try {
      await F.setDoc(F.doc(db, 'usuarios', actual.uid, 'consultados', p.id),
        { titulo: p.titulo || '', precio: p.precio || 0, at: Date.now() });
    } catch (e) { console.warn('consultado', e); }
  }
}

// Para el vendedor: { [idPublicacion]: { total, nuevas, ultima } }. "Nuevas" = después de la última vez
// que respondió "¿Ya lo vendiste?" (campo `revisado` de la publicación).
export const consultasRecibidas = seguro(async () => {
  if (!actual) return {};
  // Fase 4.4: las 200 más recientes (índice vendedor + at), compartidas 1 minuto entre el panel y la campanita.
  // Antes se leían TODAS las consultas de la historia del vendedor en cada refresco. Sin el índice, como antes.
  const uid = actual.uid;
  // Fase 4.5: se guardan en el dispositivo (solo pub y fecha, por cuenta) y después se leen solo las NUEVAS (at > última),
  // con el mismo índice. Cada 24 h se vuelve a leer todo (por si el vendedor borró consultas desde otro dispositivo).
  const LS = 'feria.consultas.v1.' + uid;
  const lista = await memo('consultas|' + uid, 60000, async () => {
    const g = leerLS(LS), ahora = Date.now();
    const usar = g && Array.isArray(g.l) && ahora - (g.todo || 0) < 86400000;
    const desde = usar ? Math.max(0, ...g.l.map((x) => x[1])) : 0;
    let s;
    try {
      const w = [F.where('vendedor', '==', uid)];
      if (desde) w.push(F.where('at', '>', F.Timestamp.fromMillis(desde)));
      s = await F.getDocs(F.query(F.collection(db, 'consultas'), ...w, F.orderBy('at', 'desc'), F.limit(200)));
    } catch (e) { if (!/precondition|index/i.test((e && (e.code || e.message)) || '')) throw e; s = await F.getDocs(F.query(F.collection(db, 'consultas'), F.where('vendedor', '==', uid))); }
    const nuevas = s.docs.map((d) => { const x = d.data(); return [String(x.pub || ''), x.at && x.at.toMillis ? x.at.toMillis() : 0, d.id]; });
    const vistas = new Set(nuevas.map((x) => x[2]));
    const l = [...nuevas, ...(usar ? g.l.filter((x) => !vistas.has(x[2])) : [])].sort((a, b) => b[1] - a[1]).slice(0, 200);
    ponerLS(LS, { l, todo: usar ? g.todo : ahora });
    return l;
  });
  const r = {};
  for (const [pub, t] of lista) {
    const a = r[pub] || (r[pub] = { total: 0, fechas: [] });
    a.total++; a.fechas.push(t);
  }
  return r;
});

export const marcarRevisado = seguro(async (id) => {
  await F.updateDoc(F.doc(db, 'publicaciones', id), { revisado: Date.now() });
});

// ---------- Comprador: favoritos y consultados (en la cuenta, sincronizados entre dispositivos) ----------
export const favoritos = seguro(async () => {
  if (!actual) return [];
  const s = await F.getDocs(F.collection(db, 'usuarios', actual.uid, 'favoritos'));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
});
export const ponerFavorito = seguro(async (p, si) => {
  if (!actual) throw new Error('Ingresá para guardar favoritos en tu cuenta.');
  const ref = F.doc(db, 'usuarios', actual.uid, 'favoritos', p.id);
  if (si) await F.setDoc(ref, { titulo: p.titulo || '', precio: p.precio || 0, at: Date.now() });
  else await F.deleteDoc(ref);
});
export const consultados = seguro(async () => {
  if (!actual) return [];
  const s = await F.getDocs(F.collection(db, 'usuarios', actual.uid, 'consultados'));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
});

// ---------- Vendedores Fundadores (los primeros N que se registran) ----------
// fundadores/{uid} = { n, at } y contadores/fundadores = { n }. Se crean juntos en una transacción y las reglas
// exigen que el número sea el siguiente del contador y no pase del cupo: nadie puede saltearse la fila ni
// ponerse la insignia a mano.
// Fase 4.4: la lista de fundadores (hasta 100 documentos) se guarda 6 horas en el dispositivo: antes se leía
// entera cada vez que se abría la app. Es pública (solo uid y número).
const FUND_LS = 'feria.fundadores.v1', FUND_TTL = 6 * 3600000;
const leerLS = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const ponerLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* nada */ } };
export const fundadores = seguro(async () => {
  const g = leerLS(FUND_LS);
  if (g && Date.now() - g.t < FUND_TTL && Array.isArray(g.l)) return new Map(g.l);
  const c = await catalogoCompartido();   // fase 4.5: vienen en la copia compartida
  if (c && Array.isArray(c.fundadores)) { ponerLS(FUND_LS, { t: Date.now(), l: c.fundadores, c: g && g.c }); return new Map(c.fundadores); }
  const s = await F.getDocs(F.collection(db, 'fundadores'));
  const m = new Map(); for (const d of s.docs) m.set(d.id, d.data().n);
  ponerLS(FUND_LS, { t: Date.now(), l: [...m], c: g && g.c });
  return m;
});
export const cupoFundadores = seguro(async () => {
  const g = leerLS(FUND_LS);
  if (g && Date.now() - g.t < FUND_TTL && typeof g.c === 'number') return g.c;
  const s = await F.getDoc(F.doc(db, 'contadores', 'fundadores'));
  const n = s.exists() ? (s.data().n || 0) : 0;
  const x = leerLS(FUND_LS); if (x) ponerLS(FUND_LS, { ...x, c: n });
  return n;
});
export const reclamarFundador = seguro(async (cupo, pub = '') => {
  if (!actual) return null;
  const refC = F.doc(db, 'contadores', 'fundadores'); const refU = F.doc(db, 'fundadores', actual.uid);
  return F.runTransaction(db, async (tx) => {
    const [c, u] = await Promise.all([tx.get(refC), tx.get(refU)]);
    if (u.exists()) return u.data().n;
    const usados = c.exists() ? (c.data().n || 0) : 0;
    if (usados >= cupo) return null;
    const n = usados + 1;
    tx.set(refU, { n, at: F.serverTimestamp(), pub });
    tx.set(refC, { n });
    try { localStorage.removeItem(FUND_LS); } catch { /* nada */ }
    return n;
  });
});

// ---------- Solicitudes de compra (una activa por comprador; sin datos personales) ----------
const cuentaRequerida = () => {
  if (!actual || actual.incompleto) throw new Error('Completá tu cuenta para continuar.');
  return actual.uid;
};
const solicitudRef = (uid) => F.doc(db, 'solicitudes', uid);
const mapSolicitud = (doc) => doc.exists() ? { ...doc.data(), comprador: doc.id, creado: fecha(doc.data()) } : null;
export const miSolicitud = seguro(async () => mapSolicitud(await F.getDoc(solicitudRef(cuentaRequerida()))));
export const nuevaSolicitud = seguro(async (d) => {
  const uid = cuentaRequerida(), datos = validarSolicitud(d), ref = solicitudRef(uid), version = idNuevo();
  await F.runTransaction(db, async tx => {
    const anterior = mapSolicitud(await tx.get(ref));
    if (vigente(anterior)) throw new Error('Cerrá tu solicitud anterior antes de publicar otra.');
    if (anterior && Date.now() - anterior.creado < 60000) throw new Error('Esperá un minuto entre solicitudes.');
    tx.set(ref, { ...datos, version, estado: 'abierta', creado: F.serverTimestamp() });
  });
  return version;
});
export const cerrarSolicitud = seguro(async (version) => {
  const ref = solicitudRef(cuentaRequerida());
  await F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists() || s.data().version !== version || s.data().estado !== 'abierta') throw new Error('La solicitud cambió. Actualizá la pantalla.');
    tx.update(ref, { estado: 'cerrada' });
  });
});
export const oportunidades = seguro(async (canal) => {
  const uid = cuentaRequerida();
  const q = F.query(F.collection(db, 'solicitudes'), F.where('canal', '==', canal),
    F.where('estado', '==', 'abierta'), F.orderBy('creado', 'desc'), F.limit(MAX_OPORTUNIDADES));
  const r = await F.getDocs(q);
  return r.docs.map(mapSolicitud).filter(s => s.comprador !== uid && vigente(s));
});
export const enviarOferta = seguro(async (comprador, version, d) => {
  const uid = cuentaRequerida();
  if (comprador === uid) throw new Error('No podés responder a tu propia solicitud.');
  const ref = solicitudRef(comprador), ofertaRef = F.doc(ref, 'ofertas', uid);
  await F.runTransaction(db, async tx => {
    const sol = mapSolicitud(await tx.get(ref));
    const pDoc = await tx.get(F.doc(db, 'publicaciones', d.producto));
    const p = pDoc.exists() ? { ...pDoc.data(), id: pDoc.id } : null;
    if (!sol || sol.version !== version || !p || p.uid !== uid) throw new Error('La solicitud o tu producto ya no están disponibles.');
    const datos = validarOferta(d, sol, p);
    tx.set(ofertaRef, { ...datos, creado: F.serverTimestamp() });
  });
});
// Fase 4.4: de a MAX_OFERTAS (30), ordenadas por id; `despues` = id de la última recibida para pedir la siguiente
// tanda ("Ver más ofertas"). Antes, con más de 30 ofertas, las demás no se veían nunca.
export const misOfertasRecibidas = seguro(async (version, despues = '') => {
  const ref = solicitudRef(cuentaRequerida());
  const c = [F.collection(ref, 'ofertas'), F.where('version', '==', version), F.orderBy(F.documentId())];
  if (despues) c.push(F.startAfter(despues));
  const q = F.query(...c, F.limit(MAX_OFERTAS));
  // Fase 4.4: la campanita y "Lo que necesito" comparten la misma lectura durante 1 minuto.
  const r = await memo(`ofrec|${actual.uid}|${version}|${despues}`, 60000, () => F.getDocs(q));
  // ofertas/{uid} (vendedor independiente) u ofertas/g_{sid} (producto de Gestión, trae su propio campo vendedor).
  const l = r.docs.map(x => ({ ...x.data(), id: x.id, vendedor: x.data().vendedor || x.id, creado: fecha(x.data()) })).sort((a,b) => a.precio-b.precio);
  Object.defineProperty(l, 'mas', { value: r.docs.length >= MAX_OFERTAS, enumerable: false });
  Object.defineProperty(l, 'ultimo', { value: r.docs.length ? r.docs[r.docs.length - 1].id : '', enumerable: false });
  return l;
});

// ---------- Fase 4.5: denuncias y administración ----------
// Los permisos los deciden las reglas (admins/{uid} se crea a mano en la consola): la interfaz solo muestra el panel
// a quien las reglas dejan leer su marca. Los números salen de conteos del servidor (1 lectura cada 1000 documentos),
// nunca de bajar colecciones enteras, y no hay conexiones en tiempo real.
let ADMIN = null;   // { uid, si }
export const esAdmin = async () => {
  if (!actual) return false;
  if (ADMIN && ADMIN.uid === actual.uid) return ADMIN.si;
  let si = false;
  try { si = (await F.getDoc(F.doc(db, 'admins', actual.uid))).exists(); } catch { si = false; }   // reglas sin publicar: no es admin
  ADMIN = { uid: actual.uid, si };
  return si;
};
export const denunciar = seguro(async (pubId, motivo, detalle = '') => {
  if (!actual) throw new Error('Ingresá para denunciar una publicación.');
  await F.setDoc(F.doc(db, 'denuncias', pubId + '_' + actual.uid), { pub: pubId, motivo, detalle: String(detalle).slice(0, 300), uid: actual.uid, at: F.serverTimestamp() });
});
const contar = async (q) => { try { return (await F.getCountFromServer(q)).data().count; } catch { return null; } };
export const resumenAdmin = seguro(async () => {
  const C = (n) => F.collection(db, n), Q = F.query, W = F.where, hace = (d) => Date.now() - d * 86400000;
  const [usuarios, comercios, pubs, disponibles, solicitudes, ofertas, denuncias, tiendas, u7, u30, p7, p30] = await Promise.all([
    contar(C('usuarios')), contar(Q(C('usuarios'), W('tipo', '==', 'comercio'))), contar(C('publicaciones')),
    contar(Q(C('publicaciones'), W('disponibilidad', '==', 'disponible'))), contar(Q(C('solicitudes'), W('estado', '==', 'abierta'))),
    contar(F.collectionGroup(db, 'ofertas')), contar(C('denuncias')), contar(C('tiendas')),
    contar(Q(C('usuarios'), W('creado', '>=', hace(7)))), contar(Q(C('usuarios'), W('creado', '>=', hace(30)))),
    contar(Q(C('publicaciones'), W('creado', '>=', hace(7)))), contar(Q(C('publicaciones'), W('creado', '>=', hace(30)))),
  ]);
  return { usuarios, comercios, pubs, disponibles, solicitudes, ofertas, denuncias, tiendas, u7, u30, p7, p30 };
});
export const denunciasAdmin = seguro(async () => {
  const s = await F.getDocs(F.query(F.collection(db, 'denuncias'), F.orderBy('at', 'desc'), F.limit(50)));
  return s.docs.map((d) => { const x = d.data(); return { id: d.id, ...x, at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }; });
});
export const descartarDenuncia = seguro(async (id) => { await F.deleteDoc(F.doc(db, 'denuncias', id)); });
export const moderar = seguro(async (id, { oculta, destacada } = {}) => {
  const c = { moderado: Date.now(), actualizado: Date.now() };
  if (oculta !== undefined) { c.oculta = !!oculta; c.disponibilidad = oculta ? 'pausada' : 'disponible'; }
  if (destacada !== undefined) c.destacada = !!destacada;
  await F.updateDoc(F.doc(db, 'publicaciones', id), c);
  if (oculta) await avisarBaja(id);
  olvidarConsultas();
});
export const destacadasAdmin = seguro(async () => {
  const s = await F.getDocs(F.query(F.collection(db, 'publicaciones'), F.where('destacada', '==', true), F.limit(50)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
});
export const suspender = seguro(async (uid, motivo) => {
  await F.setDoc(F.doc(db, 'suspendidos', uid), { motivo: String(motivo || '').slice(0, 200), at: F.serverTimestamp(), por: actual.uid });
});
export const reactivar = seguro(async (uid) => { await F.deleteDoc(F.doc(db, 'suspendidos', uid)); });
export const suspendidosAdmin = seguro(async () => {
  const s = await F.getDocs(F.query(F.collection(db, 'suspendidos'), F.limit(100)));
  return s.docs.map((d) => { const x = d.data(); return { uid: d.id, motivo: x.motivo || '', at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }; });
});
export const fundadoresAdmin = seguro(async () => {
  const s = await F.getDocs(F.query(F.collection(db, 'fundadores'), F.orderBy('n'), F.limit(100)));
  return s.docs.map((d) => ({ uid: d.id, ...d.data(), at: d.data().at && d.data().at.toMillis ? d.data().at.toMillis() : 0 }));
});
export const anunciosAdmin = seguro(async () => { const s = await F.getDoc(F.doc(db, 'config', 'anuncios')); return s.exists() ? (s.data().lista || []) : null; });
export const guardarAnuncios = seguro(async (lista) => { await F.setDoc(F.doc(db, 'config', 'anuncios'), { lista: lista.slice(0, 5), at: Date.now() }); try { localStorage.removeItem('feria.anuncios.v1'); } catch { /* nada */ } });
// Novedades públicas del panel (config/anuncios): guardadas 6 h en el dispositivo para no leer en cada pantalla.
const ANU_LS = 'feria.anuncios.v1';
export const anunciosPublicos = async () => {
  const g = leerLS(ANU_LS);
  if (g && Date.now() - g.t < 6 * 3600000) return g.l;
  let l = [];
  try { const s = await F.getDoc(F.doc(db, 'config', 'anuncios')); l = s.exists() ? (s.data().lista || []).map((a) => ({ ...a, at: s.data().at })) : []; } catch { l = []; }
  ponerLS(ANU_LS, { t: Date.now(), l });
  return l;
};
