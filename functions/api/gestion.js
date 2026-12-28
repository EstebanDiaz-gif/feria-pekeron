// Cloudflare Pages Function: GET /api/gestion
import * as V from '../../servidor/vinculo.js';
// Trae, SOLO LECTURA, el catálogo público de las tiendas de Pekerón Gestión que aceptaron aparecer en la Feria.
// - No usa contraseñas ni permisos especiales: lee lo mismo que muestra pekeronapp.com/<tienda> a cualquier visitante.
// - No escribe nada en Gestión.
// - Guarda una copia por 10 minutos, así los visitantes de la Feria no gastan las lecturas gratis de Firebase
//   que usan los clientes de Gestión (todos los visitantes comparten la misma copia).
// - Fase 4.1: lee el catálogo RESUMIDO que publica Gestión (public/cat + cat_d* + cat_i*, ver catpub.js de Gestión),
//   nunca la colección stock/. En cada refresco lee la cabecera de cada tienda (1 lectura) y solo vuelve a bajar
//   los bloques cuyo hash cambió; los demás salen de la caché de Cloudflare (guardados por hash, 7 días).
//   Una tienda sin resumen todavía no aparece (queda en "pendientes"): no se usa el stock como respaldo.
// - Lecturas por refresco: lista feria/ (1 por tienda) + cabecera de cada tienda (1) + public/info solo si cambió
//   + los bloques nuevos. Con GESTION_KV (KV gratis de Cloudflare, opcional) el refresco se comparte entre todas
//   las ubicaciones de Cloudflare; sin KV, cada ubicación refresca por su cuenta.
//
// Cada tienda se suma sola desde Gestión (Equipo → "Feria Pekerón" → "Mostrar mis productos en la Feria"),
// que guarda feria/{sid} = { prov, loc, cat }. TIENDAS queda como respaldo para la tienda Pekerón.

import { esOrigenReal } from '../../js/lib/entorno.js';

const PROYECTO = 'controlcompraventa';
// Clave web pública de Firebase (la misma que ya está en firebase-config.js de Gestión; no es secreta).
const CLAVE = 'AIzaSyDvPJSTst4xGQtzIegLkpftpi7sN6r78b4';
const CATALOGO = 'https://pekeronapp.com/';
const MINUTOS = 15;
const HORAS_INFO = 6;     // public/info se relee si cambió su huella (ih) o cada 6 horas

