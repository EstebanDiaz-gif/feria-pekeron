// Buscar / explorar: escritura natural (sin acentos ni mayúsculas que importen), categorías, filtros reales
// (condición, precio, talle en ropa, zona y orden) con chips activos y búsquedas recientes de este dispositivo.
import { esc, normalizar } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { hoja } from '../lib/dom.js';
import { CATEGORIAS, categoria } from '../datos/catalogo.js';
import { grilla, vacio } from './componentes.js';

const VACIO = { q: '', categoria: '', sub: '', estado: '', orden: 'recientes', zona: false, min: '', max: '', talle: '' };
const est = { ...VACIO };
export function fijarBusqueda(c) { Object.assign(est, VACIO, c); }

// Búsquedas recientes: solo en este navegador, máximo 6.
const CLAVE_REC = 'feria.busquedas';
function recientes() { try { return JSON.parse(localStorage.getItem(CLAVE_REC) || '[]').slice(0, 6); } catch { return []; } }
function guardarReciente(q) {
  if (!q || q.length < 2) return;
  const l = [q, ...recientes().filter((x) => normalizar(x) !== normalizar(q))].slice(0, 6);
  try { localStorage.setItem(CLAVE_REC, JSON.stringify(l)); } catch { /* nada */ }
}

const ORDENES = { recientes: 'Más recientes', 'precio-asc': 'Menor precio', 'precio-desc': 'Mayor precio' };
const fmt = (n) => '$' + Number(n).toLocaleString('es-AR');

