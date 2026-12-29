// MODO PRUEBA LOCAL
// Guarda todo en el navegador (IndexedDB). No hay cuentas ni contraseñas: un "perfil de prueba"
// existe solo en este dispositivo y nadie más ve lo que se publica. Sirve para recorrer y probar la app
// hasta que se conecte Firebase (ver datos/firebase.js y README.md).
import { palabras, coincide, idNuevo, slug as aSlug } from '../lib/util.js';
import * as L from './guardado-local.js';
import { validarSolicitud, validarOferta, vigente, MAX_OFERTAS, MAX_OPORTUNIDADES } from './solicitudes.js';
import { PAGINA } from './limites.js';

const DB = 'feria-pekeron-local';
const SESION = 'feria.sesion';
let dbp = null;

function abrir() {
  if (dbp) return dbp;
  dbp = new Promise((ok, mal) => {
    let r;
    try { r = indexedDB.open(DB, 3); } catch (e) { mal(e); return; }
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [n, k] of [['perfiles', 'uid'], ['tiendas', 'slug'], ['publicaciones', 'id'], ['consultas', 'id'], ['solicitudes', 'comprador'], ['ofertas', 'id']]) {
        if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: k });
      }
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  return dbp;
}

// Si el navegador no deja usar IndexedDB (algunas vistas previas o modo incógnito), se guarda en memoria
// hasta recargar la página. `memoria` avisa a la interfaz para mostrarlo.
export let memoria = false;
const MEM = { perfiles: new Map(), tiendas: new Map(), publicaciones: new Map(), consultas: new Map(), solicitudes: new Map(), ofertas: new Map() };
const CLAVE = { perfiles: 'uid', tiendas: 'slug', publicaciones: 'id', consultas: 'id', solicitudes: 'comprador', ofertas: 'id' };
function opMem(store, fn) {
  const m = MEM[store];
  const o = {
    get: (k) => ({ result: m.get(k) }),
    getAll: () => ({ result: [...m.values()] }),
    put: (v) => { m.set(v[CLAVE[store]], structuredClone(v)); return {}; },
    delete: (k) => { m.delete(k); return {}; },
  };
  const r = fn(o);
  return Promise.resolve(r && r.result !== undefined ? structuredClone(r.result) : undefined);
}

async function op(store, modo, fn) {
  if (memoria) return opMem(store, fn);
  const d = await abrir();
  return new Promise((ok, mal) => {
    const tx = d.transaction(store, modo);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req && req.result);
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error || new Error('No se pudo guardar (¿falta espacio en el navegador?)'));
  });
}
const get = (s, k) => op(s, 'readonly', (o) => o.get(k));
const todos = (s) => op(s, 'readonly', (o) => o.getAll());
const put = (s, v) => op(s, 'readwrite', (o) => o.put(v));
const del = (s, k) => op(s, 'readwrite', (o) => o.delete(k));

function leerSesion() { try { return localStorage.getItem(SESION) || ''; } catch { return ''; } }
function escribirSesion(uid) { try { uid ? localStorage.setItem(SESION, uid) : localStorage.removeItem(SESION); } catch { /* sin almacenamiento */ } }

const oyentes = new Set();
let actual = null;
async function avisar() { for (const f of oyentes) f(actual); }

export const modo = 'local';

export async function iniciar() {
  try { await abrir(); } catch (e) { console.warn('IndexedDB no disponible: modo memoria', e); memoria = true; }
  const uid = leerSesion();
  actual = uid ? (await get('perfiles', uid)) || null : null;
  if (!actual) escribirSesion('');
}

export const auth = {
  actual: () => actual,
  alCambiar(f) { oyentes.add(f); return () => oyentes.delete(f); },
  async registrar(d) {
    const p = {
      uid: 'local-' + idNuevo(10),
      nombre: d.nombre.trim(), tipo: d.tipo === 'comercio' ? 'comercio' : 'particular',
      whatsapp: d.whatsapp || '', provincia: d.provincia || '', localidad: d.localidad || '', barrio: d.barrio || '',
      creado: Date.now(),
    };
    await put('perfiles', p);
    actual = p; escribirSesion(p.uid); await avisar();
    return p;
  },
  async perfilesGuardados() { return (await todos('perfiles')).sort((a, b) => b.creado - a.creado); },
  async usarPerfil(uid) {
    const p = await get('perfiles', uid);
    if (!p) throw new Error('Ese perfil ya no existe en este navegador.');
    actual = p; escribirSesion(uid); await avisar();
    return p;
  },
  async salir() { actual = null; escribirSesion(''); await avisar(); },
};

