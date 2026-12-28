// Cloudflare Pages Function: /api/ofertas/<accion>  (fase 4.3, ver servidor/ofertas.js)
//   POST enviar  {comprador, version, sid, k, mensaje}  token del marketplace (vendedor con tienda de Gestión vinculada)
//   POST estado  {ids?}                                 token del marketplace (comprador: estado de hasta 30 ofertas de Gestión)
// Solo para el propio sitio (mismo origen): no hay CORS. Sin OFERTAS_EMAIL/OFERTAS_PASS responde 503 (no habilitado).
import * as V from '../../../servidor/vinculo.js';
import * as O from '../../../servidor/ofertas.js';
import { entorno } from '../../../servidor/entorno.js';

const ACCIONES = { enviar: (c, b, t, ip) => O.enviar(c, { ...b, token: t, ip }), estado: (c, b, t, ip) => O.estado(c, { token: t, ids: b.ids, ip }) };
const resp = (cuerpo, estado) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequest({ request, env = {}, params }) {
  if (request.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  const fn = ACCIONES[params && params.accion];
  if (!fn) return resp({ error: 'No existe' }, 404);
  // Fase 4.4: solo en producción o en un entorno de pruebas configurado (servidor/entorno.js); si no, nada.
  const ent = entorno(request.url, env);
  const cfg = V.configDesdeEnv(env, { entorno: ent });
  if (!ent || !O.habilitado(cfg)) return resp({ error: 'Las ofertas con productos de Pekeron Gestión todavía no están habilitadas.', codigo: 'deshabilitado' }, 503);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let b = {}; try { b = await request.json(); } catch { /* cuerpo vacío */ }
  try {
    return resp(await fn(cfg, b && typeof b === 'object' ? b : {}, token, request.headers.get('cf-connecting-ip') || ''), 200);
  } catch (e) {
    if (e instanceof V.ErrorVinculo) return resp({ error: e.message, codigo: e.codigo }, e.estado);
    console.error('ofertas', e);
    return resp({ error: 'No se pudo completar. Probá de nuevo en un rato.', codigo: 'interno' }, 500);
  }
}
