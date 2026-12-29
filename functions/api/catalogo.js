// Cloudflare Pages Function: GET /api/catalogo   (fase 4.5: copia compartida del catálogo público)
// Las publicaciones DISPONIBLES más recientes (hasta MAX) en un solo JSON compartido por todos los visitantes de una
// ubicación de Cloudflare. Sin fotos: la miniatura es un enlace a /api/pfoto (inmutable). Así las lecturas de Firestore
// dependen de cuántas publicaciones CAMBIAN, no de cuánta gente mira.
//
// Sin cuenta técnica: lee lo mismo que cualquier visitante anónimo (las reglas solo dejan leer disponibles/vendidas).
//   - Refresco incremental cada MINUTOS (si alguien la pide): disponibles con `actualizado` > último visto
//     (índice disponibilidad + actualizado) y bajas nuevas (bajas/{id}: el dueño o un administrador la escribe al pausar,
//     vender, ocultar o borrar). Sin cambios: 2 lecturas.
//   - Lectura completa cada `intervaloCompleto` (adaptativo: ≤ ~6.000 lecturas por día), que además corrige cualquier
//     baja que no haya llegado (clientes viejos, reglas sin publicar, cambios desde la consola).
// La caché contiene SOLO información pública. Nunca se usa para autorizar nada (las ofertas se verifican contra la fuente).
import { entorno } from '../../servidor/entorno.js';

export const MAX = 1000;
const MINUTOS = 5, PRESUPUESTO = 12, LECTURAS_DIA_COMPLETAS = 6000;
const CAMPOS = ['uid', 'titulo', 'descripcion', 'precio', 'categoria', 'subcategoria', 'estado', 'disponibilidad', 'destacada', 'provincia', 'localidad',
  'barrio', 'tienda', 'tiendaNombre', 'vendedorNombre', 'whatsapp', 'variantes', 'stock', 'ultimas', 'creado', 'actualizado', 'nfotos', 'palabras'];

const CAMPOS_TIENDA = ['uid', 'nombre', 'descripcion', 'categoria', 'provincia', 'localidad', 'barrio', 'whatsapp', 'instagram', 'direccion', 'horario', 'creado', 'actualizado'];
let C = null;            // { tipo, pubs: Map(id → {c, a, j}), maxAct, maxBaja, tCompleta, cuerpo, vence, intervalo }
let refrescando = null;
export function _reiniciar() { C = null; refrescando = null; }
// Intervalo de la lectura completa: con N publicaciones, N lecturas cada vez. Entre 15 minutos y 6 horas.
export const intervaloCompleto = (n) => Math.min(6 * 60, Math.max(15, Math.ceil((Math.max(n, 1) * 24 * 60) / LECTURAS_DIA_COMPLETAS))) * 60000;

function valor(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor);
  if ('mapValue' in v) { const o = {}; for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = valor(x); return o; }
  return null;
}
const enc = encodeURIComponent;
function publica(id, f) {
  const o = { id };
  for (const k of CAMPOS) { const x = valor(f[k]); if (x !== null && x !== undefined) o[k] = x; }
  if (typeof o.descripcion === 'string' && o.descripcion.length > 400) o.descripcion = o.descripcion.slice(0, 400);
  if (Array.isArray(o.palabras)) o.palabras = o.palabras.slice(0, 60);
  const tiene = o.nfotos > 0 || (f.fotos && f.fotos.arrayValue && (f.fotos.arrayValue.values || []).length);
  o.fotos = tiene ? [`/api/pfoto?id=${enc(id)}&v=${enc(o.actualizado || o.creado || 0)}`] : [];
  return o;
}