export async function guardarPerfil(cambios) {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const p = { ...actual, ...cambios, uid: actual.uid };
  await put('perfiles', p);
  actual = p; await avisar();
  // Datos de contacto copiados en las publicaciones (igual que se hará en Firestore).
  const mias = (await todos('publicaciones')).filter((x) => x.uid === p.uid);
  for (const x of mias) await put('publicaciones', { ...x, vendedorNombre: p.nombre, whatsapp: p.whatsapp });
  return p;
}

// ---------- Tiendas ----------
export const tienda = (s) => get('tiendas', s).then((t) => t || null);
export async function tiendaDeUsuario(uid) {
  return (await todos('tiendas')).find((t) => t.uid === uid) || null;
}
export async function listarTiendas({ localidad } = {}) {
  let t = await todos('tiendas');
  if (localidad) t = t.filter((x) => x.localidad === localidad);
  return t.sort((a, b) => b.actualizado - a.actualizado);
}
export async function slugLibre(s, uid) {
  const t = await get('tiendas', s);
  return !t || t.uid === uid;
}
export async function guardarTienda(d) {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const previa = await tiendaDeUsuario(actual.uid);
  const s = previa ? previa.slug : aSlug(d.nombre);
  if (!s || s.length < 3) throw new Error('El nombre de la tienda es muy corto.');
  if (!previa && !(await slugLibre(s, actual.uid))) throw new Error('Ya hay una tienda con ese nombre. Probá con otro.');
  const t = {
    ...(previa || {}), ...d, slug: s, uid: actual.uid,
    creado: previa ? previa.creado : Date.now(), actualizado: Date.now(),
  };
  await put('tiendas', t);
  const mias = (await todos('publicaciones')).filter((x) => x.uid === actual.uid);
  for (const x of mias) await put('publicaciones', { ...x, tienda: s, tiendaNombre: t.nombre });
  return t;
}

// ---------- Publicaciones ----------
export const publicacion = (id) => get('publicaciones', id).then((p) => p || null);

export async function listar(f = {}) {
  let l = await todos('publicaciones');
  if (!f.incluirOcultas) l = l.filter((p) => p.disponibilidad === 'disponible');
  if (f.uid) l = l.filter((p) => p.uid === f.uid);
  if (f.tienda) l = l.filter((p) => p.tienda === f.tienda);
  if (f.categoria) l = l.filter((p) => p.categoria === f.categoria);
  if (f.sub) l = l.filter((p) => p.subcategoria === f.sub);
  if (f.estado) l = l.filter((p) => p.estado === f.estado);
  if (f.provincia) l = l.filter((p) => p.provincia === f.provincia);
  if (f.localidad) l = l.filter((p) => p.localidad === f.localidad);
  if (f.soloDestacadas) l = l.filter((p) => p.destacada === true);
  if (f.q) l = l.filter((p) => coincide(p, f.q));
  const o = f.orden || 'recientes';
  l.sort(o === 'precio-asc' ? (a, b) => a.precio - b.precio : o === 'precio-desc' ? (a, b) => b.precio - a.precio : (a, b) => b.creado - a.creado);
  if (f.paginar) {   // fase 4.4: mismas páginas que con Firebase
    const n = f.pagina || 0, pag = l.slice(n * PAGINA, (n + 1) * PAGINA);
    Object.defineProperty(pag, 'mas', { value: (n + 1) * PAGINA < l.length, enumerable: false });
    Object.defineProperty(pag, 'cursor', { value: n + 1, enumerable: false });
    return pag;
  }
  return f.limite ? l.slice(0, f.limite) : l;
}

