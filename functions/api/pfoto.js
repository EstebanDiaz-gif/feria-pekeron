// Cloudflare Pages Function: GET /api/pfoto?id=<publicación>&v=<versión>   (fase 4.5)
// Miniatura de una publicación del marketplace para la copia compartida del catálogo (/api/catalogo).
// Lee la publicación como cualquier visitante anónimo (las reglas no dejan leer las pausadas: dan 404), con una sola
// subsolicitud y solo el campo `fotos`. La versión va en la dirección: cuando la publicación cambia, cambia el enlace,
// así que la respuesta se guarda 1 año (navegador y caché de Cloudflare) y casi nunca se vuelve a leer Firestore.
import { entorno } from '../../servidor/entorno.js';

const TIPOS = { 'image/jpeg': 1, 'image/webp': 1, 'image/png': 1 };
const no = (estado) => new Response('', { status: estado, headers: { 'cache-control': estado === 404 ? 'public, max-age=300' : 'no-store' } });

export async function onRequestGet({ request, env = {}, waitUntil }) {
  const ent = entorno(request.url, env);
  if (!ent) return no(404);
  const u = new URL(request.url), id = u.searchParams.get('id') || '', v = u.searchParams.get('v') || '';
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id) || !/^[0-9]{0,15}$/.test(v)) return no(400);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const clave = new Request(`${u.origin}/api/pfoto?id=${id}&v=${v}`);
  if (cache) { const r = await cache.match(clave); if (r) return r; }
  const base = `${env.FS_BASE || 'https://firestore.googleapis.com/v1'}/projects/${ent.feria.proyecto}/databases/(default)/documents`;
  const r = await fetch(`${base}/publicaciones/${id}?mask.fieldPaths=fotos&key=${ent.feria.key}`);
  if (r.status === 404 || r.status === 403) return no(404);
  if (!r.ok) return no(503);
  const d = await r.json().catch(() => ({}));
  const f = (((d.fields || {}).fotos || {}).arrayValue || {}).values || [];
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec((f[0] && f[0].stringValue) || '');
  if (!m || !TIPOS[m[1]]) return no(404);
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  const res = new Response(bin, { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  if (cache && waitUntil) waitUntil(cache.put(clave, res.clone()));
  return res;
}
