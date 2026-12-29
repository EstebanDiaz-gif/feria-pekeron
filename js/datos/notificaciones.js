// Notificaciones de la campanita. Se arman con datos reales, nunca inventados:
// - Destacadas: novedades de la Feria y de Pekerón (config.js → anuncios).
// - Ventas: personas que consultaron por tus publicaciones desde la última vez que respondiste "¿Ya lo vendiste?".
// - Compras: favoritos que bajaron de precio o se vendieron, y consultados que ya se vendieron.
// - Tiendas: publicaciones nuevas de tiendas (últimos 14 días).
import { anuncios } from '../config.js';
import { fmtPrecio } from '../lib/util.js';
import { canalesDeProductos, compatible, vigente } from './solicitudes.js';

const VISTO = 'feria.notif.visto';           // clave vieja (una sola por dispositivo)
const ENVIADAS = 'feria.ofertas.enviadas.';    // + uid
const DIA = 86400000;
const LINK_ANUNCIO = /^(#[a-z0-9-]{1,60}|https:\/\/([a-z0-9-]+\.)?pekeronapp\.com(\/[^\s"'<>]{0,100})?)$/;
const MAX_ENVIADAS = 50;

// "Ya lo vi" por cuenta y dispositivo: dos personas en el mismo celular no se mezclan.
// Si la cuenta todavía no tiene el suyo, se toma el valor viejo una vez (nadie pierde lo leído).
const claveVisto = (uid) => VISTO + '.' + (uid || 'anon');
export function ultimaVista(uid) {
  try {
    const v = localStorage.getItem(claveVisto(uid));
    if (v !== null) return Number(v) || 0;
    return Number(localStorage.getItem(VISTO)) || 0;
  } catch { return 0; }
}
export function marcarVistas(uid, cuando = Date.now()) { try { localStorage.setItem(claveVisto(uid), String(cuando)); } catch { /* nada */ } }

// Ofertas que este vendedor mandó desde este dispositivo (sin lecturas extra a la base):
// con eso la campanita muestra "Ya ofertaste" en vez de repetir "Nueva oportunidad".
export function ofertasEnviadas(uid) {
  try { return JSON.parse(localStorage.getItem(ENVIADAS + uid) || '{}') || {}; } catch { return {}; }
}
// desde: nombre de la tienda de Gestión que ofertó (una cuenta puede ofertar desde varias tiendas o sucursales).
export function registrarOfertaEnviada(uid, version, precio, cuando = Date.now(), desde = '') {
  if (!uid || !version) return;
  const m = ofertasEnviadas(uid);
  const antes = (m[version] && m[version].desde) || [];
  m[version] = { precio: Number(precio) || 0, at: cuando, desde: desde ? [...new Set([...antes, desde])].slice(0, 5) : antes };
  const ordenadas = Object.entries(m).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENVIADAS);
  try { localStorage.setItem(ENVIADAS + uid, JSON.stringify(Object.fromEntries(ordenadas))); } catch { /* nada */ }
}

