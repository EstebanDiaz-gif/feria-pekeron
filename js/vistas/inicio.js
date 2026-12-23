// Inicio / Explorar: el catálogo primero. Un llamado compacto para pedir lo que no aparece,
// categorías, "Cerca tuyo", destacados reales, tiendas y lo más nuevo. Sin banners grandes ni carrusel.
import { esc } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { CATEGORIAS } from '../datos/catalogo.js';
import { linkGestion } from '../config.js';
import { grilla, seccion, vacio, avatar } from './componentes.js';
import { fijarBusqueda } from './buscar.js';
import * as Fund from '../lib/fundadores.js';

// Orden de las categorías en el inicio (las más buscadas primero). Todas siguen en "Ver todas".
const ORDEN = ['ropa', 'tecnologia', 'hogar', 'almacen', 'deportes', 'belleza', 'vehiculos', 'bebes', 'herramientas', 'mascotas', 'servicios'];

export async function vista(root, _r, ctx) {
  const { d, zona } = ctx;
  const lugar = zona.localidad || zona.provincia;
  const filtroZona = zona.localidad ? { localidad: zona.localidad } : zona.provincia ? { provincia: zona.provincia } : null;
  let destacadas = [], cerca = [], recientes = [], tiendas = [], error = false;
  try {
    [destacadas, cerca, recientes, tiendas] = await Promise.all([
      d.listar({ soloDestacadas: true, limite: 10 }),
      filtroZona ? d.listar({ ...filtroZona, limite: 10 }) : Promise.resolve([]),
      d.listar({ limite: 10 }),
      d.listarTiendas({ limite: 12 }),
    ]);
  } catch (e) { console.warn('inicio', e); error = true; }
  // Productos de Vendedores Fundadores (insignia real, con número asignado).
  const deFundadores = !error && Fund.uids().size ? (await d.listar({}).catch(() => [])).filter((p) => Fund.esFundador(p.uid)).slice(0, 10) : [];
  // "Lo más nuevo" sin repetir lo que ya está en "Cerca tuyo".
  const yaCerca = new Set(cerca.map((p) => p.id));
  const nuevos = recientes.filter((p) => !yaCerca.has(p.id));

  root.innerHTML = `<div class="inicio">
  <h1 class="sr">Pekeron: comprá y vendé cerca</h1>
  <a class="pedilo" href="#solicitar">
    <span class="pedilo-txt"><strong>¿No lo encontrás?</strong><small>Publicá lo que necesitás y te ofrecen los comercios de tu zona.</small></span>
    <span class="btn btn-sol btn-chico" aria-hidden="true">Pedilo acá</span>
  </a>

  <nav class="cats-fila" aria-label="Categorías">
    ${ORDEN.map((id) => { const c = CATEGORIAS.find((x) => x.id === id); return `<a class="cat-tile" href="#categoria-${c.id}"><span class="cat-ico">${ico(c.icono)}</span><span>${esc(c.corto || c.nombre)}</span></a>`; }).join('')}
    <a class="cat-tile todas" href="#categorias"><span class="cat-ico">${ico('grilla')}</span><span>Ver todas</span></a>
  </nav>

  ${error ? `<div class="vacio">${ico('actualizar', 'vacio-ico')}<strong>No pudimos cargar el catálogo</strong><p>Revisá tu conexión e intentá de nuevo.</p><button class="btn btn-pri" data-reintentar>Reintentar</button></div>` : ''}

  ${lugar && cerca.length ? seccion('Cerca tuyo', grilla(cerca), '<button class="link-btn" data-accion="cerca">Ver todo</button>') : ''}
  ${destacadas.length ? seccion('Destacados', grilla(destacadas)) : ''}
  ${deFundadores.length ? seccion('De Vendedores Fundadores', grilla(deFundadores)) : ''}

  ${tiendas.length ? seccion('Tiendas', `<div class="tiendas-fila">${tiendas.slice(0, 12).map((t) => `
      <a class="tienda-mini" href="#tienda-${esc(t.slug)}">${avatar(t, 'avatar-l')}<span>${esc(t.nombre)}</span>
      <small>${esc(t.localidad || '')}</small></a>`).join('')}</div>`, '<a href="#tiendas">Ver todas</a>') : ''}

  ${nuevos.length ? seccion('Lo más nuevo', grilla(nuevos), '<a href="#buscar">Ver todo</a>')
    : !error && !cerca.length ? `<div class="pad">${vacio('Todavía no hay publicaciones' + (lugar ? ' en ' + lugar : ''),
      'Podés cambiar de zona, pedir lo que necesitás o ser de los primeros en publicar.',
      `<div class="fila-btns"><a class="btn btn-pri" href="#solicitar">Pedir algo</a><a class="btn btn-sec" href="#publicar">Vender</a><button class="btn btn-sec" data-cambiar-zona>Cambiar zona</button></div>`, 'bolsa')}</div>` : ''}

  <a class="vender-cta" href="#publicar">${ico('etiqueta')}<span><strong>¿Tenés algo para vender?</strong><small>Publicar es gratis y sin comisiones.</small></span>${ico('derecha', 'chev')}</a>

  <footer class="pie">
    <a href="${esc(linkGestion)}" rel="noopener">¿Tenés un negocio? Conocé Pekeron Gestión</a>
    <button class="btn-link" type="button" data-instalar>Instalar Pekeron en este dispositivo</button>
    <span>Pekeron · Hecho en Tucumán, Argentina</span>
  </footer></div>`;

  root.querySelectorAll('[data-accion]').forEach((b) => b.onclick = () => { fijarBusqueda({ zona: true }); ctx.ir('buscar'); });
  root.querySelector('[data-reintentar]')?.addEventListener('click', () => ctx.refrescar());
  root.querySelector('[data-cambiar-zona]')?.addEventListener('click', () => ctx.cambiarZona());
}
