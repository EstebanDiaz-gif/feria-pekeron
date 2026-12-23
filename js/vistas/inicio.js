// Inicio / Explorar: catálogo primero, con identidad. Cada producto aparece una sola vez en la pantalla.
// Orden: pedilo acá · categorías · destacados reales · cerca tuyo · comercios · vender · lo más nuevo ·
// según lo que miraste · fundadores. Sin banners grandes ni carrusel.
import { esc, srcSeguro } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { CATEGORIAS } from '../datos/catalogo.js';
import { linkGestion } from '../config.js';
import { grilla, seccion, vacio, avatar } from './componentes.js';
import { fijarBusqueda } from './buscar.js';
import * as Fund from '../lib/fundadores.js';

const ORDEN = ['ropa', 'tecnologia', 'hogar', 'almacen', 'deportes', 'belleza', 'vehiculos', 'bebes', 'herramientas', 'mascotas', 'servicios'];
const TONOS = ['t-cielo', 't-crema', 't-menta', 't-durazno'];

// "Según lo que miraste": categoría más vista en este dispositivo (sin lecturas por cada visto).
async function recomendados(ctx, excluir) {
  const vistos = ctx.d.vistos().slice(0, 8);
  if (!vistos.length) return { cat: null, lista: [] };
  const cuenta = {};
  for (const v of vistos) if (v.categoria) cuenta[v.categoria] = (cuenta[v.categoria] || 0) + 1;
  const top = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
  if (!top) return { cat: null, lista: [] };
  const ya = new Set(vistos.map((v) => v.id));
  const l = (await ctx.d.listar({ categoria: top[0], limite: 12 })).filter((p) => !ya.has(p.id) && !excluir.has(p.id));
  return { cat: CATEGORIAS.find((c) => c.id === top[0]), lista: l };
}