// Tienda pública para las listas: sin portada y con el logo por enlace (la página de la tienda lee el documento completo).
function tiendaPublica(slug, f) {
  const o = { slug };
  for (const k of CAMPOS_TIENDA) { const x = valor(f[k]); if (x !== null && x !== undefined) o[k] = x; }
  if (typeof o.descripcion === 'string' && o.descripcion.length > 300) o.descripcion = o.descripcion.slice(0, 300);
  const logo = valor(f.logo);
  if (typeof logo === 'string' && logo.startsWith('data:image/')) o.logo = `/api/pfoto?t=${enc(slug)}&v=${enc(o.actualizado || 0)}`;
  return o;
}
async function consulta(ctx, sq) {
  if (ctx.sub >= PRESUPUESTO) throw new Error('presupuesto');
  ctx.sub++;
  const r = await ctx.fetch(`${ctx.base}:runQuery?key=${ctx.key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: sq }) });
  if (!r.ok) { const e = new Error('firestore ' + r.status); e.status = r.status; throw e; }
  const l = ((await r.json()) || []).filter((x) => x.document);
  ctx.lecturas += Math.max(1, l.length);
  return l.map((x) => ({ id: decodeURIComponent(x.document.name.split('/').pop()), f: x.document.fields || {} }));
}
const sel = (campos) => ({ fields: campos.map((f) => ({ fieldPath: f })) });
const igual = (campo, v) => ({ fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: { stringValue: v } } });
const mayor = (campo, n) => ({ fieldFilter: { field: { fieldPath: campo }, op: 'GREATER_THAN', value: { integerValue: String(Math.floor(n)) } } });

async function refrescar(ctx, tipo) {
  const ahora = Date.now();
  if (!C || C.tipo !== tipo) C = { tipo, pubs: null, tiendas: new Map(), fund: [], maxAct: 0, maxActT: 0, maxBaja: ahora, tCompleta: 0, intervalo: 15 * 60000 };
  const camposT = sel([...CAMPOS_TIENDA, 'logo']);
  const campos = sel([...CAMPOS, 'fotos']);
  let incremental = !!C.pubs && ahora - C.tCompleta < C.intervalo;
  if (incremental) {
    try {
      const [cambios, bajas, tiendas] = await Promise.all([
        consulta(ctx, { from: [{ collectionId: 'publicaciones' }], select: campos, where: { compositeFilter: { op: 'AND', filters: [igual('disponibilidad', 'disponible'), mayor('actualizado', C.maxAct)] } },
          orderBy: [{ field: { fieldPath: 'actualizado' } }], limit: 300 }),
        consulta(ctx, { from: [{ collectionId: 'bajas' }], where: mayor('at', C.maxBaja), orderBy: [{ field: { fieldPath: 'at' } }], limit: 300 }).catch(() => []),
        consulta(ctx, { from: [{ collectionId: 'tiendas' }], select: camposT, where: mayor('actualizado', C.maxActT), orderBy: [{ field: { fieldPath: 'actualizado' } }], limit: 100 }),
      ]);
      for (const t of tiendas) { const x = tiendaPublica(t.id, t.f); C.tiendas.set(t.id, JSON.stringify(x)); if (x.actualizado > C.maxActT) C.maxActT = x.actualizado; }
      for (const b of bajas) { C.pubs.delete(b.id); const at = valor(b.f.at); if (at > C.maxBaja) C.maxBaja = at; }
      for (const d of cambios) {
        const p = publica(d.id, d.f);
        C.pubs.set(d.id, { c: p.creado || 0, j: JSON.stringify(p) });
        if (p.actualizado > C.maxAct) C.maxAct = p.actualizado;
      }
      if (C.pubs.size > MAX) C.pubs = new Map([...C.pubs].sort((a, b) => b[1].c - a[1].c).slice(0, MAX));
    } catch (e) {
      if (e.message === 'presupuesto') throw e;
      // Sin el índice (disponibilidad + actualizado) u otro error: se sigue con la copia actual y la próxima lectura completa
      // llega a su hora (nunca una lectura completa cada 5 minutos).
      if (ahora - C.tCompleta < C.intervalo) { C.sinIncremental = true; C.vence = ahora + MINUTOS * 60000; return C.cuerpo; }
      incremental = false;
    }
  }
  if (!incremental) {
    const [l, tiendas, fund] = await Promise.all([
      consulta(ctx, { from: [{ collectionId: 'publicaciones' }], select: campos, where: igual('disponibilidad', 'disponible'),
        orderBy: [{ field: { fieldPath: 'creado' }, direction: 'DESCENDING' }], limit: MAX }),
      consulta(ctx, { from: [{ collectionId: 'tiendas' }], select: camposT, orderBy: [{ field: { fieldPath: 'actualizado' }, direction: 'DESCENDING' }], limit: 300 }),
      consulta(ctx, { from: [{ collectionId: 'fundadores' }], select: sel(['n']), limit: 100 }).catch(() => []),
    ]);
    C.tiendas = new Map(); C.maxActT = 0;
    for (const t of tiendas) { const x = tiendaPublica(t.id, t.f); C.tiendas.set(t.id, JSON.stringify(x)); if (x.actualizado > C.maxActT) C.maxActT = x.actualizado; }
    C.fund = fund.map((d) => [d.id, valor(d.f.n)]);
    C.pubs = new Map();
    C.maxAct = 0;
    for (const d of l) { const p = publica(d.id, d.f); C.pubs.set(d.id, { c: p.creado || 0, j: JSON.stringify(p) }); if (p.actualizado > C.maxAct) C.maxAct = p.actualizado; }
    C.tCompleta = ahora; C.maxBaja = Math.max(C.maxBaja, ahora - 60000);
    C.intervalo = intervaloCompleto(l.length);
  }
  const lista = [...C.pubs.values()].sort((a, b) => b.c - a.c);
  const tiendasL = [...C.tiendas.values()].map((j) => JSON.parse(j)).sort((a, b) => (b.actualizado || 0) - (a.actualizado || 0)).slice(0, 300);
  C.cuerpo = `{"v":1,"actualizado":${ahora},"completo":${lista.length < MAX},"total":${lista.length},"lecturas":${ctx.lecturas},"subsolicitudes":${ctx.sub},`
    + `"fundadores":${JSON.stringify(C.fund)},"tiendas":${JSON.stringify(tiendasL)},"publicaciones":[${lista.map((x) => x.j).join(',')}]}`;
  C.vence = ahora + MINUTOS * 60000; C.t = ahora;
  return C.cuerpo;
}

const responder = (cuerpo, seg, estado = 200) => new Response(cuerpo, { status: estado, headers: { 'content-type': 'application/json; charset=utf-8',
  'cache-control': seg > 0 ? `public, max-age=${Math.min(seg, 120)}` : 'no-store' } });

export async function onRequestGet({ request, env = {}, waitUntil }) {
  const ent = entorno(request.url, env);
  if (!ent) return responder('{"error":"No disponible en esta dirección.","codigo":"deshabilitado"}', 0, 404);
  if (env.CATALOGO_COMPARTIDO === '0') return responder('{"error":"Apagado.","codigo":"deshabilitado"}', 0, 503);
  const ahora = Date.now();
  // ?fresco=1: quien acaba de publicar o cambiar algo pide la copia al día (como mucho un refresco cada 30 s por instancia).
  const fresco = new URL(request.url).searchParams.get('fresco') === '1' && C && C.cuerpo && ahora - (C.t || 0) > 30000;
  if (fresco) C.vence = 0;
  if (C && C.tipo === ent.tipo && C.cuerpo && ahora < C.vence) return responder(C.cuerpo, Math.round((C.vence - ahora) / 1000));
  const ctx = { fetch: (...a) => fetch(...a), base: `${env.FS_BASE || 'https://firestore.googleapis.com/v1'}/projects/${ent.feria.proyecto}/databases/(default)/documents`, key: ent.feria.key, sub: 0, lecturas: 0 };
  if (!refrescando) refrescando = refrescar(ctx, ent.tipo).finally(() => { refrescando = null; });
  // Con una copia anterior, se responde enseguida y el refresco sigue en segundo plano.
  if (C && C.tipo === ent.tipo && C.cuerpo && !fresco) { if (waitUntil) waitUntil(refrescando.catch(() => {})); return responder(C.cuerpo, 30); }
  try { return responder(await refrescando, MINUTOS * 60); }
  catch (e) { console.error('catalogo', e); return responder('{"error":"No se pudo armar el catálogo.","codigo":"interno"}', 0, 503); }
}
