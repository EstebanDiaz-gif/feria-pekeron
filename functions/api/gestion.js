// Cloudflare Pages Function: GET /api/gestion
// Trae, SOLO LECTURA, el catálogo público de las tiendas de Pekeron Gestión que aceptaron aparecer en el marketplace.
// - No usa contraseñas ni permisos especiales: lee lo mismo que muestra pekeronapp.com/<tienda> a cualquier visitante.
// - No escribe nada en Gestión.
// - Fase 4.1: lee el catálogo RESUMIDO (public/cat + cat_d*, ver catpub.js de Gestión), nunca la colección stock/.
//   Una tienda sin resumen todavía no aparece (queda en "pendientes"): no se usa el stock como respaldo.
// - Fase 4.4 (consumo):
//   * Lecturas agrupadas (documents:batchGet): las cabeceras de TODAS las tiendas van en una subsolicitud por cada
//     100, y los bloques nuevos en tandas. El plan gratis de Workers permite 50 subsolicitudes por ejecución: acá se
//     usan como mucho PRESUPUESTO; si un refresco necesita más, procesa lo que entra, deja el resto con su copia
//     anterior (o pendiente) y lo termina en el próximo pedido (respuesta "parcial", caché de 1 minuto).
//   * Copia por tienda (firma = hashes de sus bloques + huella de public/info): una tienda que no cambió no se
//     vuelve a leer ni a procesar. Los bloques se guardan por hash (no cambian mientras el hash no cambie).
//   * Fotos y logos FUERA de la respuesta: van como enlaces a /api/gfoto (con el hash del bloque en la dirección,
//     así el navegador y Cloudflare los guardan sin volver a pedirlos). La respuesta pesa ~20 veces menos.
//   * Un solo refresco a la vez por instancia; mientras tanto se responde con la copia anterior.
// - Entorno: producción solo en los dominios reales; pruebas solo con ENTORNO=pruebas y proyectos de prueba
//   (servidor/entorno.js). En cualquier otro caso no se lee nada.
import * as V from '../../servidor/vinculo.js';
import { entorno } from '../../servidor/entorno.js';

const CATALOGO = 'https://pekeronapp.com/';
const MINUTOS = 15;
const HORAS_INFO = 6;        // public/info se relee si cambió su huella (ih) o cada 6 horas
export const PRESUPUESTO = 40; // subsolicitudes máximas por ejecución (límite del plan gratis: 50)
const TANDA_DOCS = 100;      // documentos chicos por batchGet
const TANDA_BLOQUES = 20;    // bloques de productos por batchGet