export async function guardarPublicacion(d) {
  if (!actual) throw new Error('Tenés que ingresar primero.');
  const previa = d.id ? await get('publicaciones', d.id) : null;
  if (previa && previa.uid !== actual.uid) throw new Error('Esta publicación no es tuya.');
  const t = await tiendaDeUsuario(actual.uid);
  const p = {
    ...(previa || {}), ...d,
    id: previa ? previa.id : idNuevo(),
    uid: actual.uid,
    vendedorNombre: actual.nombre, whatsapp: actual.whatsapp,
    tienda: t ? t.slug : '', tiendaNombre: t ? t.nombre : '',
    destacada: previa ? previa.destacada === true : false, // solo la plataforma destaca
    palabras: palabras(d.titulo, d.descripcion, d.subcategoria),
    creado: previa ? previa.creado : Date.now(),
    actualizado: Date.now(),
  };
  await put('publicaciones', p);
  return p.id;
}

export async function cambiarDisponibilidad(id, disponibilidad) {
  const p = await get('publicaciones', id);
  if (!p || !actual || p.uid !== actual.uid) throw new Error('Esta publicación no es tuya.');
  await put('publicaciones', { ...p, disponibilidad, actualizado: Date.now() });
}

export async function borrarPublicacion(id) {
  const p = await get('publicaciones', id);
  if (!p || !actual || p.uid !== actual.uid) throw new Error('Esta publicación no es tuya.');
  await del('publicaciones', id);
}

// ---------- Consultas y comprador (modo prueba: todo en este navegador) ----------
export async function registrarConsulta(p) {
  if (!actual || !p || !p.id || String(p.id).startsWith('g-') || !p.uid || p.uid === actual.uid) return;
  await put('consultas', { id: idNuevo(), pub: p.id, vendedor: p.uid, titulo: p.titulo || '', at: Date.now(), uid: actual ? actual.uid : '' });
  if (actual) L.poner('consultados.' + actual.uid, p);
}
export async function consultasRecibidas() {
  if (!actual) return {};
  const r = {};
  for (const x of (await todos('consultas')).filter((c) => c.vendedor === actual.uid)) {
    const a = r[x.pub] || (r[x.pub] = { total: 0, fechas: [] });
    a.total++; a.fechas.push(x.at);
  }
  return r;
}
export async function marcarRevisado(id) {
  const p = await get('publicaciones', id);
  if (!p || !actual || p.uid !== actual.uid) throw new Error('Esta publicación no es tuya.');
  await put('publicaciones', { ...p, revisado: Date.now() });
}
export async function favoritos() { return actual ? L.lista('favoritos.' + actual.uid) : []; }
export async function ponerFavorito(p, si) {
  if (!actual) throw new Error('Ingresá para guardar favoritos.');
  if (si) L.poner('favoritos.' + actual.uid, p); else L.quitar('favoritos.' + actual.uid, p.id);
}
export async function consultados() { return actual ? L.lista('consultados.' + actual.uid) : []; }

// ---------- Vendedores Fundadores (modo prueba: en este navegador) ----------
const FUND = 'feria.fundadores';
const leerFund = () => { try { return JSON.parse(localStorage.getItem(FUND) || '{}'); } catch { return {}; } };
export async function fundadores() { return new Map(Object.entries(leerFund())); }
export async function cupoFundadores() { return Object.keys(leerFund()).length; }
export async function reclamarFundador(cupo, pub = '') {
  if (!actual) return null;
  if (actual.tipo !== 'comercio') { const p = pub ? await get('publicaciones', pub) : null; if (!p || p.uid !== actual.uid || p.disponibilidad !== 'disponible') return null; }
  const f = leerFund();
  if (f[actual.uid]) return f[actual.uid];
  const n = Object.keys(f).length + 1;
  if (n > cupo) return null;
  f[actual.uid] = n;
  try { localStorage.setItem(FUND, JSON.stringify(f)); } catch { /* sin almacenamiento */ }
  return n;
}

