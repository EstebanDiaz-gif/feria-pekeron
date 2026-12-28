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
export function _reiniciar() { BLOQUES.clear(); ENVIOS.clear(); }

// Devuelve { tienda, producto } o lanza un error con el motivo. Sin caché para tienda, cabecera e info: así un
// producto que se ocultó, se borró o se quedó sin stock deja de poder ofertarse en cuanto Gestión lo publica.
export async function productoGestion(cfg, sid, k) {
  const [fe, info, C] = await Promise.all([V.leerDoc(cfg, cfg.G, 'feria/' + sid), V.leerDoc(cfg, cfg.G, `stores/${sid}/public/info`),
    V.leerDoc(cfg, cfg.G, `stores/${sid}/public/cat`)]);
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
    const i = parseInt(hashK(k), 36) % C.n;
    const x = ((await bloque(cfg, sid, 'cat_d' + i, (C.hd || [])[i] || '')).p || []).find((y) => y && y.k === k);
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
const ENVIOS = new Map();
function frenar(cfg, uid) {
  const ahora = cfg.ahora(), e = ENVIOS.get(uid);
  if (e && e.desde > ahora - LIMITE.minutos * 60000) { if (e.n >= LIMITE.envios) falla(429, 'intentos', 'Enviaste muchas ofertas seguidas. Esperá unos minutos.'); e.n++; }
  else { if (ENVIOS.size > 5000) ENVIOS.clear(); ENVIOS.set(uid, { n: 1, desde: ahora }); }
}
async function leer(cfg, ruta, token, codigo, mensaje) {
  try { return await V.leerDoc(cfg, cfg.F, ruta, token); }
  catch (e) { if (e.status === 403) falla(409, codigo, mensaje); throw e; }
}
const vigenteSol = (s, ahora) => !!s && s.estado === 'abierta' && s.creado > 0 && ahora - s.creado < (s.paraHoy ? DIA : 7 * DIA);
const canal = (x) => [x.provincia, x.localidad, x.categoria].map(normalizar).join('|');

// ---------- Enviar (o actualizar) una oferta ----------
export async function enviar(cfg, b = {}) {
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
// Para cada oferta de Gestión: ¿sigue vigente el vínculo y el producto sigue publicado? Un error al verificar
// devuelve disponible = false con motivo 'verificacion' (nunca se muestra como disponible algo sin confirmar).
const ESTADOS = new Map();
export async function estado(cfg, b = {}) {
  const u = await V.verificarToken(cfg, b.token, 'feria');
  const sol = await leer(cfg, 'solicitudes/' + u.uid, b.token, 'solicitud', '');
  if (!sol) return { ofertas: [] };
  const ofertas = (await V.consultaEn(cfg, cfg.F, 'solicitudes/' + u.uid, 'ofertas', 'version', sol.version, b.token, 30)).filter((o) => o.origen === 'gestion');
  if (!ofertas.length) return { ofertas: [] };
  const ot = await tokenOfertas(cfg), ahora = cfg.ahora();
  const res = await Promise.all(ofertas.map(async (o) => {
    const clave = `${o.sid}|${o.k}|${o.vendedor}`, c = ESTADOS.get(clave);
    if (c && c.t > ahora - 60000) return { id: o.id, ...c.r };
    let r;
    try {
      const v = await V.leerDoc(cfg, cfg.F, 'vinculos/' + V.idVinculo(o.sid), ot);
      if (!v || v.uid !== o.vendedor || !V.vigenteV(v, ahora)) r = { disponible: false, motivo: 'vinculo' };
      else {
        const { tienda, producto } = await productoGestion(cfg, o.sid, o.k);
        r = tienda.fu === v.uid && tienda.fg === v.fg ? { disponible: true, motivo: '', producto: producto.id } : { disponible: false, motivo: 'vinculo' };
      }
    } catch (e) {
      r = e instanceof V.ErrorVinculo ? { disponible: false, motivo: e.codigo } : { disponible: false, motivo: 'verificacion' };
    }
    if (r.motivo !== 'verificacion') { if (ESTADOS.size > 2000) ESTADOS.clear(); ESTADOS.set(clave, { t: ahora, r }); }
    return { id: o.id, ...r };
  }));
  return { ofertas: res };
}
export function _reiniciarEstados() { ESTADOS.clear(); }