export async function vista(root, _r, ctx) {
  const { d, zona } = ctx;
  const lugar = zona.localidad || zona.provincia;
  const filtroZona = zona.localidad ? { localidad: zona.localidad } : zona.provincia ? { provincia: zona.provincia } : null;
  let destacadas = [], cerca = [], recientes = [], tiendas = [], error = false;
  try {
    [destacadas, cerca, recientes, tiendas] = await Promise.all([
      d.listar({ soloDestacadas: true, limite: 10 }),
      filtroZona ? d.listar({ ...filtroZona, limite: 12 }) : Promise.resolve([]),
      d.listar({ limite: 30 }),
      d.listarTiendas({ limite: 12 }),
    ]);
  } catch (e) { console.warn('inicio', e); error = true; }

  // Cada producto, una sola vez.
  const usados = new Set();
  const tomar = (l, max) => { const r = []; for (const p of l) { if (r.length >= max) break; if (!usados.has(p.id)) { usados.add(p.id); r.push(p); } } return r; };
  const secDest = tomar(destacadas, 6);
  const secCerca = tomar(cerca, 6);
  const secNuevos = tomar(recientes, 6);
  let reco = { cat: null, lista: [] };
  if (!error) try { reco = await recomendados(ctx, usados); } catch { /* opcional */ }
  const secReco = tomar(reco.lista, 6);
  const deFundadores = !error && Fund.uids().size ? tomar(recientes.filter((p) => Fund.esFundador(p.uid)), 6) : [];

  // Comercios: con fotos de sus productos más recientes (de lo que ya se trajo, sin consultas extra).
  const porTienda = {};
  for (const p of recientes) if (p.tienda) (porTienda[p.tienda] = porTienda[p.tienda] || []).push(p);
  const comercios = tiendas.map((t) => ({ t, prods: porTienda[t.slug] || [] }))
    .sort((a, b) => (b.prods.length - a.prods.length) || ((a.t.localidad === zona.localidad ? -1 : 0) - (b.t.localidad === zona.localidad ? -1 : 0)))
    .slice(0, 8);
  const hayCatalogo = !error && (secDest.length + secCerca.length + secNuevos.length) > 0;

  root.innerHTML = `<div class="inicio">
  <h1 class="sr">Pekeron: lo que buscás, más cerca</h1>
  <div class="inicio-arriba">
    <a class="pedilo" href="#solicitar">
      <span class="pedilo-ico">${ico('megafono')}</span>
      <span class="pedilo-txt"><strong>¿No lo encontrás?</strong><small>Publicá lo que necesitás y te ofrecen los comercios de tu zona.</small></span>
      <span class="btn btn-sol btn-chico" aria-hidden="true">Pedilo acá</span>
    </a>
    <nav class="cats-fila" aria-label="Categorías">
      ${ORDEN.map((id, i) => { const c = CATEGORIAS.find((x) => x.id === id); return `<a class="cat-tile ${TONOS[i % TONOS.length]}" href="#categoria-${c.id}"><span class="cat-ico">${ico(c.icono)}</span><span>${esc(c.corto || c.nombre)}</span></a>`; }).join('')}
      <a class="cat-tile todas" href="#categorias"><span class="cat-ico">${ico('grilla')}</span><span>Ver todas</span></a>
    </nav>
  </div>

  ${error ? `<div class="pad"><div class="vacio">${ico('actualizar', 'vacio-ico')}<strong>No pudimos cargar el catálogo</strong><p>Revisá tu conexión e intentá de nuevo.</p><button class="btn btn-pri" data-reintentar>Reintentar</button></div></div>` : ''}

  ${secDest.length ? seccion('Destacados', grilla(secDest)) : ''}
  ${secCerca.length ? seccion(`Cerca tuyo`, grilla(secCerca), '<button class="link-btn" data-accion="cerca">Ver todo ' + ico('derecha') + '</button>', lugar ? `En ${esc(lugar)}` : '') : ''}

  ${comercios.length ? `<section class="seccion comercios">
    <div class="seccion-cab"><div><h2>Comercios de tu zona</h2><p class="seccion-sub">Catálogos de negocios y emprendedores cerca tuyo</p></div><a href="#tiendas">Ver todos ${ico('derecha')}</a></div>
    <div class="comercios-fila">${comercios.map(({ t, prods }) => {
      const fotos = prods.map((p) => srcSeguro(p.fotos && p.fotos[0])).filter(Boolean).slice(0, 3);
      return `<a class="comercio" href="#tienda-${esc(t.slug)}">
        <span class="comercio-fotos n${fotos.length}">${fotos.length ? fotos.map((f) => `<img src="${f}" alt="" loading="lazy">`).join('') : `<span class="comercio-sin">${ico('tienda')}</span>`}</span>
        <span class="comercio-pie">${avatar(t)}<span><strong>${esc(t.nombre)}</strong><small>${esc(t.localidad || t.provincia || '')}${prods.length ? ` · ${prods.length} ${prods.length === 1 ? 'producto' : 'productos'}` : ''}</small></span></span>
      </a>`;
    }).join('')}</div></section>` : ''}

  ${hayCatalogo ? `<a class="vender-banda" href="#publicar">
    <span class="vender-banda-txt"><strong>Vendé en Pekeron, gratis</strong><span>Sin comisiones. Los compradores te escriben directo por WhatsApp.</span></span>
    <span class="btn btn-sol" aria-hidden="true">${ico('mas')} Publicar</span></a>` : ''}

  ${secNuevos.length ? seccion('Lo más nuevo', grilla(secNuevos), `<a href="#buscar">Ver todo ${ico('derecha')}</a>`) : ''}
  ${secReco.length && reco.cat ? seccion(`Más en ${reco.cat.corto || reco.cat.nombre}`, grilla(secReco), `<a href="#categoria-${reco.cat.id}">Ver todo ${ico('derecha')}</a>`, 'Según lo que miraste') : ''}
  ${deFundadores.length ? seccion('De Vendedores Fundadores', grilla(deFundadores), '', 'Los primeros comercios en sumarse a Pekeron') : ''}

  ${!error && !hayCatalogo ? `<div class="pad">${vacio('Todavía no hay publicaciones' + (lugar ? ' en ' + lugar : ''),
      'Podés cambiar de zona, pedir lo que necesitás o ser de los primeros en publicar.',
      `<div class="fila-btns"><a class="btn btn-pri" href="#solicitar">Pedir algo</a><a class="btn btn-sec" href="#publicar">Vender</a><button class="btn btn-sec" data-cambiar-zona>Cambiar zona</button></div>`, 'bolsa')}</div>` : ''}

  <footer class="pie">
    <img src="icons/logo-pekeron-azul.png" alt="Pekeron" width="98" height="24" class="pie-logo">
    <span><span class="marca-lema">Lo que buscás, más cerca.</span> Hecho en Tucumán.</span>
    <span class="pie-links"><a href="${esc(linkGestion)}" rel="noopener">Pekeron Gestión</a><button class="btn-link" type="button" data-instalar>Instalar la app</button></span>
  </footer></div>`;

  root.querySelectorAll('[data-accion]').forEach((b) => b.onclick = () => { fijarBusqueda({ zona: true }); ctx.ir('buscar'); });
  root.querySelector('[data-reintentar]')?.addEventListener('click', () => ctx.refrescar());
  root.querySelector('[data-cambiar-zona]')?.addEventListener('click', () => ctx.cambiarZona());
}