// ---------- Solicitudes en la prueba local (mismo contrato que Firestore) ----------
function cuentaRequerida() { if (!actual) throw new Error('Ingresá primero.'); return actual.uid; }
export const miSolicitud = () => get('solicitudes', cuentaRequerida()).then(x => x || null);
export async function nuevaSolicitud(d) {
  const comprador = cuentaRequerida(), anterior = await miSolicitud();
  if (vigente(anterior)) throw new Error('Cerrá tu solicitud anterior antes de publicar otra.');
  if (anterior && Date.now() - anterior.creado < 60000) throw new Error('Esperá un minuto entre solicitudes.');
  const version = idNuevo();
  await put('solicitudes', { ...validarSolicitud(d), comprador, version, estado: 'abierta', creado: Date.now() });
  return version;
}
export async function cerrarSolicitud(version) {
  const s = await miSolicitud();
  if (!s || s.version !== version || s.estado !== 'abierta') throw new Error('La solicitud cambió. Actualizá la pantalla.');
  await put('solicitudes', { ...s, estado: 'cerrada' });
}
export async function oportunidades(canal) {
  const uid = cuentaRequerida();
  return (await todos('solicitudes')).filter(s => s.comprador !== uid && s.canal === canal && vigente(s)).sort((a,b) => b.creado-a.creado).slice(0, MAX_OPORTUNIDADES);
}
export async function enviarOferta(comprador, version, d) {
  const vendedor = cuentaRequerida();
  if (comprador === vendedor) throw new Error('No podés responder a tu propia solicitud.');
  const s = await get('solicitudes', comprador), p = await get('publicaciones', d.producto);
  if (!s || s.version !== version || !p || p.uid !== vendedor) throw new Error('La solicitud o tu producto ya no están disponibles.');
  await put('ofertas', { ...validarOferta(d, s, p), id: comprador + ':' + version + ':' + vendedor, comprador, vendedor, creado: Date.now() });
}
// Solo modo prueba: lo que en producción escribe el servidor de ofertas (servidor/ofertas.js) con un producto de
// Gestión ya verificado. Repite los controles de las reglas: solicitud abierta, misma versión, presupuesto, no propia.
export async function guardarOfertaGestion(comprador, version, o) {
  const vendedor = cuentaRequerida();
  if (comprador === vendedor) throw new Error('No podés responder a tu propia solicitud.');
  const s = await get('solicitudes', comprador);
  if (!vigente(s)) throw new Error('Esta solicitud ya se cerró o venció.');
  if (s.version !== version) throw new Error('El comprador cambió su solicitud. Actualizá la pantalla.');
  if (s.presupuesto && o.precio > s.presupuesto) throw new Error('El precio de tu catálogo supera el presupuesto del comprador.');
  await put('ofertas', { ...o, version, origen: 'gestion', vendedor, id: comprador + ':' + version + ':g_' + o.sid, comprador, creado: Date.now() });
  return s;
}
export async function solicitudDe(comprador) { cuentaRequerida(); const s = await get('solicitudes', comprador); return vigente(s) ? s : null; }
export async function misOfertasRecibidas(version, despues = '') {
  const comprador = cuentaRequerida();
  const todas = (await todos('ofertas')).filter(o => o.comprador === comprador && o.version === version).sort((a,b) => (a.id < b.id ? -1 : 1));
  const desde = despues ? todas.findIndex((o) => o.id === despues) + 1 : 0;
  const pag = todas.slice(desde, desde + MAX_OFERTAS);
  const l = [...pag].sort((a,b) => a.precio-b.precio);
  Object.defineProperty(l, 'mas', { value: desde + MAX_OFERTAS < todas.length, enumerable: false });
  Object.defineProperty(l, 'ultimo', { value: pag.length ? pag[pag.length - 1].id : '', enumerable: false });
  return l;
}

// Fase 4.4: mismo contrato que firebase.js (en la prueba local las fotos van dentro de la publicación).
export async function fotosDe(p) { return (p && p.fotos) || []; }
export async function publicacionesPorId(ids) { const m = new Map(); for (const id of ids) { const p = await get('publicaciones', id); if (p) m.set(id, p); } return m; }
export function olvidarConsultas() {}

