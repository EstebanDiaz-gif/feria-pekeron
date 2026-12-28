// Cloudflare Pages Function: /api/vinculo/<accion>  (fase 4.2, ver servidor/vinculo.js)
//   POST pedir                {slug}  token del marketplace
//   POST estado               {}      token del marketplace
//   POST desvincular          {sid}   token del marketplace
//   POST ver | confirmar      {codigo} token de Pekeron Gestión (administrador)
//   POST desvincular-gestion  {sid}   token de Pekeron Gestión (administrador)
// El token va en "Authorization: Bearer …". Sin VERIF_EMAIL/VERIF_PASS/VINCULO_PIMIENTA responde 503 (no habilitado).
import * as V from '../../../servidor/vinculo.js';
import { entorno } from '../../../servidor/entorno.js';
import { crearLimite } from '../../../servidor/limite.js';

// Fase 4.4: freno por IP en memoria ANTES de verificar tokens o leer Firestore (los límites con Firestore cuestan
// lecturas y escrituras; este no). Los límites de intentos de la fase 4.2 siguen igual.
const POR_IP = crearLimite({ max: 60, minutos: 10 });

// Pekeron Gestión llama desde sus propios dominios (los mismos que acepta su servidor de pagos).
const ORIGENES_GESTION = ['https://pekeronapp.com', 'https://www.pekeronapp.com', 'https://estebandiaz-gif.github.io', 'https://pekeron-pruebas.pages.dev'];
const ACCIONES = {
  pedir: (c, b, t, ip) => V.pedir(c, { token: t, slug: b.slug, ip }),
  estado: (c, b, t) => V.estado(c, { token: t }),
  desvincular: (c, b, t) => V.desvincularVendedor(c, { token: t, sid: b.sid }),
  ver: (c, b, t, ip) => V.ver(c, { token: t, codigo: b.codigo, ip }),
  confirmar: (c, b, t, ip) => V.confirmar(c, { token: t, codigo: b.codigo, ip }),
  'desvincular-gestion': (c, b, t) => V.desvincularGestion(c, { token: t, sid: b.sid }),
};

function cors(request, env) {
  const o = request.headers.get('origin') || '';
  const extra = String(env.ORIGENES_GESTION_EXTRA || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (![...ORIGENES_GESTION, ...extra].includes(o)) return {};
  return { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'origin' };
}
const resp = (cuerpo, estado, h) => new Response(JSON.stringify(cuerpo), { status: estado, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, h) });

export async function onRequest({ request, env = {}, params }) {
  const h = cors(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (request.method !== 'POST') return resp({ error: 'Método no permitido' }, 405, h);
  const fn = ACCIONES[params && params.accion];
  if (!fn) return resp({ error: 'No existe' }, 404, h);
  const ent = entorno(request.url, env);
  const cfg = V.configDesdeEnv(env, { entorno: ent });
  if (!ent || !V.habilitado(cfg)) return resp({ error: 'La conexión con Pekeron Gestión todavía no está habilitada.', codigo: 'deshabilitado' }, 503, h);
  if (!POR_IP.tomar(request.headers.get('cf-connecting-ip') || '')) return resp({ error: 'Demasiados pedidos seguidos. Esperá unos minutos.', codigo: 'intentos' }, 429, h);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let b = {}; try { b = await request.json(); } catch { /* cuerpo vacío */ }
  try {
    return resp(await fn(cfg, b || {}, token, request.headers.get('cf-connecting-ip') || ''), 200, h);
  } catch (e) {
    if (e instanceof V.ErrorVinculo) return resp({ error: e.message, codigo: e.codigo }, e.estado, h);
    console.error('vinculo', e);
    return resp({ error: 'No se pudo completar. Probá de nuevo en un rato.', codigo: 'interno' }, 500, h);
  }
}