// slug de Gestión → cómo se ubica en la Feria (respaldo para la tienda Pekeron si no está en feria/).
const TIENDAS = { pekeron: { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán', categoria: 'ropa' } };
const MARCAS = ['adidas', 'nike', 'puma', 'vans', 'converse', 'reebok', 'new balance', 'fila', 'topper', 'asics', 'jordan', 'skechers', 'diadora', 'mizuno', 'under armour', 'olympikus', 'kappa', 'umbro'];
const SUBS = {
  ropa: [['zapatill', 'Zapatillas'], ['calzad', 'Calzado'], ['ojota', 'Calzado'], ['bota', 'Calzado'], ['sandalia', 'Calzado'],
    ['mochila', 'Bolsos y mochilas'], ['bolso', 'Bolsos y mochilas'], ['cartera', 'Bolsos y mochilas'], ['riñonera', 'Bolsos y mochilas'],
    ['gorra', 'Accesorios y bijou'], ['media', 'Accesorios y bijou'], ['accesor', 'Accesorios y bijou'], ['reloj', 'Accesorios y bijou'],
    ['niñ', 'Ropa de niños'], ['nene', 'Ropa de niños'], ['mujer', 'Ropa de mujer'], ['dama', 'Ropa de mujer'], ['hombre', 'Ropa de hombre']],
};
const CATS = ['ropa', 'tecnologia', 'hogar', 'herramientas', 'vehiculos', 'belleza', 'bebes', 'deportes', 'almacen', 'mascotas', 'servicios', 'otros'];

export const lecturas = { n: 0 };      // documentos leídos (para pruebas y para el campo "lecturas")
let memoria = { t: 0, cuerpo: '', vence: 0 };
const SNAP = new Map();                // sid -> { firma, slug, tj, pj }: texto JSON de la tienda y sus productos
const BLOQUES = new Map();             // `${sid}/${id}/${hash}` -> datos
let refrescando = null;

// ---------- Firestore REST de Gestión (lectura pública) ----------
class Agotado extends Error {}
function conexion(ent, env, cuenta) {
  const base = (env.FS_BASE || 'https://firestore.googleapis.com/v1') + `/projects/${ent.gestion.proyecto}/databases/(default)/documents`;
  return { base, nombre: `projects/${ent.gestion.proyecto}/databases/(default)/documents/`, clave: ent.gestion.key, sub: 0, cuenta };
}
async function pedir(g, url, init) {
  if (g.sub >= PRESUPUESTO) throw new Agotado();
  g.sub++; if (g.cuenta) g.cuenta.sub++;
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'key=' + g.clave, init);
  if (!r.ok && r.status !== 404) throw new Error(`Firestore ${r.status}`);
  if (r.status === 404) return null;
  return r.json();
}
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
async function coleccion(g, ruta) {
  const out = []; let token = '';
  for (let i = 0; i < 10; i++) {
    const j = await pedir(g, g.base + '/' + ruta + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    const docs = (j && j.documents) || [];
    lecturas.n += Math.max(1, docs.length);
    for (const d of docs) out.push({ id: decodeURIComponent(d.name.split('/').pop()), ...campos(d.fields) });
    token = j && j.nextPageToken; if (!token) break;
  }
  return out;
}
// Varias rutas en tandas de `tanda`. Devuelve Map ruta -> datos | null.
async function varios(g, rutas, tanda = TANDA_DOCS) {
  const out = new Map(), u = [...new Set(rutas)];
  for (let i = 0; i < u.length; i += tanda) {
    const parte = u.slice(i, i + tanda);
    const j = await pedir(g, g.base + ':batchGet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ documents: parte.map((r) => g.nombre + r) }) });
    lecturas.n += parte.length;
    for (const x of j || []) {
      if (x.found) out.set(decodeURIComponent(x.found.name.split('/documents/')[1]), campos(x.found.fields));
      else if (x.missing) out.set(decodeURIComponent(x.missing.split('/documents/')[1]), null);
    }
  }
  for (const r of u) if (!out.has(r)) out.set(r, null);
  return out;
}

// ---------- Armado ----------
const clave = (s) => String(s || '').trim().toLowerCase();
const texto = (s, n) => String(s || '').trim().slice(0, n);
function hashK(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
function subDe(cat, t0, talles = []) {
  const t = String(t0 || '').toLowerCase();
  for (const [p, s] of SUBS[cat] || []) if (t.includes(p)) return s;
  if (cat !== 'ropa') return '';
  const numericos = talles.length && talles.every((z) => /^\d{2}([.,]5)?$/.test(String(z).trim()) && +String(z).replace(',', '.') >= 33);
  if (MARCAS.some((m) => t.includes(m))) return numericos || !talles.length ? 'Zapatillas' : '';
  return numericos ? 'Calzado' : '';
}
function talleOrden(a, b) { const x = parseFloat(a), y = parseFloat(b); return (isNaN(x) || isNaN(y)) ? String(a).localeCompare(String(b)) : x - y; }
const firmaAlm = (L, infoKey, cfg) => `alm|${L && L.h}|${L && L.n}|${L && L.hi}|${infoKey}|${JSON.stringify(cfg)}`;
const q = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
export const urlFoto = (p) => '/api/gfoto?' + q(p);

// ---------- Lista de tiendas (feria/) con refresco incremental (fase 4.4) ----------
// Gestión marca feria/{sid}.ca cada vez que publica su catálogo o cambia sus datos públicos. Entonces, en vez de
// releer todas las tiendas y sus cabeceras cada 15 minutos, se consultan solo las que tienen un ca nuevo
// (una consulta: 1 lectura si no cambió nada). La lista completa se relee cada hora para notar las tiendas que
// salieron del marketplace. Las tiendas con una versión de Gestión sin ca siguen con el método anterior.
const HORAS_LISTA = 1;
let LISTA = { t: 0, docs: null, maxCa: 0, tipo: '' };
const URL_LISTA = (tipo) => `https://cache.pekeron/__gferia/${tipo}`;
async function consultaCa(g, desde) {
  const j = await pedir(g, g.base + ':runQuery', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: 'feria' }], where: { fieldFilter: { field: { fieldPath: 'ca' }, op: 'GREATER_THAN', value: { integerValue: String(desde) } } }, limit: 300 } }) });
  const docs = (j || []).filter((x) => x.document).map((x) => ({ id: decodeURIComponent(x.document.name.split('/').pop()), ...campos(x.document.fields) }));
  lecturas.n += Math.max(1, docs.length);
  return docs;
}
async function listaFeria(g, ctx, tipo) {
  if (LISTA.tipo !== tipo || !LISTA.docs) {
    LISTA = { t: 0, docs: null, maxCa: 0, tipo };
    if (ctx.cache) { try { const r = await ctx.cache.match(new Request(URL_LISTA(tipo))); if (r) { const o = await r.json(); LISTA = { t: o.t, docs: new Map(o.d), maxCa: o.m, tipo }; } } catch { /* sigue */ } }
  }
  let cambio = false;
  if (!LISTA.docs || Date.now() - LISTA.t > HORAS_LISTA * 3600000) {
    const l = await coleccion(g, 'feria');
    LISTA = { t: Date.now(), docs: new Map(l.map((d) => [d.id, d])), maxCa: Math.max(0, ...l.map((d) => (typeof d.ca === 'number' ? d.ca : 0))), tipo };
    cambio = true;
  } else {
    const l = await consultaCa(g, LISTA.maxCa);
    for (const d of l) { LISTA.docs.set(d.id, d); if (d.ca > LISTA.maxCa) LISTA.maxCa = d.ca; }
    cambio = l.length > 0;
  }
  if (cambio && ctx.cache && ctx.waitUntil) {
    ctx.waitUntil(ctx.cache.put(new Request(URL_LISTA(tipo)), new Response(JSON.stringify({ t: LISTA.t, m: LISTA.maxCa, d: [...LISTA.docs] }), { headers: { 'cache-control': 'public, max-age=7200' } })).catch(() => {}));
  }
  return [...LISTA.docs.values()];
}