// ---------- Fase 4.5: denuncias y administración (modo prueba local) ----------
// En el modo local el panel se habilita con localStorage 'feria.demoAdmin' = '1' (solo datos de este navegador).
const DEN = 'feria.demo.denuncias', SUS = 'feria.demo.suspendidos', ANU = 'feria.demo.anuncios';
const lsLeer = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const lsPoner = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* nada */ } };
export async function esAdmin() { try { return !!actual && localStorage.getItem('feria.demoAdmin') === '1'; } catch { return false; } }
async function soloAdmin() { if (!(await esAdmin())) throw new Error('Solo para administradores de Pekeron.'); }
export async function denunciar(pubId, motivo, detalle = '') {
  cuentaRequerida();
  if (!(await get('publicaciones', pubId))) throw new Error('Esa publicación ya no existe.');
  const l = lsLeer(DEN, {}), id = pubId + '_' + actual.uid;
  if (l[id]) throw new Error('Ya denunciaste esta publicación. Gracias: la estamos revisando.');
  l[id] = { id, pub: pubId, motivo, detalle: String(detalle).slice(0, 300), uid: actual.uid, at: Date.now() }; lsPoner(DEN, l);
}
export async function resumenAdmin() {
  await soloAdmin();
  const pubs = await todos('publicaciones'), perfiles = await todos('perfiles'), sols = await todos('solicitudes'), ofs = await todos('ofertas'), tiendas = await todos('tiendas');
  const hace = (d) => Date.now() - d * 86400000;
  return { usuarios: perfiles.length, comercios: perfiles.filter((p) => p.tipo === 'comercio').length, pubs: pubs.length,
    disponibles: pubs.filter((p) => p.disponibilidad === 'disponible').length, solicitudes: sols.filter((s) => s.estado === 'abierta').length,
    ofertas: ofs.length, denuncias: Object.keys(lsLeer(DEN, {})).length, tiendas: tiendas.length,
    u7: perfiles.filter((p) => (p.creado || 0) >= hace(7)).length, u30: perfiles.filter((p) => (p.creado || 0) >= hace(30)).length,
    p7: pubs.filter((p) => (p.creado || 0) >= hace(7)).length, p30: pubs.filter((p) => (p.creado || 0) >= hace(30)).length };
}
export async function denunciasAdmin() { await soloAdmin(); return Object.values(lsLeer(DEN, {})).sort((a, b) => b.at - a.at).slice(0, 50); }
export async function descartarDenuncia(id) { await soloAdmin(); const l = lsLeer(DEN, {}); delete l[id]; lsPoner(DEN, l); }
export async function moderar(id, { oculta, destacada } = {}) {
  await soloAdmin();
  const p = await get('publicaciones', id); if (!p) throw new Error('Esa publicación ya no existe.');
  if (oculta !== undefined) { p.oculta = !!oculta; p.disponibilidad = oculta ? 'pausada' : 'disponible'; }
  if (destacada !== undefined) p.destacada = !!destacada;
  p.moderado = Date.now(); await put('publicaciones', p);
}
export async function destacadasAdmin() { await soloAdmin(); return (await todos('publicaciones')).filter((p) => p.destacada).slice(0, 50); }
export async function suspender(uid, motivo) { await soloAdmin(); if (uid === actual.uid) throw new Error('No podés suspender tu propia cuenta.'); const l = lsLeer(SUS, {}); l[uid] = { uid, motivo: String(motivo || '').slice(0, 200), at: Date.now() }; lsPoner(SUS, l); }
export async function reactivar(uid) { await soloAdmin(); const l = lsLeer(SUS, {}); delete l[uid]; lsPoner(SUS, l); }
export async function suspendidosAdmin() { await soloAdmin(); return Object.values(lsLeer(SUS, {})); }
export async function fundadoresAdmin() { await soloAdmin(); return Object.entries(leerFund()).map(([uid, n]) => ({ uid, n: typeof n === 'object' ? n.n : n })).sort((a, b) => a.n - b.n); }
export async function anunciosAdmin() { await soloAdmin(); return lsLeer(ANU, null); }
export async function guardarAnuncios(lista) { await soloAdmin(); lsPoner(ANU, lista.slice(0, 5)); }
export async function anunciosPublicos() { return lsLeer(ANU, []) || []; }