// slug de Gestión → cómo se ubica en la Feria.
const TIENDAS = {
  pekeron: { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa' },
};

const MARCAS = ['adidas', 'nike', 'puma', 'vans', 'converse', 'reebok', 'new balance', 'fila', 'topper', 'asics', 'jordan', 'skechers', 'diadora', 'mizuno', 'under armour', 'olympikus', 'kappa', 'umbro'];

const SUBS = {
  ropa: [['zapatill', 'Zapatillas'], ['calzad', 'Calzado'], ['ojota', 'Calzado'], ['bota', 'Calzado'], ['sandalia', 'Calzado'],
    ['mochila', 'Bolsos y mochilas'], ['bolso', 'Bolsos y mochilas'], ['cartera', 'Bolsos y mochilas'], ['riñonera', 'Bolsos y mochilas'],
    ['gorra', 'Accesorios y bijou'], ['media', 'Accesorios y bijou'], ['accesor', 'Accesorios y bijou'], ['reloj', 'Accesorios y bijou'],
    ['niñ', 'Ropa de niños'], ['nene', 'Ropa de niños'], ['mujer', 'Ropa de mujer'], ['dama', 'Ropa de mujer'], ['hombre', 'Ropa de hombre']],
};

const BASE = `https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents/`;
let memoria = { t: 0, datos: null };
const bloques = new Map();             // copia en memoria de bloques por hash (además de la caché de Cloudflare)
const DIAS_BLOQUE = 7;
export const lecturas = { n: 0 };      // contador para pruebas y para el campo "lecturas" de la respuesta

function valor(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return campos(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor);
  return null;
}
function campos(f = {}) { const o = {}; for (const k of Object.keys(f)) o[k] = valor(f[k]); return o; }
const idDe = (d) => decodeURIComponent(d.name.split('/').pop());

async function leer(ruta) {
  lecturas.n++;
  const r = await fetch(BASE + ruta + (ruta.includes('?') ? '&' : '?') + 'key=' + CLAVE);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore ${r.status} en ${ruta.split('?')[0]}`);
  return r.json();
}
async function doc(ruta) { const j = await leer(ruta); return j && j.fields ? campos(j.fields) : null; }
async function coleccion(ruta) {
  const out = []; let token = '';
  for (let i = 0; i < 10; i++) {
    const j = await leer(ruta + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    for (const d of (j && j.documents) || []) out.push({ id: idDe(d), ...campos(d.fields) });
    token = j && j.nextPageToken; if (!token) break;
  }
  return out;
}

// Un bloque del resumen (cat_d{i} o cat_i{i}) con hash h: memoria → caché de Cloudflare → Firestore.
async function bloque(sid, id, h, cache, waitUntil, ruta) {
  const k = `${sid}/${id}/${h}`;
  if (bloques.has(k)) return bloques.get(k);
  const req = cache ? new Request(`https://cache.pekeron/__gcat/${encodeURIComponent(k)}`) : null;
  if (req) { const r = await cache.match(req); if (r) { const d = await r.json(); bloques.set(k, d); return d; } }
  const d = (await doc(ruta || `stores/${sid}/public/${id}`)) || {};
  if (bloques.size > 2000) bloques.clear();
  bloques.set(k, d);
  if (req && h) {
    const put = cache.put(req, new Response(JSON.stringify(d), { headers: { 'cache-control': `public, max-age=${DIAS_BLOQUE * 86400}` } }));
    if (waitUntil) waitUntil(put); else await put;
  }
  return d;
}

const img = (s) => (typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s) ? s : '');
const clave = (s) => String(s || '').trim().toLowerCase();
function subDe(cat, texto, talles = []) {
  const t = String(texto || '').toLowerCase();
  for (const [p, s] of SUBS[cat] || []) if (t.includes(p)) return s;
  if (cat !== 'ropa') return '';
  const numericos = talles.length && talles.every((z) => /^\d{2}([.,]5)?$/.test(String(z).trim()) && +String(z).replace(',', '.') >= 33);
  if (MARCAS.some((m) => t.includes(m))) return numericos || !talles.length ? 'Zapatillas' : '';
  return numericos ? 'Calzado' : '';
}
function talleOrden(a, b) { const x = parseFloat(a), y = parseFloat(b); return (isNaN(x) || isNaN(y)) ? String(a).localeCompare(String(b)) : x - y; }

