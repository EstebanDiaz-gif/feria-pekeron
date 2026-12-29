// Cloudflare Pages Function: GET /api/gestion-diag?tienda=<link de la tienda en Gestión>   (fase 4.5)
// Diagnóstico de por qué una tienda de Pekeron Gestión no aparece (o aparece "pendiente") en el marketplace.
// Solo lee documentos PÚBLICOS de Gestión (los mismos que lee cualquiera que abre el catálogo): slugs/{link},
// feria/{sid}, stores/{sid}/public/info (solo enabled/alm/susp) y stores/{sid}/public/cat (cabecera: cantidad y fecha).
// No lee stock, costos, ventas ni datos de clientes, y no escribe nada. 2 subsolicitudes y hasta 4 lecturas.
import * as V from '../../servidor/vinculo.js';
import { entorno } from '../../servidor/entorno.js';
import { crearLimite } from '../../servidor/limite.js';

const POR_IP = crearLimite({ max: 30, minutos: 10 });
export function _reiniciar() { POR_IP.reiniciar(); }

const responder = (o, estado = 200) => new Response(JSON.stringify(o), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function diagnosticar(cfg, slug) {
  const s = await V.leerDoc(cfg, cfg.G, 'slugs/' + slug);
  if (!s || !s.sid) return { tienda: slug, existe: false, listo: false, pasos: ['No existe ninguna tienda de Gestión con el link "' + slug + '". Revisá el link en Gestión → Ajustes → Catálogo.'] };
  const sid = String(s.sid);
  const m = await V.leerVarios(cfg, cfg.G, ['feria/' + sid, `stores/${sid}/public/info`, `stores/${sid}/public/cat`]);
  const fe = m.get('feria/' + sid), info = m.get(`stores/${sid}/public/info`) || {}, cab = m.get(`stores/${sid}/public/cat`);
  const r = {
    tienda: slug, existe: true,
    feria: fe ? { inscripta: true, localidad: String(fe.loc || ''), categoria: String(fe.cat || ''), avisoCambios: typeof fe.ca === 'number' ? fe.ca : 0, conectada: !!fe.fu } : { inscripta: false },
    catalogo: { activo: info.enabled === true, almacen: info.alm === true, suspendido: !!info.susp },
    resumen: cab ? { publicado: true, productos: Number(cab.count) || 0, bloques: Number(cab.n) || 0, actualizado: Number(cab.at) || 0, encendido: cab.on !== false } : { publicado: false },
    pasos: [],
  };
  if (!r.catalogo.activo) r.pasos.push('El catálogo de la tienda está apagado: en Gestión → Ajustes, activá "Catálogo para tus clientes".');
  if (r.catalogo.suspendido) r.pasos.push('El catálogo está suspendido.');
  if (!fe) r.pasos.push('La tienda no está sumada a la Feria: en Gestión → Ajustes → Feria Pekerón, marcá "Mostrar mis productos en la Feria" y tocá Guardar.');
  if (r.catalogo.almacen) r.pasos.push('Es un almacén: su catálogo usa la lista de precios, que el marketplace todavía no muestra.');
  else if (!cab) r.pasos.push('Falta el catálogo resumido: abrí Gestión con una cuenta de administrador, dejala abierta un par de minutos con conexión (o tocá "Publicar ahora" en Ajustes → Feria Pekerón, con la versión nueva).');
  else if (cab.on === false) r.pasos.push('El catálogo resumido está apagado (se publicó con el catálogo desactivado).');
  else if (!r.resumen.productos) r.pasos.push('El catálogo resumido no tiene productos visibles: revisá que tengan precio y stock mayor a cero y que no estén ocultos.');
  r.listo = r.pasos.length === 0;
  if (r.listo) r.pasos.push('Todo en orden: la tienda debería verse en el marketplace (los cambios tardan hasta 15 minutos).');
  return r;
}

export async function onRequestGet({ request, env = {} }) {
  const ent = entorno(request.url, env);
  if (!ent) return responder({ error: 'No disponible en esta dirección.' }, 404);
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (!POR_IP.tomar(ip)) return responder({ error: 'Demasiadas consultas. Probá en unos minutos.' }, 429);
  const slug = String(new URL(request.url).searchParams.get('tienda') || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return responder({ error: 'Indicá el link de la tienda: /api/gestion-diag?tienda=mitienda' }, 400);
  try {
    return responder(await diagnosticar(V.configDesdeEnv(env, { entorno: ent }), slug));
  } catch (e) {
    console.error('gestion-diag', e);
    return responder({ error: 'No se pudo consultar Gestión ahora. Probá de nuevo en un rato.' }, 503);
  }
}
