// Ofertas con productos de Pekeron Gestión (fase 4.3). Lo usa functions/api/ofertas/[accion].js.
//
// Un comerciante con su tienda de Gestión vinculada (fase 4.2) responde una solicitud eligiendo un producto de su
// catálogo. El navegador solo dice QUÉ producto (tienda sid + clave k) y un mensaje: todo lo demás lo decide este
// servidor, en el momento, con datos que no vienen del navegador:
//   - identidad del vendedor (token del marketplace: firma, vencimiento, cuenta viva, sesión no revocada);
//   - perfil del vendedor y que la solicitud no sea suya;
//   - vínculo vigente con esa tienda o sucursal (leído con el token del propio vendedor);
//   - autorización actual en Gestión (feria/{sid}.fu y .fg siguen apuntando a este vínculo; tienda encendida);
//   - producto publicado ahora en el catálogo público de ESA tienda (visible, no "no mostrar en Pekeron", no de
//     ejemplo, con precio; los productos sin stock no se publican), y talle disponible si la solicitud lo pide;
//   - solicitud abierta, vigente y con la versión que vio el vendedor; categoría y zona de la tienda iguales;
//   - precio = precio de lista del catálogo + recargo nocturno si la tienda lo muestra en el catálogo, y que no
//     supere el presupuesto del comprador. No hay precio ni descuento elegido por el vendedor.
// La oferta la escribe una cuenta técnica ("cuenta de ofertas") que, por reglas, solo puede escribir ofertas
// solicitudes/{comprador}/ofertas/g_{sid} y leer vínculos; las reglas vuelven a comprobar vínculo, solicitud,
// versión y presupuesto en la misma escritura. El vendedor no puede escribir esas ofertas por su cuenta.
//
// Nada se escribe en Gestión: no se descuenta stock, no se reserva ni se registra una venta.
import * as V from './vinculo.js';
import { normalizar } from '../js/lib/util.js';
import { crearLimite } from './limite.js';

const falla = (estado, codigo, mensaje) => { throw new V.ErrorVinculo(estado, codigo, mensaje); };
export const habilitado = (cfg) => !!(cfg.ofertEmail && cfg.ofertPass);
const tokenOfertas = (cfg) => V.tokenCuenta(cfg, cfg.ofertEmail, cfg.ofertPass, 'ofertas', 'Las ofertas con productos de Pekeron Gestión no están disponibles en este momento.');
const CATS = ['ropa', 'tecnologia', 'hogar', 'herramientas', 'vehiculos', 'belleza', 'bebes', 'deportes', 'almacen', 'mascotas', 'servicios', 'otros'];
const DIA = 86400000;
export const LIMITE = { envios: 20, minutos: 10 };   // por vendedor, por instancia del servidor

// ---------- Identificador canónico ----------
// Producto de Gestión = (sid, k). sid identifica la tienda o sucursal (cada sucursal es su propia tienda en Gestión).
// k: catálogo resumido → la clave del producto (public/cat_d*.p[].k); almacén → 'l:' + id de la lista de precios.
// La oferta se guarda en ofertas/g_{sid}: una por tienda o sucursal y solicitud (dos tiendas de la misma cuenta
// no se pisan) y nunca choca con las ofertas de vendedores independientes (ofertas/{uid}).
// El id público (enlaces, favoritos) no cambia: g-{slug}-{k codificada} o g-{slug}-{id de lista}.
export const idOferta = (sid) => 'g_' + sid;
export function idPublico(slug, k) {
  return k.startsWith('l:') ? `g-${slug}-${k.slice(2)}` : `g-${slug}-${encodeURIComponent(k).slice(0, 120)}`;
}