// Tiendas que se sumaron desde Gestión (feria/{sid}). Si las reglas todavía no están publicadas, no hay ninguna.
export async function inscriptas(info = {}, g, ctx = {}, tipo = 'produccion') {
  let lista = [];
  try { lista = await listaFeria(g || conexion(entorno('https://feria-pekeron.pages.dev/', {}), {}), ctx, tipo); } catch (e) { if (e instanceof Agotado) throw e; info.ok = false; return []; }
  info.ok = true;
  return lista.map((d) => ({ sid: d.id, slug: texto(d.slug, 40), ca: typeof d.ca === 'number' ? d.ca : 0, feria: { fu: texto(d.fu, 128), fg: texto(d.fg, 40) }, cfg: {
    provincia: texto(d.prov, 40) || 'Tucumán', localidad: texto(d.loc, 60), categoria: CATS.includes(d.cat) ? d.cat : 'otros' } }));
}

// Producto compacto: los datos de la tienda (nombre, WhatsApp, zona, categoría…) van UNA vez en `tiendas` y el
// navegador los completa por `sid` (datos/gestion.js → hidratar). Así cada producto pesa ~2,5 veces menos.
function construir(sid, cfg, C, info, partes, L) {
  const slug = info.slug;
  const wa = ((info.was || []).find((x) => x && x.w) || {}).w || info.wa || '';
  const tienda = {
    sid, slug, origen: 'gestion', nombre: info.name || slug, descripcion: info.tag || '',
    logo: info.logo ? urlFoto({ s: sid, logo: 1, h: (C && C.ih) || 'x' }) : '', portada: '', whatsapp: wa, instagram: info.ig || '', direccion: info.addr || '',
    provincia: cfg.provincia, localidad: cfg.localidad, categoria: cfg.categoria, linkCatalogo: CATALOGO + slug,
  };
  const pubs = [];
  if (info.alm) {
    for (const p of partes) for (const x of (p && p.p) || []) {
      if (!x.p || (x.q != null && x.q <= 0 && !x.w)) continue;
      pubs.push({ id: `g-${slug}-${x.i}`, sid, gk: 'l:' + x.i, titulo: x.n || '', descripcion: x.d || '', precio: x.p, subcategoria: x.c || '',
        fotos: x.f && L && L.ni ? [urlFoto({ s: sid, L: 1, h: L.hi || 'x', k: x.i })] : [], variantes: { talles: [], colores: [] }, stock: null });
    }
  } else {
    const ni = Math.min(C.ni || 0, 256), hi = C.hi || [];
    for (const p of partes) for (const x of (p && p.p) || []) {
      if (!(x && x.k && !x.nf && !x.dm && (x.pn || x.pm))) continue;
      const talles = (x.z || []).map(String);
      const b = ni ? parseInt(hashK(x.k), 36) % ni : 0;
      const o = { id: `g-${slug}-${encodeURIComponent(x.k).slice(0, 120)}`, sid, gk: x.k, titulo: x.n || '', descripcion: x.d || '',
        precio: x.pn || x.pm, subcategoria: subDe(cfg.categoria, (x.cat || '') + ' ' + (x.n || ''), talles) || '',
        fotos: x.f && ni ? [urlFoto({ s: sid, b, h: hi[b] || 'x', k: x.k })] : [], variantes: { talles: [...new Set(talles)].sort(talleOrden), colores: [] },
        stock: typeof x.q === 'number' ? x.q : null };
      if (x.u === 1) o.ultimas = true;
      pubs.push(o);
    }
  }
  return { tj: JSON.stringify(tienda), pj: pubs.map((x) => JSON.stringify(x)).join(','), n: pubs.length, tienda };
}