async function tiendaGestion(slug, cfg, sidDado, ctx = {}) {
  let sid = sidDado;
  if (!sid) {
    const s = await doc('slugs/' + encodeURIComponent(slug));
    if (!s || !s.sid) return null;
    sid = s.sid;
  }
  const ventana = Math.floor(Date.now() / (HORAS_INFO * 3600000));
  const C = await doc(`stores/${sid}/public/cat`);
  if (C && C.v === 1 && C.on === false) return null;                       // catálogo apagado o tienda suspendida
  // public/info: con resumen, se reutiliza mientras no cambie su huella; los almacenes la leen cada hora.
  const info = C && C.v === 1 && C.ih
    ? await bloque(sid, 'info', `${C.ih}-${ventana}`, ctx.cache, ctx.waitUntil, `stores/${sid}/public/info`)
    : await doc(`stores/${sid}/public/info`);
  if (!info || !info.enabled || info.susp) return null;
  if (sidDado) { if (!info.slug) return null; slug = info.slug; }
  const wa = ((info.was || []).find((x) => x && x.w) || {}).w || info.wa || '';
  const tienda = {
    slug, origen: 'gestion', nombre: info.name || slug, descripcion: info.tag || '',
    logo: img(info.logo), portada: '', whatsapp: wa, instagram: info.ig || '', direccion: info.addr || '',
    provincia: cfg.provincia, localidad: cfg.localidad, linkCatalogo: CATALOGO + (info.slug || slug),
  };
  const comun = {
    // sid + gk = identificador canónico del producto en Gestión (fase 4.3: ofertas). El id público no cambia.
    origen: 'gestion', uid: 'gestion:' + sid, sid, tienda: slug, tiendaNombre: tienda.nombre, vendedorNombre: tienda.nombre,
    whatsapp: wa, provincia: cfg.provincia, localidad: cfg.localidad, barrio: '', estado: 'nuevo',
    disponibilidad: 'disponible', destacada: false, creado: null, linkCatalogo: tienda.linkCatalogo, categoria: cfg.categoria,
  };
  let pubs = [];
  if (info.alm) {
    // Almacén: lista de precios resumida por Gestión.
    const L = await doc(`stores/${sid}/public/lista`);
    if (L && L.n) {
      const partes = await Promise.all(Array.from({ length: Math.min(L.n, 64) }, (_, i) => (L.h ? bloque(sid, 'lista_d' + i, L.h, ctx.cache, ctx.waitUntil) : doc(`stores/${sid}/public/lista_d${i}`))));
      const fotos = {};
      const fs = await Promise.all(Array.from({ length: Math.min(L.ni || 0, 64) }, (_, i) => (L.hi ? bloque(sid, 'lista_i' + i, L.hi, ctx.cache, ctx.waitUntil) : doc(`stores/${sid}/public/lista_i${i}`)).catch(() => null)));
      for (const f of fs) for (const x of (f && f.f) || []) fotos[x.i] = img(x.f);
      for (const p of partes) for (const x of (p && p.p) || []) {
        if (!x.p || (x.q != null && x.q <= 0 && !x.w)) continue;
        pubs.push({ ...comun, id: `g-${slug}-${x.i}`, gk: 'l:' + x.i, titulo: x.n || '', descripcion: x.d || '', precio: x.p,
          subcategoria: x.c || '', fotos: fotos[x.i] ? [fotos[x.i]] : [], variantes: { talles: [], colores: [] }, stock: null });
      }
    }
  } else {
    // Ropa, calzado y demás: catálogo resumido (cabecera + bloques por hash). Sin resumen, la tienda no aparece.
    if (!C || C.v !== 1 || !(C.n > 0)) return { tienda, publicaciones: [], pendiente: true };
    const n = Math.min(C.n, 64), ni = Math.min(C.ni || 0, 64), hd = C.hd || [], hi = C.hi || [];
    const partes = await Promise.all(Array.from({ length: n }, (_, i) => bloque(sid, 'cat_d' + i, hd[i] || '', ctx.cache, ctx.waitUntil)));
    const lista = [];
    for (const p of partes) for (const x of (p && p.p) || []) if (x && x.k && !x.nf && !x.dm && (x.pn || x.pm)) lista.push(x);
    // Solo se bajan los bloques de fotos que tienen alguna foto de un producto que se va a mostrar.
    const fotos = {};
    if (lista.some((x) => x.f)) {
      const fs = await Promise.all(Array.from({ length: ni }, (_, i) => bloque(sid, 'cat_i' + i, hi[i] || '', ctx.cache, ctx.waitUntil).catch(() => null)));
      for (const f of fs) for (const x of (f && f.f) || []) fotos[x.k] = img(x.f);
    }
    pubs = lista.map((x) => {
      const talles = (x.z || []).map(String);
      return { ...comun, id: `g-${slug}-${encodeURIComponent(x.k).slice(0, 120)}`, gk: x.k, titulo: x.n || '', descripcion: x.d || '',
        precio: x.pn || x.pm, subcategoria: subDe(cfg.categoria, (x.cat || '') + ' ' + (x.n || ''), talles) || '',
        fotos: fotos[x.k] ? [fotos[x.k]] : [], variantes: { talles: [...new Set(talles)].sort(talleOrden), colores: [] },
        stock: typeof x.q === 'number' ? x.q : null, ultimas: x.u === 1 };
    });
  }
  return { tienda, publicaciones: pubs };
}

const CATS = ['ropa', 'tecnologia', 'hogar', 'herramientas', 'vehiculos', 'belleza', 'bebes', 'deportes', 'almacen', 'mascotas', 'servicios', 'otros'];
const texto = (s, n) => String(s || '').trim().slice(0, n);

