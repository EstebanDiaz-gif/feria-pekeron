// Categorías al estilo de las apps grandes: lista a la izquierda, grilla a la derecha.
import { esc } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { CATEGORIAS, categoria } from '../datos/catalogo.js';
import { linkGestion } from '../config.js';
import { fijarBusqueda } from './buscar.js';
import { volver } from './componentes.js';

let elegida = '';

const DESCUBRI = [
  { t: 'Cerca tuyo', i: 'ubicacion', accion: 'cerca' },
  { t: 'Tiendas', i: 'tienda', h: '#tiendas' },
  { t: 'Pedir algo', i: 'megafono', h: '#solicitar' },
  { t: 'Usados', i: 'usados', accion: 'usados' },
  { t: 'Favoritos', i: 'corazon', h: '#favoritos' },
  { t: 'Consultados', i: 'chat', h: '#consultados' },
  { t: 'Vistos', i: 'ojo', h: '#vistos' },
  { t: 'Vender', i: 'etiqueta', h: '#publicar' },
  { t: 'Pekeron Gestión', i: 'panel', h: linkGestion, ext: true },
];

const tile = (x) => {
  const inner = `<span class="ct-ico">${ico(x.i)}</span><span class="ct-txt">${esc(x.t)}</span>`;
  if (x.instalar) return `<button class="ct" data-instalar>${inner}</button>`;
  if (x.accion) return `<button class="ct" data-accion="${x.accion}">${inner}</button>`;
  return `<a class="ct" href="${esc(x.h)}" ${x.ext ? 'target="_blank" rel="noopener"' : ''}>${inner}</a>`;
};

export async function vista(root, _r, ctx) {
  const c = categoria(elegida);
  root.innerHTML = `${volver('#buscar', 'Categorías')}
  <div class="cat-vista">
    <nav class="cat-lado" aria-label="Categorías">
      <button class="cat-lado-item" data-elegir="" aria-current="${!c}">Descubrí</button>
      ${CATEGORIAS.map((k) => `<button class="cat-lado-item" data-elegir="${k.id}" aria-current="${!!(c && c.id === k.id)}">${esc(k.nombre)}</button>`).join('')}
    </nav>
    <section class="cat-grilla" aria-live="polite">
      ${c ? `
        <a class="cat-todo" href="#categoria-${c.id}">
          <span class="ct-ico">${ico(c.icono)}</span><span><small>Ver todo en</small><strong>${esc(c.nombre)}</strong></span>${ico('derecha', 'chev')}</a>
        <div class="ct-grid">${c.subs.map((s) => tile({ t: s, i: c.icono, h: `#categoria-${c.id}~${encodeURIComponent(s)}` })).join('')}</div>`
      : `<div class="ct-grid">${DESCUBRI.map(tile).join('')}</div>
         <h2 class="ct-sub">Categorías</h2>
         <div class="ct-grid">${CATEGORIAS.map((k) => tile({ t: k.nombre, i: k.icono, h: `#categoria-${k.id}` })).join('')}</div>`}
    </section>
  </div>`;

  root.querySelectorAll('[data-elegir]').forEach((b) => b.onclick = () => { elegida = b.dataset.elegir; vista(root, _r, ctx); });
  root.querySelectorAll('[data-accion]').forEach((b) => b.onclick = () => {
    fijarBusqueda(b.dataset.accion === 'cerca' ? { zona: true } : { estado: 'usado' });
    ctx.ir('buscar');
  });
}