// Copias por tienda en la Cache API de Cloudflare (no gasta subsolicitudes externas): una instancia nueva no vuelve
// a leer Firestore por las tiendas que no cambiaron. Texto ya convertido: no se vuelve a procesar.
const SNAPURL = (tipo, sid) => `https://cache.pekeron/__gsnap/${tipo}/${encodeURIComponent(sid)}`;
async function snapCache(cache, tipo, sid) {
  if (!cache) return null;
  try { const r = await cache.match(new Request(SNAPURL(tipo, sid))); if (!r) return null;
    const t = await r.text(), a = t.indexOf('\u0000'), b = t.indexOf('\u0000', a + 1), c = t.indexOf('\u0000', b + 1);
    return { firma: t.slice(0, a), slug: t.slice(a + 1, b), tj: t.slice(b + 1, c), pj: t.slice(c + 1) };
  } catch { return null; }
}
function guardarSnap(ctx, tipo, sid, s) {
  if (!ctx.cache || !ctx.waitUntil) return;
  ctx.waitUntil(ctx.cache.put(new Request(SNAPURL(tipo, sid)), new Response([s.firma, s.slug, s.tj, s.pj].join('\u0000'),
    { headers: { 'cache-control': 'public, max-age=604800' } })).catch(() => {}));
}

// Productos que se procesan por ejecución: mantiene la CPU cerca del límite de 10 ms del plan gratis (medido en
// Node: ~15 µs por producto). Una tienda grande nunca queda afuera: siempre se procesa al menos una por pedido.
export const PRESUPUESTO_PRODUCTOS = 300;
const MAX_NUEVAS = 40;       // tiendas con cambios que se revisan por pedido