// Tiendas que se sumaron desde Gestión (feria/{sid}). Si las reglas todavía no están publicadas, no hay ninguna.
export async function inscriptas(info = {}) {
  let lista = [];
  try { lista = await coleccion('feria'); } catch { info.ok = false; return []; }
  info.ok = true;
  return lista.map((d) => ({ sid: d.id, slug: texto(d.slug, 40), feria: { fu: texto(d.fu, 128), fg: texto(d.fg, 40) }, cfg: {
    provincia: texto(d.prov, 40) || 'Tucumán', localidad: texto(d.loc, 60), categoria: CATS.includes(d.cat) ? d.cat : 'otros' } }));
}

export async function armar(ctx = {}) {
  const res = { tiendas: [], publicaciones: [], actualizado: Date.now(), errores: [], pendientes: [] };
  const l0 = lecturas.n;
  const lista = {};
  const desdeGestion = await inscriptas(lista);
  const activas = new Set();        // sid con catálogo encendido (o sin datos seguros: no se revoca por un error)
  const ya = new Set(desdeGestion.map((x) => x.slug));
  const todas = [...desdeGestion, ...Object.entries(TIENDAS).filter(([slug]) => !ya.has(slug)).map(([slug, cfg]) => ({ slug, cfg, sid: null }))];
  const vistas = new Set();
  await Promise.all(todas.map(async ({ slug, cfg, sid }) => {
    try {
      const t = await tiendaGestion(slug, cfg, sid, ctx);
      if (t && sid) activas.add(sid);
      if (t && vistas.has(t.tienda.slug)) return;
      if (t) vistas.add(t.tienda.slug);
      if (t && t.pendiente) { res.pendientes.push(t.tienda.slug); return; }
      if (t) { res.tiendas.push(t.tienda); res.publicaciones.push(...t.publicaciones); }
    } catch (e) { if (sid) activas.add(sid); res.errores.push(`${slug}: ${e.message}`); }
  }));
  // Fase 4.2: renueva o da de baja los vínculos según lo que Gestión dice ahora. Solo si la lista feria/ se leyó
  // bien (un error nunca revoca) y si el verificador está configurado. No reactiva nada que no esté verificado.
  if (ctx.env && lista.ok) {
    try {
      const cfgV = V.configDesdeEnv(ctx.env);
      if (V.habilitado(cfgV)) {
        const feriaPorSid = Object.fromEntries(desdeGestion.map((x) => [x.sid, x.feria]));
        res.vinculos = await V.revisarTodos(cfgV, { feriaPorSid, activas });
      }
    } catch (e) { res.avisos = [`vínculos: ${e.message}`]; }
  }
  res.lecturas = lecturas.n - l0;
  return res;
}

export async function onRequestGet({ request, env = {}, waitUntil }) {
  // Antes de mirar la caché o consultar Gestión: las vistas previas nunca acceden al catálogo real.
  if (!esOrigenReal(request.url)) {
    return new Response(JSON.stringify({ tiendas: [], publicaciones: [], errores: [], modo: 'local' }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const ahora = Date.now(), vigente = (t) => ahora - t < MINUTOS * 60000;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const claveCache = new Request(new URL('/__cache/gestion-v5', request.url).toString());
  if (memoria.datos && vigente(memoria.t)) return responder(memoria.datos);
  if (cache) { const r = await cache.match(claveCache); if (r) return r; }
  // Copia compartida entre ubicaciones (opcional): si otra ubicación ya refrescó, se usa esa.
  const kv = env.GESTION_KV;
  if (kv) {
    try { const g = await kv.get('gestion-v5', 'json'); if (g && g.t && vigente(g.t) && g.datos) { memoria = { t: g.t, datos: g.datos }; return guardar(responder(g.datos)); } } catch {}
  }
  const datos = await armar({ cache, waitUntil, env });
  if (!datos.errores.length) {
    memoria = { t: ahora, datos };
    if (kv) { try { waitUntil(kv.put('gestion-v5', JSON.stringify({ t: ahora, datos }), { expirationTtl: 86400 })); } catch {} }
  }
  return datos.errores.length ? responder(datos) : guardar(responder(datos));
  function guardar(r) { if (cache) waitUntil(cache.put(claveCache, r.clone())); return r; }
}

function responder(datos) {
  return new Response(JSON.stringify(datos), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=300, s-maxage=${MINUTOS * 60}`,
      'access-control-allow-origin': '*',
    },
  });
}