export async function armar(ctx) {
  const d = ctx.d, u = ctx.usuario, ahora = Date.now();
  const r = { destacadas: [], ventas: [], compras: [], tiendas: [] };

  // Fase 4.5: novedades cargadas desde el panel de administración (config/anuncios, 1 lectura cada 6 h por dispositivo).
  let extra = [];
  try { extra = d.anunciosPublicos ? (await d.anunciosPublicos()) || [] : []; } catch { extra = []; }
  for (const [i, a] of extra.entries()) {
    if (!a || !a.titulo) continue;
    r.destacadas.push({ id: 'adm-' + i + '-' + String(a.titulo).slice(0, 20), titulo: String(a.titulo).slice(0, 80), texto: String(a.texto || '').slice(0, 240),
      at: Math.min(ahora, Number(a.at) || ahora), link: LINK_ANUNCIO.test(a.link || '') ? a.link : '', ilus: 'estrella', externo: /^https:/.test(a.link || '') });
  }
  for (const a of anuncios || []) {
    r.destacadas.push({ id: 'a-' + a.id, titulo: a.titulo, texto: a.texto, at: a.fecha ? Math.min(ahora, Date.parse(a.fecha + 'T12:00:00-03:00')) : 0,   // nunca en el futuro
      link: a.link, ilus: a.icono || 'estrella', externo: /^https:\/\//.test(a.link) });
  }

  const tareas = [];

  if (u) tareas.push((async () => {
    const [rec, mias, gm] = await Promise.all([d.consultasRecibidas().catch(() => ({})), d.listar({ uid: u.uid, incluirOcultas: true }),
      // Solo cuentas de comercio (las que pueden conectar una tienda): así los demás no consultan el servidor.
      !u.incompleto && u.tipo === 'comercio' && d.productosGestionMios ? d.productosGestionMios().catch(() => null) : null]);
    // Solo hasta dos rubros/zonas en la campanita; Oportunidades permite explorar todos.
    // No se envía una notificación push ni se escriben documentos por cada vendedor.
    // Fase 4.3: también cuentan los productos de las tiendas de Gestión conectadas a esta cuenta.
    if (u && !u.incompleto && d.oportunidades) {
      const grupos = canalesDeProductos([...mias, ...((gm && gm.productos) || [])], 2, { gestion: true });
      const resultados = await Promise.allSettled(grupos.map(async g => {
        const ss = await d.oportunidades(g.canal);
        return ss.filter(s => g.productos.some(p => compatible(p,s,{precio:false})));
      }));
      const enviadas = ofertasEnviadas(u.uid);
      for (const v of resultados) if(v.status === 'fulfilled') for(const s of v.value) {
        // Solicitudes propias, cerradas o vencidas ya vienen filtradas desde datos (oportunidades).
        if (s.comprador === u.uid || !vigente(s)) continue;
        const ya = enviadas[s.version];
        if (ya) {
          r.ventas.push({ id:'ofd-'+s.version, at:ya.at, propia:true, link:'#oportunidades', titulo:'Ya ofertaste', texto:s.titulo+' · Tu oferta: '+fmtPrecio(ya.precio), ilus:'chat' });
        } else {
          r.ventas.push({id:'sol-'+s.version, at:s.creado, link:'#oportunidades', titulo:'Nueva oportunidad de venta', texto:s.titulo+' · '+s.localidad, ilus:'chat'});
        }
      }
    }
    for (const p of mias) {
      const c = rec[p.id]; if (!c || p.disponibilidad !== 'disponible') continue;
      const nuevas = c.fechas.filter((x) => x > (p.revisado || 0));
      if (!nuevas.length) continue;
      r.ventas.push({ id: 'v-' + p.id, pub: p, at: Math.max(...nuevas), link: '#panel',
        titulo: nuevas.length === 1 ? '1 persona te consultó' : `${nuevas.length} personas te consultaron`,
        texto: `Por “${p.titulo}”. ¿Ya lo vendiste? Contanos desde tu panel.` });
    }
  })());

  if (u && !u.incompleto && d.miSolicitud) tareas.push((async () => {
    const s = await d.miSolicitud();
    if (!vigente(s)) return;
    const ofertas = await d.misOfertasRecibidas(s.version);
    // La oferta guarda la fecha de su último cambio: si el vendedor la actualiza, vuelve a avisar.
    for (const o of ofertas) r.compras.push({
      id:'of-'+s.version+'-'+(o.id || o.vendedor)+'-'+(o.creado || 0), at:o.creado, link:'#solicitar', titulo:'Recibiste una oferta',
      texto:s.titulo+' · '+fmtPrecio(o.precio), ilus:'chat'
    });
  })());
  tareas.push((async () => {
    // Fase 4.4: "se vendió" y "bajó de precio" se revisan como mucho cada 30 minutos por cuenta (antes, cada 3) y
    // en consultas de a 30 (antes, una lectura y un pedido por cada favorito o consultado).
    const clave = 'feria.notif.compras.' + (u ? u.uid : 'anon');
    let g = null; try { g = JSON.parse(localStorage.getItem(clave) || 'null'); } catch { /* nada */ }
    if (g && ahora - g.t < 30 * 60000 && Array.isArray(g.l)) { r.compras.push(...g.l); return; }
    const loc = [];
    const [favs, cons] = await Promise.all([d.favoritos().catch(() => []), d.consultados().catch(() => [])]);
    const ids = [...favs.slice(0, 12), ...cons.slice(0, 10)].map((x) => x.id);
    const pubs = d.publicacionesPorId ? await d.publicacionesPorId(ids).catch(() => new Map()) : new Map();
    const leer = async (id) => (d.publicacionesPorId ? pubs.get(id) || null : await d.publicacion(id).catch(() => null));
    const vistos = new Set();
    for (const f of favs.slice(0, 12)) {   // los 12 más recientes
      const p = await leer(f.id);
      vistos.add(f.id);
      if (!p) continue;
      if (p.disponibilidad === 'vendida') {
        loc.push({ id: 'fv-' + f.id, pub: p, at: p.actualizado || f.at, link: '#producto-' + p.id, titulo: 'Un favorito se vendió', texto: `“${p.titulo}” ya no está disponible.` });
      } else if (f.precio && p.precio < f.precio && p.disponibilidad === 'disponible') {
        loc.push({ id: 'fp-' + f.id + '-' + p.precio, pub: p, at: p.actualizado || ahora, link: '#producto-' + p.id,
          titulo: '¡Bajó de precio!', texto: `“${p.titulo}” ahora está ${fmtPrecio(p.precio)} (antes ${fmtPrecio(f.precio)}).` });
      }
    }
    for (const c of cons.slice(0, 10)) {
      if (vistos.has(c.id)) continue;
      const p = await leer(c.id);
      if (p && p.disponibilidad === 'vendida') {
        loc.push({ id: 'cv-' + c.id, pub: p, at: p.actualizado || c.at, link: '#producto-' + p.id, titulo: 'Se vendió algo que consultaste', texto: `“${p.titulo}” ya fue vendido.` });
      }
    }
    r.compras.push(...loc);
    try { localStorage.setItem(clave, JSON.stringify({ t: ahora, l: loc.map(({ pub, ...x }) => ({ ...x, pub: pub ? { id: pub.id, titulo: pub.titulo, fotos: (pub.fotos || []).slice(0, 1), precio: pub.precio } : undefined })) })); } catch { /* nada */ }
  })());

  tareas.push((async () => {
    // Fase 4.4: la misma consulta que "Lo más nuevo" del inicio (se reutiliza: no vuelve a leer).
    const l = await d.listar({ limite: 30 });
    // Un aviso por tienda (no uno por producto): "Casa Verde publicó 3 productos nuevos".
    const grupos = new Map();
    for (const p of l) {
      if (!p.tienda || !p.creado || ahora - p.creado > 14 * DIA || (u && p.uid === u.uid)) continue;
      if (!grupos.has(p.tienda)) { if (grupos.size >= 15) continue; grupos.set(p.tienda, []); }
      grupos.get(p.tienda).push(p);
    }
    for (const [slug, ps] of grupos) {
      ps.sort((a, b) => b.creado - a.creado);
      const p = ps[0], nombre = p.tiendaNombre || 'Una tienda';
      r.tiendas.push(ps.length === 1
        ? { id: 't-' + p.id, pub: p, at: p.creado, link: '#producto-' + p.id, titulo: `${nombre} publicó algo nuevo`, texto: `${p.titulo} · ${fmtPrecio(p.precio)}` }
        : { id: 'tg-' + slug + '-' + p.creado, pub: p, at: p.creado, link: '#tienda-' + slug, cantidad: ps.length,
            titulo: `${nombre} publicó ${ps.length} productos nuevos`,
            texto: ps.slice(0, 2).map((x) => x.titulo).join(' · ') + (ps.length > 2 ? ` y ${ps.length - 2} más` : '') });
    }
  })());

  await Promise.all(tareas.map((t) => t.catch((e) => console.warn('notificaciones', e))));
  for (const k of Object.keys(r)) r[k] = sinRepetidos(r[k]).sort((a, b) => b.at - a.at);
  return r;
}

export function contarNuevas(r, desde = 0) {
  // Lo que hizo la propia cuenta ("Ya ofertaste") se muestra como estado, no suma a la campanita.
  return Object.values(r).flat().filter((n) => !n.propia && n.at > desde).length;
}

function sinRepetidos(lista) {
  const m = new Map();
  for (const n of lista) { const prev = m.get(n.id); if (!prev || (n.at || 0) > (prev.at || 0)) m.set(n.id, n); }
  return [...m.values()];
}
