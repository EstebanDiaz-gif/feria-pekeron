// Actividad (campanita): avisos agrupados en Compras / Ventas / Tiendas / Novedades + "También podrían gustarte".
// Usa lo mismo que la campanita (lib/campana.js): una consulta a la vez y guardada unos minutos por cuenta.
import { esc, srcSeguro, hace } from '../lib/util.js';
import { ico, hay } from '../lib/iconos.js';
import { ultimaVista, marcarVistas } from '../datos/notificaciones.js';
import { obtener } from '../lib/campana.js';
import { grilla, vacio } from './componentes.js';

const TABS = [
  ['compras', 'Compras'], ['ventas', 'Ventas'], ['tiendas', 'Tiendas'], ['destacadas', 'Novedades'],
];
const VACIOS = {
  compras: ['Nada por ahora', 'Acá llegan las ofertas a lo que pediste y los avisos de tus favoritos (si bajan de precio o se venden).', 'bolsa'],
  ventas: ['Sin avisos de ventas', 'Las consultas por tus publicaciones y las solicitudes de compradores compatibles aparecen acá.', 'bandeja'],
  tiendas: ['Sin novedades de tiendas', 'Cuando las tiendas publiquen productos nuevos, aparecen acá.', 'tienda'],
  destacadas: ['No hay novedades', 'Acá te contamos lanzamientos y cambios de Pekeron.', 'campana'],
};
let tab = '';
let desdeEntrada = 0; // lo que era nuevo al entrar sigue marcado como nuevo al cambiar de pestaña

export async function vista(root, r, ctx) {
  const uid = ctx.usuario ? ctx.usuario.uid : null;
  if (r.primera !== false) desdeEntrada = ultimaVista(uid);
  const desde = desdeEntrada;
  let n, sinRed = false;
  try { n = await obtener(ctx); }
  catch (e) { n = { destacadas: [], compras: [], ventas: [], tiendas: [] }; sinRed = true; }
  const nuevas = (k) => n[k].filter((x) => !x.propia && x.at > desde).length;
  // Al entrar: la primera pestaña con avisos nuevos; si no hay, la primera con algo.
  if (r.primera !== false) tab = (TABS.find(([k]) => nuevas(k)) || TABS.find(([k]) => n[k].length) || TABS[0])[0];
  const recos = await recomendados(ctx).catch(() => []);
  if (!root.isConnected) return;

  root.innerHTML = `
  <div class="barra-vista"><h1 style="padding-left:12px">Actividad</h1>
    <div class="barra-acc"><button class="btn-ico" data-actualizar aria-label="Actualizar avisos">${ico('actualizar')}</button></div></div>
  <div class="seg-tabs" role="tablist" aria-label="Tipo de aviso">
    ${TABS.map(([k, t]) => `<button role="tab" id="tab-${k}" aria-controls="panel-act" aria-selected="${tab === k}" class="seg-tab" data-tab="${k}">${t}${nuevas(k) ? `<span class="punto" aria-hidden="true"></span><span class="sr">, ${nuevas(k)} ${nuevas(k) === 1 ? 'nuevo' : 'nuevos'}</span>` : ''}</button>`).join('')}
  </div>
  <div id="panel-act" role="tabpanel" aria-labelledby="tab-${tab}">
  ${sinRed ? `<div class="nota nota-aviso" role="status" style="margin:8px 16px">${ico('info')}<span>No pudimos actualizar los avisos. Revisá tu conexión e intentá de nuevo.</span></div>` : ''}
  ${!ctx.usuario && (tab === 'ventas' || tab === 'compras') ? `<div class="pad">${vacio('Ingresá para ver tu actividad', 'Con tu cuenta te avisamos ofertas, consultas y novedades de tus favoritos.', '<a class="btn btn-pri" href="#ingresar">Ingresar</a>', 'usuario')}</div>`
    : n[tab].length ? `<ul class="notif-lista">${n[tab].map((x) => {
      const f = x.pub && srcSeguro(x.pub.fotos && x.pub.fotos[0]);
      const nueva = !x.propia && x.at > desde;
      return `<li><a class="notif ${nueva ? 'nueva' : ''}" href="${esc(x.link)}" ${x.externo ? 'target="_blank" rel="noopener"' : ''}>
        <span class="notif-ico">${f ? `<img src="${f}" alt="">` : ico(hay(x.ilus) ? x.ilus : 'campana')}</span>
        <span class="notif-txt"><span class="notif-fila"><strong>${esc(x.titulo)}</strong><small>${x.at ? hace(x.at) : ''}</small></span><span>${esc(x.texto)}</span>
          ${nueva ? '<span class="nuevo-txt">Nuevo</span>' : ''}</span>
      </a></li>`;
    }).join('')}</ul>`
    : `<div class="pad">${vacio(...VACIOS[tab])}</div>`}
  </div>
  ${recos.length ? `<section class="seccion"><div class="seccion-cab"><h2>También podrían gustarte</h2></div>${grilla(recos)}</section>` : ''}`;

  root.querySelector('[data-actualizar]').onclick = () => { ctx.avisarActividad(); setTimeout(() => vista(root, { ...r, primera: false }, ctx), 400); };
  root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; vista(root, { ...r, primera: false }, ctx).then(() => root.querySelector(`[data-tab="${tab}"]`)?.focus()); });
  // Solo se marca como leído lo que realmente se pudo mostrar.
  if (!sinRed) { marcarVistas(uid); ctx.actualizarCampana(0); }
}

// Recomendados: de las categorías que la persona estuvo mirando; si no hay, lo más nuevo.
async function recomendados(ctx) {
  const vistos = ctx.d.vistos().slice(0, 6);
  const cats = {};
  for (const v of vistos) {
    const p = await ctx.d.publicacion(v.id).catch(() => null);
    if (p && p.categoria) cats[p.categoria] = (cats[p.categoria] || 0) + 1;
  }
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
  const ya = new Set(vistos.map((v) => v.id));
  let l = top ? await ctx.d.listar({ categoria: top[0], limite: 12 }) : [];
  l = l.filter((p) => !ya.has(p.id));
  if (l.length < 4) l = [...l, ...(await ctx.d.listar({ limite: 12 })).filter((p) => !ya.has(p.id) && !l.some((x) => x.id === p.id))];
  return l.slice(0, 8);
}
