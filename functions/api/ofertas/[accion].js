// Cloudflare Pages Function: /api/ofertas/<accion>  (fase 4.3, ver servidor/ofertas.js)
//   POST enviar  {comprador, version, sid, k, mensaje}  token del marketplace (vendedor con tienda de Gestión vinculada)
//   POST estado  {}                                     token del marketplace (comprador: estado de sus ofertas de Gestión)
// Solo para el propio sitio (mismo origen): no hay CORS. Sin OFERTAS_EMAIL/OFERTAS_PASS responde 503 (no habilitado).
import * as V from '../../../servidor/vinculo.js';
import * as O from '../../../servidor/ofertas.js';

const ACCIONES = { enviar: (c, b, t) => O.enviar(c, { ...b, token: t }), estado: (c, b, t) => O.estado(c, { token: t }) };
const resp = (cuerpo, estado) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequest({ request, env = {}, params }) {
  if (request.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  const fn = ACCIONES[params && params.accion];
  if (!fn) return resp({ error: 'No existe' }, 404);
  const cfg = V.configDesdeEnv(env);
  if (!O.habilitado(cfg)) return resp({ error: 'Las ofertas con productos de Pekeron Gestión todavía no están habilitadas.', codigo: 'deshabilitado' }, 503);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let b = {}; try { b = await request.json(); } catch { /* cuerpo vacío */ }
  try {
    return resp(await fn(cfg, b && typeof b === 'object' ? b : {}, token), 200);
  } catch (e) {
    if (e instanceof V.ErrorVinculo) return resp({ error: e.message, codigo: e.codigo }, e.estado);
    console.error('ofertas', e);
    return resp({ error: 'No se pudo completar. Probá de nuevo en un rato.', codigo: 'interno' }, 500);
  }
}