// Mismo reparto que catpub.js de Gestión: cada producto va al bloque hash(k) % n. Así se lee un solo bloque.
export function hashK(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// ---------- Recargo nocturno (igual que el catálogo de Gestión, con la hora de Argentina) ----------
export const minutoArgentina = (ms) => ((Math.floor(ms / 60000) - 180) % 1440 + 1440) % 1440;
const minutos = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export function recargoActivo(noc, ms) {
  if (!noc || !noc.cat || !(+noc.p > 0)) return false;          // solo si la tienda lo muestra en su catálogo
  const manual = noc.man && (!(+noc.mh) || ms < +noc.mh);
  if (manual && noc.man === 'on') return true;
  if ((manual && noc.man === 'off') || !noc.auto) return false;
  const d = minutos(noc.desde), h = minutos(noc.hasta);
  if (d == null || h == null || d === h) return false;
  const m = minutoArgentina(ms);
  return d < h ? m >= d && m < h : m >= d || m < h;
}
export function conRecargo(precio, noc) {
  const v = (+precio || 0) * (1 + (+noc.p || 0) / 100), r = +noc.red || 0;
  return r > 0 ? Math.ceil(v / r - 1e-9) * r : Math.round(v);
}
export function precioOferta(base, info, ms) {
  const noc = info && info.noc;
  return recargoActivo(noc, ms) ? { precio: conRecargo(base, noc), recargo: +noc.p } : { precio: Math.round(base), recargo: 0 };
}

// ---------- Lectura pública de Gestión (lo mismo que ve cualquier visitante del catálogo) ----------
const BLOQUES = new Map();   // bloques por hash: no cambian mientras su hash no cambie
async function bloque(cfg, sid, id, h) {
  const k = `${sid}/${id}/${h}`;
  if (h && BLOQUES.has(k)) return BLOQUES.get(k);
  const d = (await V.leerDoc(cfg, cfg.G, `stores/${sid}/public/${id}`)) || {};
  if (BLOQUES.size > 500) BLOQUES.clear();
  if (h) BLOQUES.set(k, d);
  return d;
}
export function _reiniciar() { BLOQUES.clear(); ENVIOS.reiniciar(); POR_IP.reiniciar(); ESTADOS_UID.reiniciar(); }

// Devuelve { tienda, producto } o lanza un error con el motivo. Sin caché para tienda, cabecera e info: así un
// producto que se ocultó, se borró o se quedó sin stock deja de poder ofertarse en cuanto Gestión lo publica.
export async function productoGestion(cfg, sid, k) {
  // Fase 4.4: los tres documentos en una sola subsolicitud.
  const m = await V.leerVarios(cfg, cfg.G, ['feria/' + sid, `stores/${sid}/public/info`, `stores/${sid}/public/cat`]);
  const fe = m.get('feria/' + sid), info = m.get(`stores/${sid}/public/info`), C = m.get(`stores/${sid}/public/cat`);
  return productoDe(cfg, sid, k, fe, info, C);
}
// Con los documentos de la tienda ya leídos (sirve para una oferta o para varias juntas).
async function productoDe(cfg, sid, k, fe, info, C, bloquesLeidos) {
  if (!fe) falla(409, 'tienda', 'Esta tienda ya no está en el marketplace.');
  if (!info || !info.enabled || info.susp || !info.slug) falla(409, 'tienda', 'El catálogo de esta tienda está apagado.');
  const tienda = {
    sid, slug: String(info.slug), nombre: String(info.name || info.slug).slice(0, 60),
    wa: String(((info.was || []).find((x) => x && x.w) || {}).w || info.wa || '').slice(0, 30),
    provincia: String(fe.prov || 'Tucumán').slice(0, 40), localidad: String(fe.loc || '').slice(0, 60),
    categoria: CATS.includes(fe.cat) ? fe.cat : 'otros', fu: fe.fu || '', fg: fe.fg || '', info,
  };
  let producto = null;
  if (info.alm) {
    if (!k.startsWith('l:')) falla(409, 'producto', 'Ese producto ya no está disponible.');
    const id = k.slice(2), L = await V.leerDoc(cfg, cfg.G, `stores/${sid}/public/lista`);
    for (let i = 0; L && i < Math.min(L.n || 0, 64) && !producto; i++) {
      const x = ((await bloque(cfg, sid, 'lista_d' + i, L.h ? L.h + '/' + i : '')).p || []).find((y) => String(y.i) === id);
      if (x && x.p > 0 && !(x.q != null && x.q <= 0 && !x.w)) producto = { k, titulo: String(x.n || ''), base: x.p, talles: [] };
    }
  } else {
    if (k.startsWith('l:') || !C || C.v !== 1 || C.on === false || !(C.n > 0)) falla(409, 'producto', 'Ese producto ya no está disponible.');
    const i = parseInt(hashK(k), 36) % C.n, h = (C.hd || [])[i] || '';
    const b = (bloquesLeidos && bloquesLeidos.get(`${sid}/cat_d${i}/${h}`)) || await bloque(cfg, sid, 'cat_d' + i, h);
    const x = ((b || {}).p || []).find((y) => y && y.k === k);
    if (x && !x.nf && !x.dm && (x.pn || x.pm)) producto = { k, titulo: String(x.n || ''), base: x.pn || x.pm, talles: (x.z || []).map(String) };
  }
  if (!producto || !producto.titulo) falla(409, 'producto', 'Ese producto ya no está disponible.');
  producto.id = idPublico(tienda.slug, k);
  return { tienda, producto };
}

// ---------- Datos de entrada ----------
const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
function entrada(b) {
  const comprador = txt(b.comprador, 128), version = txt(b.version, 12), sid = txt(b.sid, 128), k = typeof b.k === 'string' ? b.k : '';
  const mensaje = typeof b.mensaje === 'string' ? b.mensaje.trim() : '';
  if (!comprador || /[/]/.test(comprador) || !/^[a-z0-9]{12}$/.test(version)) falla(400, 'datos', 'La solicitud ya no está disponible. Actualizá la pantalla.');
  if (!sid || /[/]/.test(sid) || !k || k.length > 200) falla(400, 'datos', 'Elegí un producto de tu tienda.');
  if (mensaje.length > 300) falla(400, 'datos', 'El mensaje admite hasta 300 caracteres.');
  return { comprador, version, sid, k, mensaje };
}
const ENVIOS = crearLimite({ max: LIMITE.envios, minutos: LIMITE.minutos });
const POR_IP = crearLimite({ max: 60, minutos: 10 });          // antes de verificar el token (no gasta nada)
const ESTADOS_UID = crearLimite({ max: 30, minutos: 10 });
function frenar(cfg, uid) { if (!ENVIOS.tomar(uid, cfg.ahora())) falla(429, 'intentos', 'Enviaste muchas ofertas seguidas. Esperá unos minutos.'); }
function frenarIp(cfg, ip) { if (!POR_IP.tomar(ip, cfg.ahora())) falla(429, 'intentos', 'Demasiados pedidos seguidos. Esperá unos minutos.'); }
async function leer(cfg, ruta, token, codigo, mensaje) {
  try { return await V.leerDoc(cfg, cfg.F, ruta, token); }
  catch (e) { if (e.status === 403) falla(409, codigo, mensaje); throw e; }
}
const vigenteSol = (s, ahora) => !!s && s.estado === 'abierta' && s.creado > 0 && ahora - s.creado < (s.paraHoy ? DIA : 7 * DIA);
const canal = (x) => [x.provincia, x.localidad, x.categoria].map(normalizar).join('|');

// ---------- Enviar (o actualizar) una oferta ----------
export async function enviar(cfg, b = {}) {
  frenarIp(cfg, b.ip);
  const u = await V.verificarToken(cfg, b.token, 'feria');
  const d = entrada(b);
  if (d.comprador === u.uid) falla(400, 'propia', 'No podés responder a tu propia solicitud.');
  frenar(cfg, u.uid);
  const ahora = cfg.ahora();
  const SOL = 'Esta solicitud ya se cerró o venció.';
  // En paralelo, pero los errores se informan en orden: perfil, vínculo, solicitud.
  const lecturas = await Promise.allSettled([
    leer(cfg, 'usuarios/' + u.uid, b.token, 'perfil', 'Completá tu cuenta para ofertar.'),
    leer(cfg, 'vinculos/' + V.idVinculo(d.sid), b.token, 'vinculo', 'Esa tienda no está conectada a tu cuenta.'),
    leer(cfg, 'solicitudes/' + d.comprador, b.token, 'solicitud', SOL),
  ]);
  const valor = (x) => { if (x.status === 'rejected') throw x.reason; return x.value; };
  if (!valor(lecturas[0])) falla(403, 'perfil', 'Completá tu cuenta para ofertar.');
  const v = valor(lecturas[1]), sol = valor(lecturas[2]);
  if (!v || v.uid !== u.uid || !V.vigenteV(v, ahora)) falla(403, 'vinculo', 'La conexión con esa tienda venció o se desconectó. Volvé a conectarla desde Mi negocio.');
  if (!vigenteSol(sol, ahora)) falla(409, 'solicitud', SOL);
  if (sol.version !== d.version) falla(409, 'version', 'El comprador cambió su solicitud. Actualizá la pantalla.');
  let g;
  try { g = await productoGestion(cfg, d.sid, d.k); }
  catch (e) { if (e instanceof V.ErrorVinculo) throw e; falla(503, 'verificacion', 'No pudimos verificar tu producto con Pekeron Gestión. No se envió la oferta: probá de nuevo en un rato.'); }
  const { tienda, producto } = g;
  // La autorización tiene que seguir vigente en Gestión, para esta cuenta y este mismo vínculo.
  if (tienda.fu !== u.uid || tienda.fg !== v.fg) falla(403, 'vinculo', 'Pekeron Gestión ya no autoriza esta conexión. Volvé a conectar la tienda desde Mi negocio.');
  if (canal(tienda) !== canal(sol) || tienda.categoria !== sol.categoria) falla(409, 'zona', 'Esa tienda no está en la zona o categoría que pidió el comprador.');
  if (sol.talle && !producto.talles.some((z) => normalizar(z) === normalizar(sol.talle))) falla(409, 'talle', `No hay talle ${sol.talle} publicado para ese producto.`);
  const { precio, recargo } = precioOferta(producto.base, tienda.info, ahora);
  if (!(precio > 0) || precio > 1000000000) falla(409, 'producto', 'Ese producto no tiene un precio válido en tu catálogo.');
  if (sol.presupuesto && precio > sol.presupuesto) falla(409, 'presupuesto', `El precio de tu catálogo supera el presupuesto del comprador.`);
  const oferta = {
    version: d.version, producto: producto.id, precio, mensaje: d.mensaje, origen: 'gestion', vendedor: u.uid, sid: d.sid, k: d.k,
    slug: tienda.slug, tienda: tienda.nombre, titulo: producto.titulo.slice(0, 120), localidad: tienda.localidad, provincia: tienda.provincia,
    categoria: tienda.categoria, wa: tienda.wa, talle: sol.talle ? String(sol.talle).slice(0, 20) : '', recargo,
  };
  const ot = await tokenOfertas(cfg);
  try {
    await V.commit(cfg, cfg.F, ot, [V.escribirConHora(cfg, cfg.F, `solicitudes/${d.comprador}/ofertas/${idOferta(d.sid)}`, oferta, 'creado')]);
  } catch (e) {
    // Las reglas vuelven a mirar solicitud, versión, presupuesto y vínculo: si algo cambió en el medio, se rechaza.
    if (e.status === 403) falla(409, 'solicitud', 'La solicitud o la conexión cambió mientras enviabas. Actualizá la pantalla.');
    throw e;
  }
  return { ok: true, oferta: { id: idOferta(d.sid), precio, recargo, tienda: tienda.nombre, titulo: oferta.titulo, producto: producto.id } };
}

// ---------- Estado de las ofertas integradas que recibió el comprador ----------
// Para cada oferta de Gestión: ¿sigue vigente el vínculo, el producto sigue publicado y con el talle ofertado?
//   estado 'disponible'     se puede consultar.
//   estado 'no-disponible'  definitivo (motivo: producto, talle, vinculo, tienda): el producto o la tienda ya no están.
//   estado 'sin-verificar'  no se pudo comprobar ahora (error de conexión): no se muestra como disponible, pero
//                           tampoco como perdida; se reintenta después.
// Fase 4.4: hasta 30 ofertas por pedido (el comprador manda los ids que está viendo; con más de 30 ofertas pide de
// a tandas). Todo se lee agrupado: vínculos en una subsolicitud, tiendas en otra y bloques en otra.
const ESTADOS = new Map();
const idOk = (x) => typeof x === 'string' && /^g_[A-Za-z0-9_-]{1,64}$/.test(x);
export async function estado(cfg, b = {}) {
  frenarIp(cfg, b.ip);
  const u = await V.verificarToken(cfg, b.token, 'feria');
  if (!ESTADOS_UID.tomar(u.uid, cfg.ahora())) falla(429, 'intentos', 'Demasiados pedidos seguidos. Esperá unos minutos.');
  const sol = await leer(cfg, 'solicitudes/' + u.uid, b.token, 'solicitud', '');
  if (!sol) return { ofertas: [] };
  let ofertas;
  if (Array.isArray(b.ids)) {
    const ids = [...new Set(b.ids.filter(idOk))].slice(0, 30);
    if (!ids.length) return { ofertas: [] };
    const m = await V.leerVarios(cfg, cfg.F, ids.map((id) => `solicitudes/${u.uid}/ofertas/${id}`), b.token);
    ofertas = ids.map((id) => { const o = m.get(`solicitudes/${u.uid}/ofertas/${id}`); return o && o.origen === 'gestion' && o.version === sol.version ? { id, ...o } : null; }).filter(Boolean);
  } else {
    ofertas = (await V.consultaEn(cfg, cfg.F, 'solicitudes/' + u.uid, 'ofertas', 'version', sol.version, b.token, 30)).filter((o) => o.origen === 'gestion');
  }
  if (!ofertas.length) return { ofertas: [] };
  const ahora = cfg.ahora(), res = new Map(), pendientes = [];
  for (const o of ofertas) {
    const c = ESTADOS.get(`${o.sid}|${o.k}|${o.vendedor}|${o.talle || ''}`);
    if (c && c.t > ahora - 60000) res.set(o.id, c.r); else pendientes.push(o);
  }
  if (pendientes.length) {
    let r;
    try { r = await estadosVarios(cfg, pendientes, ahora); }
    catch { r = new Map(pendientes.map((o) => [o.id, { estado: 'sin-verificar', motivo: 'verificacion' }])); }
    for (const o of pendientes) {
      const x = r.get(o.id) || { estado: 'sin-verificar', motivo: 'verificacion' };
      res.set(o.id, x);
      if (x.estado !== 'sin-verificar') { if (ESTADOS.size > 2000) ESTADOS.clear(); ESTADOS.set(`${o.sid}|${o.k}|${o.vendedor}|${o.talle || ''}`, { t: ahora, r: x }); }
    }
  }
  return { ofertas: ofertas.map((o) => { const x = res.get(o.id); return { id: o.id, ...x, disponible: x.estado === 'disponible' }; }) };
}
async function estadosVarios(cfg, ofertas, ahora) {
  const ot = await tokenOfertas(cfg);
  const sids = [...new Set(ofertas.map((o) => o.sid).filter((x) => typeof x === 'string' && x && !x.includes('/')))];
  const [vs, gs] = await Promise.all([
    V.leerVarios(cfg, cfg.F, sids.map((sid) => 'vinculos/' + V.idVinculo(sid)), ot),
    V.leerVarios(cfg, cfg.G, sids.flatMap((sid) => ['feria/' + sid, `stores/${sid}/public/info`, `stores/${sid}/public/cat`])),
  ]);
  // Bloques necesarios (uno por producto, por hash), en una sola tanda.
  const necesarios = new Map();
  for (const o of ofertas) {
    const C = gs.get(`stores/${o.sid}/public/cat`);
    if (C && C.v === 1 && C.n > 0 && typeof o.k === 'string' && !o.k.startsWith('l:')) {
      const i = parseInt(hashK(o.k), 36) % C.n, h = (C.hd || [])[i] || '';
      if (!h || !BLOQUES.has(`${o.sid}/cat_d${i}/${h}`)) necesarios.set(`${o.sid}/cat_d${i}/${h}`, `stores/${o.sid}/public/cat_d${i}`);
    }
  }
  const leidos = new Map();
  if (necesarios.size) {
    const m = await V.leerVarios(cfg, cfg.G, [...necesarios.values()]);
    for (const [clave, ruta] of necesarios) { const d = m.get(ruta) || {}; leidos.set(clave, d); if (!clave.endsWith('/')) BLOQUES.set(clave, d); }
  }
  const out = new Map();
  for (const o of ofertas) {
    const v = vs.get('vinculos/' + V.idVinculo(o.sid));
    if (!v || v.uid !== o.vendedor || !V.vigenteV(v, ahora)) { out.set(o.id, { estado: 'no-disponible', motivo: 'vinculo' }); continue; }
    try {
      const { tienda, producto } = await productoDe(cfg, o.sid, o.k, gs.get('feria/' + o.sid), gs.get(`stores/${o.sid}/public/info`), gs.get(`stores/${o.sid}/public/cat`), leidos);
      if (tienda.fu !== v.uid || tienda.fg !== v.fg) out.set(o.id, { estado: 'no-disponible', motivo: 'vinculo' });
      else if (o.talle && !producto.talles.some((z) => normalizar(z) === normalizar(o.talle))) out.set(o.id, { estado: 'no-disponible', motivo: 'talle' });
      else out.set(o.id, { estado: 'disponible', motivo: '', producto: producto.id });
    } catch (e) {
      out.set(o.id, e instanceof V.ErrorVinculo ? { estado: 'no-disponible', motivo: e.codigo } : { estado: 'sin-verificar', motivo: 'verificacion' });
    }
  }
  return out;
}
export function _reiniciarEstados() { ESTADOS.clear(); }
