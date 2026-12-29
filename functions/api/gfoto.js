// Cloudflare Pages Function: GET /api/gfoto  (fase 4.4)
// Fotos y logos de los catálogos de Pekeron Gestión, fuera del JSON de /api/gestion.
//   ?s=sid&b=bloque&h=hash&k=clave   miniatura del catálogo resumido (public/cat_i{b})
//   ?s=sid&L=1&h=hash&k=id           foto de la lista de precios de un almacén (public/lista_i*)
//   ?s=sid&logo=1&h=huella           logo de la tienda (public/info.logo)
// La dirección lleva el hash del bloque: si la foto cambia, cambia la dirección. Por eso se guarda un año en el
// navegador y en Cloudflare, y casi nunca se vuelve a leer Firestore. Al leer un bloque se guardan en la caché
// TODAS sus fotos (una lectura sirve para todas las del bloque). Solo lectura pública de Gestión.
import { entorno } from '../../servidor/entorno.js';

const MAX_POR_BLOQUE = 30;   // fotos que se guardan en caché por cada bloque leído (subsolicitudes de caché)
const sidOk = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const enc = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
function imagen(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const bin = atob(m[2]), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Response(u8, { headers: { 'content-type': 'image/' + m[1], 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}
const nada = () => new Response(null, { status: 404, headers: { 'cache-control': 'public, max-age=600' } });

export async function onRequestGet({ request, env = {}, waitUntil }) {
  const ent = entorno(request.url, env);
  if (!ent) return nada();
  const u = new URL(request.url), p = u.searchParams, sid = p.get('s'), h = p.get('h') || '';
  if (!sidOk(sid) || h.length > 400) return nada();
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  // Clave canónica (mismo orden y codificación que las direcciones que arma /api/gestion).
  const canon = p.get('logo') ? enc({ s: sid, logo: 1, h }) : p.get('L') ? enc({ s: sid, L: 1, h, k: p.get('k') || '' }) : enc({ s: sid, b: p.get('b'), h, k: p.get('k') || '' });
  const claveReq = new Request(u.origin + '/api/gfoto?' + canon);
  if (cache) { const r = await cache.match(claveReq); if (r) return r; }
  const base = (env.FS_BASE || 'https://firestore.googleapis.com/v1') + `/projects/${ent.gestion.proyecto}/databases/(default)/documents/stores/${sid}/public/`;
  const leer = async (id) => { const r = await fetch(base + id + '?key=' + ent.gestion.key); return r.ok ? r.json() : null; };
  const str = (v) => (v && v.stringValue) || '';
  let foto = null; const otras = [];
  try {
    if (p.get('logo')) {
      const d = await leer('info'); foto = str(d && d.fields && d.fields.logo);
    } else if (p.get('L')) {
      // Fase 4.5: antes se leía bloque por bloque hasta encontrar la foto (hasta 64 subsolicitudes). Ahora la cabecera y
      // TODOS los bloques de fotos se piden en una sola tanda (batchGet: 2 subsolicitudes en total) y las fotos de la lista
      // quedan en la caché de esta ubicación (hasta MAX_LISTA): la próxima foto de esa lista no lee Firestore.
      const k = p.get('k') || '', L = await leer('lista'), ni = Math.min(Number((L && L.fields && L.fields.ni && L.fields.ni.integerValue) || 0), 64);
      if (ni > 0) {
        const raiz = `projects/${ent.gestion.proyecto}/databases/(default)/documents/stores/${sid}/public/`;
        const r = await fetch((env.FS_BASE || 'https://firestore.googleapis.com/v1') + `/projects/${ent.gestion.proyecto}/databases/(default)/documents:batchGet?key=${ent.gestion.key}`,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ documents: Array.from({ length: ni }, (_, i) => raiz + 'lista_i' + i) }) });
        const docs = r.ok ? await r.json() : [];
        for (const x0 of docs || []) {
          const d = x0 && x0.found;
          for (const x of (d && d.fields && d.fields.f && d.fields.f.arrayValue.values) || []) {
            const f = x.mapValue.fields, id = String(valorSimple(f.i)), img = str(f.f);
            if (id === k) foto = img; else if (otras.length < MAX_LISTA) otras.push([enc({ s: sid, L: 1, h, k: id }), img]);
          }
        }
      }
    } else {
      const b = Number(p.get('b')), k = p.get('k') || '';
      if (!Number.isInteger(b) || b < 0 || b > 255) return nada();
      const d = await leer('cat_i' + b);
      for (const x of (d && d.fields && d.fields.f && d.fields.f.arrayValue.values) || []) {
        const f = x.mapValue.fields, kk = str(f.k), img = str(f.f);
        if (kk === k) foto = img; else if (otras.length < MAX_POR_BLOQUE) otras.push([enc({ s: sid, b, h, k: kk }), img]);
      }
    }
  } catch { return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } }); }
  const r = imagen(foto);
  if (!r) return nada();
  // Las demás fotos del mismo bloque quedan listas en la caché (sin leer Firestore de nuevo).
  if (cache && waitUntil) {
    waitUntil(Promise.all([cache.put(claveReq, r.clone()), ...otras.map(([qs, img]) => { const x = imagen(img); return x ? cache.put(new Request(u.origin + '/api/gfoto?' + qs), x) : null; })]).catch(() => {}));
  }
  return r;
}
const MAX_LISTA = 200;
function valorSimple(v) { return v ? (v.stringValue ?? v.integerValue ?? v.doubleValue ?? '') : ''; }