export async function vista(root, r, ctx) {
  // La categoría la define la dirección: #categoria-ropa la fija, #buscar la limpia.
  // #categoria-ropa~Zapatillas abre la categoría con la subcategoría ya elegida.
  const [cId, subRuta] = r.nombre === 'categoria' ? r.param.split('~') : [''];
  const catRuta = categoria(cId) ? cId : '';
  if (est.categoria !== catRuta) Object.assign(est, { categoria: catRuta, sub: '', talle: '' });
  if (subRuta !== undefined && catRuta) {
    const s = decodeURIComponent(subRuta);
    est.sub = categoria(catRuta).subs.includes(s) ? s : '';
  }
  const cat = categoria(est.categoria);
  const lugar = ctx.zona.localidad || ctx.zona.provincia;

  root.innerHTML = `
  <div class="buscar-cab">
    <h1 class="sr">${cat ? esc(cat.nombre) : 'Buscar'}</h1>
    <form class="buscador" role="search" data-f>
      <label class="buscador-campo">${ico('buscar')}<span class="sr">¿Qué estás buscando?</span>
        <input type="search" name="q" value="${esc(est.q)}" placeholder="¿Qué estás buscando?" autocomplete="off" enterkeyhint="search">
        <button class="btn-ico" type="button" data-limpiar-q aria-label="Borrar búsqueda" ${est.q ? '' : 'hidden'}>${ico('cerrar')}</button>
      </label>
      <button class="btn-filtros" type="button" data-filtros aria-haspopup="dialog">${ico('filtro')}<span>Filtros</span><b data-nfiltros hidden></b></button>
    </form>
    <div class="chips" role="group" aria-label="Categoría">
      <button class="chip" data-cat="" aria-pressed="${!est.categoria}">Todas</button>
      ${CATEGORIAS.map((c) => `<button class="chip" data-cat="${c.id}" aria-pressed="${est.categoria === c.id}">${ico(c.icono)}${esc(c.corto || c.nombre)}</button>`).join('')}
    </div>
    ${cat ? `<div class="chips" role="group" aria-label="Subcategoría">
      <button class="chip chip-sub" data-sub="" aria-pressed="${!est.sub}">Todo</button>
      ${cat.subs.map((s) => `<button class="chip chip-sub" data-sub="${esc(s)}" aria-pressed="${est.sub === s}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="chips" data-activos role="group" aria-label="Filtros aplicados" hidden></div>
  </div>
  <div class="buscar-cuerpo"><aside class="filtros-lado" data-lado aria-label="Filtros"></aside>
  <div data-res aria-live="polite"><div class="cargando">Buscando…</div></div></div>`;

  const f = root.querySelector('[data-f]'), input = f.q, limpiarQ = root.querySelector('[data-limpiar-q]');
  // Busca al terminar de escribir (no en cada tecla) o al tocar "buscar" en el teclado.
  let espera = 0;
  input.addEventListener('input', () => {
    limpiarQ.hidden = !input.value;
    clearTimeout(espera);
    espera = setTimeout(() => { const q = input.value.trim(); if (q !== est.q && (q.length >= 2 || !q)) { est.q = q; resultados(); } }, 450);
  });
  f.onsubmit = (e) => { e.preventDefault(); clearTimeout(espera); est.q = input.value.trim(); input.blur(); guardarReciente(est.q); resultados(); };
  limpiarQ.onclick = () => { input.value = ''; limpiarQ.hidden = true; est.q = ''; input.focus(); resultados(); };
  root.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => {
    est.categoria = b.dataset.cat; est.sub = ''; est.talle = '';
    ctx.ir(est.categoria ? 'categoria-' + est.categoria : 'buscar');
  });
  root.querySelectorAll('[data-sub]').forEach((b) => b.onclick = () => { est.sub = b.dataset.sub; ctx.ir('categoria-' + est.categoria + (est.sub ? '~' + encodeURIComponent(est.sub) : '')); });
  root.querySelector('[data-filtros]').onclick = () => abrirFiltros();
  // Lleva la categoría elegida a la vista.
  root.querySelector('[data-cat][aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });

  function activos() {
    const l = [];
    if (est.estado) l.push(['estado', est.estado === 'nuevo' ? 'Nuevo' : 'Usado']);
    if (est.min || est.max) l.push(['precio', est.min && est.max ? `${fmt(est.min)} a ${fmt(est.max)}` : est.min ? `Desde ${fmt(est.min)}` : `Hasta ${fmt(est.max)}`]);
    if (est.talle) l.push(['talle', 'Talle ' + est.talle]);
    if (est.zona && lugar) l.push(['zona', 'En ' + lugar]);
    return l;
  }
  function pintarActivos() {
    const box = root.querySelector('[data-activos]'), l = activos(), n = root.querySelector('[data-nfiltros]');
    n.hidden = !l.length; n.textContent = l.length;
    box.hidden = !l.length;
    box.innerHTML = l.map(([k, t]) => `<button class="chip chip-quitar" data-quitar="${k}" aria-label="Quitar filtro: ${esc(t)}">${esc(t)}${ico('cerrar')}</button>`).join('')
      + (l.length > 1 ? '<button class="chip" data-quitar="todo">Limpiar todo</button>' : '');
    box.querySelectorAll('[data-quitar]').forEach((b) => b.onclick = () => {
      const k = b.dataset.quitar;
      if (k === 'estado' || k === 'todo') est.estado = '';
      if (k === 'precio' || k === 'todo') { est.min = ''; est.max = ''; }
      if (k === 'talle' || k === 'todo') est.talle = '';
      if (k === 'zona' || k === 'todo') est.zona = false;
      resultados();
    });
  }

  // El mismo formulario sirve para la hoja (celular) y para la columna lateral (compu).
  function htmlFiltros(pre, conAcciones) {
    const conTalle = cat && cat.variantes;
    return `<form class="form filtros-hoja" data-ff="${pre}">
      <fieldset class="segmento"><legend>Condición</legend>
        ${[['', 'Todos'], ['nuevo', 'Nuevo'], ['usado', 'Usado']].map(([v, t]) => `<label><input type="radio" name="estado" value="${v}" ${est.estado === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
      </fieldset>
      <fieldset><legend>Precio (ARS)</legend><div class="dos-col">
        <div class="campo"><label for="${pre}-min" class="sr">Mínimo</label><div class="con-prefijo"><span>$</span><input id="${pre}-min" name="min" type="number" inputmode="numeric" min="0" step="1" placeholder="Mín." value="${esc(est.min)}"></div></div>
        <div class="campo"><label for="${pre}-max" class="sr">Máximo</label><div class="con-prefijo"><span>$</span><input id="${pre}-max" name="max" type="number" inputmode="numeric" min="0" step="1" placeholder="Máx." value="${esc(est.max)}"></div></div>
      </div></fieldset>
      ${conTalle ? `<div class="campo"><label for="${pre}-talle">Talle</label><input id="${pre}-talle" name="talle" maxlength="10" placeholder="Ej.: 39 o M" value="${esc(est.talle)}"><small class="ayuda">Productos que tienen ese talle cargado.</small></div>` : ''}
      ${lugar ? `<label class="interruptor"><span><strong>Solo en ${esc(lugar)}</strong><small>La zona que elegiste.</small></span><input type="checkbox" role="switch" name="zona" ${est.zona ? 'checked' : ''}></label>` : ''}
      <div class="campo"><label for="${pre}-orden">Ordenar por</label><select id="${pre}-orden" name="orden">${Object.entries(ORDENES).map(([v, t]) => `<option value="${v}" ${est.orden === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <p class="error" data-err role="alert"></p>
      ${conAcciones ? '<div class="filtros-acc"><button class="btn btn-sec" type="button" data-limpiar>Limpiar</button><button class="btn btn-pri" type="submit">Ver resultados</button></div>'
        : '<button class="btn btn-sec" type="button" data-limpiar>Limpiar filtros</button><button class="sr" type="submit">Aplicar</button>'}
    </form>`;
  }
  function aplicar(ff) {
    const v = Object.fromEntries(new FormData(ff));
    const min = v.min ? Math.max(0, Math.round(+v.min)) : '', max = v.max ? Math.max(0, Math.round(+v.max)) : '';
    ff.querySelector('[data-err]').textContent = '';
    if (min !== '' && max !== '' && min > max) { ff.querySelector('[data-err]').textContent = 'El mínimo no puede ser mayor que el máximo.'; return false; }
    Object.assign(est, { estado: v.estado || '', min: min === '' ? '' : String(min), max: max === '' ? '' : String(max), talle: (v.talle || '').trim(), zona: !!v.zona, orden: v.orden || 'recientes' });
    return true;
  }
  const limpiarTodo = () => Object.assign(est, { estado: '', min: '', max: '', talle: '', zona: false, orden: 'recientes' });
  function abrirFiltros() {
    const { el, cerrar } = hoja(htmlFiltros('fi', true), { titulo: 'Filtros' });
    const ff = el.querySelector('[data-ff]');
    ff.querySelector('[data-limpiar]').onclick = () => { limpiarTodo(); cerrar(); resultados(); };
    ff.onsubmit = (e) => { e.preventDefault(); if (aplicar(ff)) { cerrar(); resultados(); } };
  }
  // Columna lateral en la compu: aplica al momento (precio y talle al terminar de escribir).
  const lado = root.querySelector('[data-lado]');
  function pintarLado() {
    lado.innerHTML = `<h2 class="lado-tit">Filtros</h2>${htmlFiltros('fl', false)}`;
    const ff = lado.querySelector('[data-ff]');
    let t2 = 0;
    ff.addEventListener('change', () => { if (aplicar(ff)) resultados(false); });
    ff.addEventListener('input', (e) => { if (e.target.type === 'number' || e.target.name === 'talle') { clearTimeout(t2); t2 = setTimeout(() => { if (aplicar(ff)) resultados(false); }, 600); } });
    ff.onsubmit = (e) => { e.preventDefault(); if (aplicar(ff)) resultados(false); };
    ff.querySelector('[data-limpiar]').onclick = () => { limpiarTodo(); resultados(); };
  }

  let turno = 0;
  async function resultados(repintarLado = true) {
    const n = ++turno;
    pintarActivos();
    if (repintarLado) pintarLado();
    const box = root.querySelector('[data-res]');
    // Fase 4.4: de a páginas (48) con "Ver más": no se leen 300 publicaciones por cada búsqueda.
    const filtro = { q: est.q, categoria: est.categoria, sub: est.sub, estado: est.estado, orden: est.orden, paginar: true };
    if (est.zona) { if (ctx.zona.localidad) filtro.localidad = ctx.zona.localidad; else filtro.provincia = ctx.zona.provincia; }
    let l;
    try { l = await ctx.d.listar(filtro); }
    catch (e) {
      if (n !== turno) return;
      box.innerHTML = `<div class="vacio">${ico('actualizar', 'vacio-ico')}<strong>No pudimos buscar</strong><p>Revisá tu conexión e intentá de nuevo.</p><button class="btn btn-pri" data-otra>Reintentar</button></div>`;
      box.querySelector('[data-otra]').onclick = () => resultados(); return;
    }
    if (n !== turno || !box.isConnected) return;
    // Filtros que se aplican sobre lo que ya trajo la consulta (sin lecturas extra).
    let pagina = 0, cursor = l.cursor, mas = l.mas;
    const local = (x) => {
      if (est.min) x = x.filter((p) => Number(p.precio) >= Number(est.min));
      if (est.max) x = x.filter((p) => Number(p.precio) <= Number(est.max));
      if (est.talle) x = x.filter((p) => ((p.variantes && p.variantes.talles) || []).some((t) => normalizar(t) === normalizar(est.talle)));
      return x;
    };
    l = local(l);
    const titulo = est.q ? `“${esc(est.q)}”` : est.sub ? esc(est.sub) : cat ? esc(cat.nombre) : 'Todo';
    const rec = !est.q && !cat ? recientes() : [];
    const cabecera = `
      ${!est.q && !cat ? `<div class="pad" style="padding-top:14px"><div class="explorar-links"><a href="#categorias">${ico('grilla')} Todas las categorías</a><a href="#tiendas">${ico('tienda')} Tiendas</a></div>
        ${rec.length ? `<div class="recientes" style="margin-top:12px"><span class="txt-sec">Buscaste hace poco</span>${rec.map((q) => `<button class="chip chip-sub" data-rec="${esc(q)}">${ico('historial')}${esc(q)}</button>`).join('')}</div>` : ''}</div>` : ''}`;
    box.innerHTML = cabecera + (l.length
      ? `<div class="res-cab"><span><strong>${titulo}</strong> · <span data-cuantos>${l.length}${mas ? '+' : ''} ${l.length === 1 ? 'resultado' : 'resultados'}</span></span>
          <label><span class="sr">Ordenar por</span><select data-orden>${Object.entries(ORDENES).map(([v, t]) => `<option value="${v}" ${est.orden === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div data-grillas>${grilla(l)}</div>
          ${mas ? '<div class="centro" style="padding:16px"><button class="btn btn-sec" data-mas>Ver más resultados</button></div>' : ''}`
      : vacio(est.q || est.categoria || activos().length ? 'No encontramos lo que buscás' : 'Todavía no hay publicaciones',
        est.q || est.categoria || activos().length ? 'Probá con otras palabras, sacá algún filtro o pedilo: los comercios de tu zona te pueden ofrecer.' : 'Pedí lo que necesitás o publicá algo para vender.',
        `<div class="fila-btns"><a class="btn btn-pri" href="#solicitar">Pedir algo</a>${activos().length ? '<button class="btn btn-sec" data-quitar-todo>Quitar filtros</button>' : '<a class="btn btn-sec" href="#publicar">Vender</a>'}</div>`, 'buscar'));
    const bMas = box.querySelector('[data-mas]');
    if (bMas) bMas.onclick = async () => {
      bMas.disabled = true;
      try {
        const sig = await ctx.d.listar({ ...filtro, pagina: ++pagina, cursor });
        if (n !== turno) return;
        cursor = sig.cursor; mas = sig.mas;
        const ya = new Set(l.map((p) => p.id)), nuevos = local(sig).filter((p) => !ya.has(p.id));
        l.push(...nuevos);
        if (nuevos.length) box.querySelector('[data-grillas]').insertAdjacentHTML('beforeend', grilla(nuevos));
        box.querySelector('[data-cuantos]').textContent = `${l.length}${mas ? '+' : ''} resultados`;
        if (!mas) bMas.parentElement.remove(); else bMas.disabled = false;
      } catch { bMas.disabled = false; }
    };
    box.querySelector('[data-orden]')?.addEventListener('change', (e) => { est.orden = e.target.value; resultados(); });
    box.querySelector('[data-quitar-todo]')?.addEventListener('click', () => { Object.assign(est, { estado: '', min: '', max: '', talle: '', zona: false }); resultados(); });
    box.querySelectorAll('[data-rec]').forEach((b) => b.onclick = () => { est.q = b.dataset.rec; input.value = est.q; limpiarQ.hidden = false; resultados(); });
  }
  await resultados();
}