export async function armar(ctx = {}) {
  const ent = ctx.ent || entorno('https://feria-pekeron.pages.dev/', {});
  const cuenta = { sub: 0 };
  const g = conexion(ent, ctx.env || {}, cuenta);
  const res = { tiendas: [], publicaciones: [], actualizado: Date.now(), errores: [], pendientes: [], parcial: false };
  const l0 = lecturas.n;
  const lista = {};
  const hora = Math.floor(Date.now() / 3600000), ventana = Math.floor(Date.now() / (HORAS_INFO * 3600000));
  let desdeGestion = [];
  try { desdeGestion = await inscriptas(lista, g, ctx, ent.tipo); } catch (e) { res.errores.push('feria: ' + e.message); }
  const ya = new Set(desdeGestion.map((x) => x.slug));
  const extra = Object.entries(TIENDAS).filter(([slug]) => !ya.has(slug)).map(([slug, cfg]) => ({ slug, cfg, sid: null }));
  const activas = new Set();
  const listo = new Map();   // sid -> copia { firma, slug, tj, pj }
  try {
    if (extra.length) {
      const s = await varios(g, extra.map((x) => 'slugs/' + x.slug));
      for (const x of extra) { const d = s.get('slugs/' + x.slug); if (d && d.sid && !desdeGestion.some((y) => y.sid === d.sid)) desdeGestion.push({ sid: String(d.sid), slug: x.slug, cfg: x.cfg, feria: null }); }
    }
    // 1) Tiendas con ca (Gestión actualizado): si su ca no cambió, se usa su copia sin leer nada más.
    //    Las demás (ca nuevo o Gestión sin ca) leen su cabecera, todas juntas en una tanda por cada 100.
    const dia = Math.floor(Date.now() / 86400000);
    const todas = []; let nuevasCa = 0;
    for (const t of desdeGestion) {
      if (t.ca) {
        t.firmaCa = `ca|${t.ca}|d${dia}|${JSON.stringify(t.cfg)}`;      // y al menos una revisión por día
        let s = SNAP.get(t.sid);
        if (!(s && s.firma === t.firmaCa)) { const c = await snapCache(ctx.cache, ent.tipo, t.sid); if (c) { s = c; SNAP.set(t.sid, c); } }
        if (s && s.firma === t.firmaCa) { listo.set(t.sid, s); activas.add(t.sid); continue; }
        // Construcción desde cero (muchas tiendas sin copia): de a MAX_NUEVAS por pedido, así no se releen en cada
        // pasada las cabeceras de tiendas que todavía no se van a procesar.
        if (++nuevasCa > MAX_NUEVAS) { res.parcial = true; activas.add(t.sid); if (s) listo.set(t.sid, s); else res.pendientes.push(t.slug); continue; }
      }
      todas.push(t);
    }
    const cab = await varios(g, todas.map((t) => `stores/${t.sid}/public/cat`));
    const sinCat = todas.filter((t) => { const C = cab.get(`stores/${t.sid}/public/cat`); return !(C && C.v === 1); });
    const listas = sinCat.length ? await varios(g, sinCat.map((t) => `stores/${t.sid}/public/lista`)) : new Map();
    // 2) Firma de cada tienda: si coincide con su copia (memoria o Cache API), no se lee nada más.
    const plan = [];
    for (const t of todas) {
      const C = cab.get(`stores/${t.sid}/public/cat`), L = listas.get(`stores/${t.sid}/public/lista`) || null;
      if (C && C.v === 1 && C.on === false) { activas.add(t.sid); continue; }              // catálogo apagado: no aparece
      const cfgTxt = JSON.stringify(t.cfg);
      const firma = t.firmaCa ? t.firmaCa : C && C.v === 1 ? `cat|${C.n}|${(C.hd || []).join('.')}|${C.ni}|${(C.hi || []).join('.')}|${C.ih ? C.ih + '-' + ventana : 'h' + hora}|${cfgTxt}`
        : L ? `alm|${L.h}|${L.n}|${L.hi}|${L.ni}|h${hora}|${cfgTxt}` : `nada|h${hora}|${cfgTxt}`;
      let s = SNAP.get(t.sid);
      if (!(s && s.firma === firma)) { const c = await snapCache(ctx.cache, ent.tipo, t.sid); if (c) { s = c; SNAP.set(t.sid, c); } }
      if (s && s.firma === firma) { listo.set(t.sid, s); activas.add(t.sid); continue; }
      plan.push({ t, C: C && C.v === 1 ? C : null, L, firma, viejo: s || null });
    }
    // 3) public/info de las tiendas que cambiaron (una tanda).
    const infos = plan.length ? await varios(g, plan.map((x) => `stores/${x.t.sid}/public/info`)) : new Map();
    // 4) Qué tiendas se reconstruyen en esta ejecución: hasta PRESUPUESTO_PRODUCTOS productos (CPU acotada) y
    //    las subsolicitudes que quedan. El resto queda con su copia anterior y sigue en el próximo pedido.
    const elegidas = []; let prods = 0, bloquesN = 0;
    for (const x of plan) {
      const { t, C, L } = x, info = infos.get(`stores/${t.sid}/public/info`);
      x.info = info;
      if (!info || !info.enabled || info.susp || !info.slug) { if (info) activas.add(t.sid); continue; }
      activas.add(t.sid);
      if (info.alm) x.ids = L && L.n ? Array.from({ length: Math.min(L.n, 64) }, (_, i) => ['lista_d' + i, (L.h || '') + '/' + i]) : [];
      else {
        if (!C || !(C.n > 0)) { res.pendientes.push(info.slug); continue; }
        x.ids = Array.from({ length: Math.min(C.n, 64) }, (_, i) => ['cat_d' + i, (C.hd || [])[i] || '']);
      }
      x.falta = x.ids.filter(([id, h]) => !h || !BLOQUES.has(`${t.sid}/${id}/${h}`));
      const est = info.alm ? (L && L.count) || 50 * x.ids.length : (C && C.count) || 50 * x.ids.length;
      const sub = Math.ceil((bloquesN + x.falta.length) / TANDA_BLOQUES);
      if (elegidas.length && (prods + est > PRESUPUESTO_PRODUCTOS || g.sub + sub > PRESUPUESTO - 3)) {
        res.parcial = true; if (x.viejo) listo.set(t.sid, x.viejo); else res.pendientes.push(info.slug); continue;
      }
      elegidas.push(x); prods += est; bloquesN += x.falta.length;
    }
    // Todos los bloques que faltan, juntos, en tandas (no una por tienda).
    const rutas = elegidas.flatMap((x) => x.falta.map(([id]) => `stores/${x.t.sid}/public/${id}`));
    const docs = rutas.length ? await varios(g, rutas, TANDA_BLOQUES) : new Map();
    if (BLOQUES.size > 3000) BLOQUES.clear();
    for (const x of elegidas) {
      const { t, C, L, info } = x;
      for (const [id, h] of x.falta) { const d = docs.get(`stores/${t.sid}/public/${id}`) || {}; if (h) BLOQUES.set(`${t.sid}/${id}/${h}`, d); else x[id] = d; }
      const partes = x.ids.map(([id, h]) => (h && BLOQUES.get(`${t.sid}/${id}/${h}`)) || x[id] || {});
      const c = construir(t.sid, t.cfg, C, info, partes, L);
      const snap = { firma: x.firma, slug: info.slug, tj: c.tj, pj: c.pj };
      SNAP.set(t.sid, snap); listo.set(t.sid, snap); guardarSnap(ctx, ent.tipo, t.sid, snap);
    }
  } catch (e) {
    if (e instanceof Agotado) res.parcial = true; else res.errores.push(e.message);
    // Lo que no se pudo refrescar sigue con su copia anterior.
    for (const t of desdeGestion) if (!listo.has(t.sid) && SNAP.has(t.sid)) { listo.set(t.sid, SNAP.get(t.sid)); activas.add(t.sid); }
  }
  const vistas = new Set();
  res._snaps = [];
  for (const s of listo.values()) { if (vistas.has(s.slug)) continue; vistas.add(s.slug); res._snaps.push(s); }
  // Fase 4.2: renueva o da de baja los vínculos según lo que Gestión dice ahora. Solo si la lista feria/ se leyó
  // bien (un error nunca revoca) y si el verificador está configurado. No reactiva nada que no esté verificado.
  if (ctx.env && lista.ok && !res.errores.length) {
    try {
      const cfgV = V.configDesdeEnv(ctx.env, { entorno: ent, fetch: (...a) => { cuenta.sub++; return fetch(...a); } });
      if (V.habilitado(cfgV) && cuenta.sub < PRESUPUESTO) {
        const feriaPorSid = Object.fromEntries(desdeGestion.filter((x) => x.feria).map((x) => [x.sid, x.feria]));
        res.vinculos = await V.revisarTodos(cfgV, { feriaPorSid, activas });
      }
    } catch (e) { res.avisos = [`vínculos: ${e.message}`]; }
  }
  res.lecturas = lecturas.n - l0;
  res.subsolicitudes = cuenta.sub;
  // Para pruebas y para quien use armar() directamente: los objetos completos.
  Object.defineProperty(res, 'tiendas', { enumerable: true, get: () => res._snaps.map((s) => JSON.parse(s.tj)) });
  Object.defineProperty(res, 'publicaciones', { enumerable: true, get: () => res._snaps.flatMap((s) => (s.pj ? JSON.parse('[' + s.pj + ']') : [])) });
  return res;
}

// JSON armado pegando el texto de cada tienda (ya convertido): un refresco no vuelve a procesar lo que no cambió.
export function serializar(d) {
  const snaps = d._snaps || [];
  const { errores, pendientes, actualizado, parcial, lecturas: lect, subsolicitudes, avisos } = d;
  const cab = JSON.stringify({ actualizado, errores, pendientes, parcial, lecturas: lect, subsolicitudes, avisos });
  return cab.slice(0, -1) + `,"tiendas":[${snaps.map((s) => s.tj).join(',')}],"publicaciones":[${snaps.map((s) => s.pj).filter(Boolean).join(',')}]}`;
}

export async function onRequestGet({ request, env = {}, waitUntil }) {
  const ent = entorno(request.url, env);
  // Antes de mirar la caché o consultar Gestión: un despliegue sin entorno válido nunca accede a ningún catálogo.
  if (!ent) return responder(JSON.stringify({ tiendas: [], publicaciones: [], errores: [], modo: 'local' }), 0);
  const ahora = Date.now();
  if (memoria.cuerpo && ahora < memoria.vence) return responder(memoria.cuerpo, Math.round((memoria.vence - ahora) / 1000));
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const claveCache = new Request(new URL('/__cache/gestion-v6-' + ent.tipo, request.url).toString());
  if (cache) { const r = await cache.match(claveCache); if (r) return r; }
  const kv = env.GESTION_KV, kvClave = 'gestion-v6-' + ent.tipo;
  if (kv) {
    try { const g = await kv.get(kvClave, 'json'); if (g && g.vence > ahora && g.cuerpo) { memoria = g; return guardar(responder(g.cuerpo, Math.round((g.vence - ahora) / 1000))); } } catch { /* sigue */ }
  }
  // Un solo refresco a la vez en esta instancia: los pedidos que llegan mientras tanto esperan el mismo resultado
  // (o, si ya había una copia vencida, la reciben enseguida y el refresco sigue en segundo plano).
  if (!refrescando) {
    refrescando = (async () => {
      const d = await armar({ env, ent, cache, waitUntil });
      const ttl = d.errores.length || d.parcial ? 60 : MINUTOS * 60;
      const cuerpo = serializar(d);
      memoria = { t: Date.now(), cuerpo, vence: Date.now() + ttl * 1000 };
      if (kv && !d.errores.length && !d.parcial) { try { const p = kv.put(kvClave, JSON.stringify(memoria), { expirationTtl: 86400 }); if (waitUntil) waitUntil(p); } catch { /* nada */ } }
      return { cuerpo, ttl };
    })().finally(() => { refrescando = null; });
  }
  if (memoria.cuerpo) { if (waitUntil) waitUntil(refrescando.catch(() => {})); return responder(memoria.cuerpo, 30); }
  const { cuerpo, ttl } = await refrescando;
  return guardar(responder(cuerpo, ttl));
  function guardar(r) { if (cache && waitUntil) waitUntil(cache.put(claveCache, r.clone())); return r; }
}

function responder(cuerpo, segundos) {
  return new Response(cuerpo, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': segundos > 0 ? `public, max-age=${Math.min(300, segundos)}, s-maxage=${segundos}` : 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

export function _reiniciar() { memoria = { t: 0, cuerpo: '', vence: 0 }; SNAP.clear(); BLOQUES.clear(); refrescando = null; LISTA = { t: 0, docs: null, maxCa: 0, tipo: '' }; }
