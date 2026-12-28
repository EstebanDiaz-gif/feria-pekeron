// Crear y editar publicación.
import { esc, srcSeguro } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { toast, cargandoBtn } from '../lib/dom.js';
import { comprimir, pesoGuardadoKB } from '../lib/fotos.js';
import * as Fund from '../lib/fundadores.js';
import { fotos as CFG } from '../config.js';
import { CATEGORIAS, categoria } from '../datos/catalogo.js';
import { camposUbicacion, enlazarUbicacion } from './zona.js';

const RAPIDOS = { talles: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '36', '37', '38', '39', '40', '41', '42', '43'], colores: ['Negro', 'Blanco', 'Gris', 'Azul', 'Rojo', 'Verde', 'Beige', 'Rosa'] };
// Firestore guarda hasta 1 MB por documento: mientras las fotos vayan adentro, se limita el total.
const MAX_KB_FIREBASE = 850; // tamaño codificado; deja margen al resto del documento
const PASOS = ['Producto', 'Fotos', 'Detalles', 'Resumen'];

export async function vista(root, r, ctx) {
  const u = ctx.usuario;
  let p = null;
  if (r.nombre === 'editar') {
    p = await ctx.d.publicacion(r.param);
    if (p && ctx.d.fotosDe) p = { ...p, fotos: await ctx.d.fotosDe(p) };   // fase 4.4: fotos completas para editar
    if (!p || p.uid !== u.uid) { root.innerHTML = '<div class="vacio"><strong>No podés editar esta publicación</strong><a class="btn btn-pri" href="#panel">Ir al panel</a></div>'; return; }
  }
  const v = p || { estado: 'nuevo', disponibilidad: 'disponible', provincia: u.provincia, localidad: u.localidad, barrio: u.barrio, variantes: {} };
  const st = { fotos: (v.fotos || []).map(srcSeguro).filter(Boolean), talles: [...((v.variantes || {}).talles || [])], colores: [...((v.variantes || {}).colores || [])] };
  const maxFotoKB = Math.max(MAX_KB_FIREBASE, (p?.fotos || []).reduce((a,s) => a + pesoGuardadoKB(s), 0));
  const sinWa = !u.whatsapp;

  root.innerHTML = `
  <div class="barra-vista"><a class="btn-ico" href="${p ? '#mis-productos' : '#panel'}" aria-label="Volver">${ico('atras')}</a><h1>${p ? 'Editar publicación' : 'Vender un producto'}</h1></div>
  ${sinWa ? `<div class="nota nota-aviso">${ico('info')}<span>No cargaste tu WhatsApp: los compradores no van a poder escribirte. <a href="#perfil">Cargalo en tu perfil</a>.</span></div>` : ''}
  <ol class="pasos-pub" data-pasos>
    ${PASOS.map((n, i) => `<li data-ir-paso="${i + 1}"><span class="pp-num">${i + 1}</span><span>${n}</span></li>`).join('')}
  </ol>
  <form class="form form-publicar" data-f novalidate>
    <section class="bloque paso" data-paso="1">
      <h2>Información del producto</h2>
      <div class="campo"><label for="p-tit">Nombre del producto</label>
        <input id="p-tit" name="titulo" required maxlength="80" value="${esc(v.titulo || '')}" placeholder="Ej.: Zapatillas urbanas blancas">
        <small class="ayuda">Marca, modelo y lo más importante. <span data-cuenta>0</span>/80</small></div>
      <div class="dos-col">
        <div class="campo"><label for="p-cat">Categoría</label>
          <select id="p-cat" name="categoria" required><option value="">Elegí…</option>
          ${CATEGORIAS.map((c) => `<option value="${c.id}" ${v.categoria === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></div>
        <div class="campo"><label for="p-sub">Subcategoría</label><select id="p-sub" name="subcategoria" required></select></div>
      </div>
      <div class="campo"><label for="p-desc">Descripción</label>
        <textarea id="p-desc" name="descripcion" rows="5" maxlength="2000" placeholder="Contá cómo es, medidas, detalles, si hacés envíos…">${esc(v.descripcion || '')}</textarea></div>
      <div class="dos-col">
        <div class="campo"><label for="p-precio">Precio</label>
          <div class="con-prefijo"><span>$</span><input id="p-precio" name="precio" inputmode="numeric" autocomplete="off" required value="${v.precio ? esc(Number(v.precio).toLocaleString('es-AR')) : ''}" placeholder="Ej.: 45.000"></div></div>
        <div class="campo"><label for="p-stock">Cantidad <span class="opc">(opcional)</span></label>
          <input id="p-stock" name="stock" type="number" min="1" max="9999" inputmode="numeric" value="${v.stock ? esc(v.stock) : ''}" placeholder="Ej.: 5"></div>
      </div>
    </section>

    <section class="bloque paso" data-paso="2" hidden>
      <h2>Fotos <span class="opc">hasta ${CFG.max} · la primera es la principal</span></h2>
      <div class="fotos-edit" data-fotos></div>
      <p class="ayuda" data-peso></p>
      <h2 class="h2-sep">Estado del producto</h2>
      <fieldset class="segmento"><legend>Estado</legend>
        <label><input type="radio" name="estado" value="nuevo" ${v.estado !== 'usado' ? 'checked' : ''}><span>Nuevo</span></label>
        <label><input type="radio" name="estado" value="usado" ${v.estado === 'usado' ? 'checked' : ''}><span>Usado</span></label>
      </fieldset>
      <h2 class="h2-sep">Ubicación</h2>
      ${camposUbicacion(v)}
    </section>

    <section class="paso" data-paso="3" hidden>
    <section class="bloque" data-variantes>
      <h2>Talles y colores <span class="opc">(opcional)</span></h2>
      <p class="ayuda">Si tenés el producto en varios talles o colores, cargalos acá.</p>
      ${['talles', 'colores'].map((k) => `<div class="campo">
        <label for="v-${k}">${k === 'talles' ? 'Talles' : 'Colores'}</label>
        <div class="chip-input"><input id="v-${k}" data-nuevo="${k}" maxlength="20" placeholder="${k === 'talles' ? 'Ej.: M o 40' : 'Ej.: Negro'}" enterkeyhint="done">
          <button type="button" class="btn btn-sec btn-chico" data-agregar="${k}">Agregar</button></div>
        <div class="chips-elegidos" data-lista="${k}"></div>
        <div class="rapidos">${RAPIDOS[k].map((x) => `<button type="button" class="chip chip-mini" data-rapido="${k}" data-val="${esc(x)}">+ ${esc(x)}</button>`).join('')}</div>
      </div>`).join('')}
    </section>

    <section class="bloque">
      <h2>Disponibilidad</h2>
      <fieldset class="segmento"><legend class="sr">Disponibilidad</legend>
        <label><input type="radio" name="disponibilidad" value="disponible" ${v.disponibilidad !== 'pausada' && v.disponibilidad !== 'vendida' ? 'checked' : ''}><span>Publicar ahora</span></label>
        <label><input type="radio" name="disponibilidad" value="pausada" ${v.disponibilidad === 'pausada' ? 'checked' : ''}><span>Guardar pausada</span></label>
        ${p ? `<label><input type="radio" name="disponibilidad" value="vendida" ${v.disponibilidad === 'vendida' ? 'checked' : ''}><span>Vendida</span></label>` : ''}
      </fieldset>
    </section>
    </section>

    <section class="bloque paso" data-paso="4" hidden>
      <h2>Resumen</h2>
      <div class="resumen-pub" data-resumen></div>
    </section>

    <p class="error" data-err role="alert"></p>
    <div class="barra-accion barra-form">
      <button class="btn btn-sec" type="button" data-anterior hidden>${ico('atras')} Atrás</button>
      <button class="btn btn-pri ancho btn-grande" type="submit" data-siguiente>Siguiente ${ico('derecha')}</button>
    </div>
  </form>`;

  enlazarUbicacion(root);
  // Precio con separador de miles mientras se escribe (45000 → 45.000). Se guarda como número.
  const inPrecio = root.querySelector('#p-precio');
  inPrecio.addEventListener('input', () => {
    const dig = inPrecio.value.replace(/\D/g, '').slice(0, 10);
    inPrecio.value = dig ? Number(dig).toLocaleString('es-AR') : '';
  });
  const f = root.querySelector('[data-f]'), err = root.querySelector('[data-err]');
  const selCat = f.categoria, selSub = f.subcategoria;

  function pintarSubs(valor) {
    const c = categoria(selCat.value);
    selSub.innerHTML = c ? c.subs.map((s) => `<option ${s === valor ? 'selected' : ''}>${esc(s)}</option>`).join('') : '<option value="">Primero, la categoría</option>';
    selSub.disabled = !c;
  }
  selCat.onchange = () => pintarSubs('');
  pintarSubs(v.subcategoria);

  const cuenta = root.querySelector('[data-cuenta]');
  const contar = () => { cuenta.textContent = f.titulo.value.length; };
  f.titulo.oninput = contar; contar();

  // ---- Fotos ----
  const boxF = root.querySelector('[data-fotos]'), peso = root.querySelector('[data-peso]');
  function pintarFotos() {
    boxF.innerHTML = st.fotos.map((s, i) => `<div class="foto-mini">
        <img src="${s}" alt="Foto ${i + 1}">${i === 0 ? '<span class="sello">Principal</span>' : ''}
        <div class="foto-acc">
          ${i > 0 ? `<button type="button" class="btn-ico chico" data-prin="${i}" aria-label="Usar como principal">${ico('check')}</button>` : ''}
          <button type="button" class="btn-ico chico" data-quitar="${i}" aria-label="Quitar foto ${i + 1}">${ico('cerrar')}</button></div></div>`).join('')
      + (st.fotos.length < CFG.max ? `<label class="foto-agregar">${ico('camara')}<span>${st.fotos.length ? 'Agregar' : 'Agregar fotos'}</span>
          <input type="file" accept="image/*" multiple data-archivo class="sr"></label>` : '');
    const kb = st.fotos.reduce((a, s) => a + pesoGuardadoKB(s), 0);
    peso.textContent = st.fotos.length ? `${st.fotos.length} ${st.fotos.length === 1 ? 'foto' : 'fotos'} · ${kb} KB${ctx.d.modo === 'firebase' ? ` de ${maxFotoKB} KB` : ''}` : 'Las publicaciones con fotos se venden mucho más.';
    const inp = boxF.querySelector('[data-archivo]');
    if (inp) inp.onchange = async () => {
      const lista = [...inp.files].slice(0, CFG.max - st.fotos.length);
      peso.textContent = 'Preparando fotos…';
      for (const file of lista) {
        try { st.fotos.push(await comprimir(file)); } catch (e) { toast(e.message, 'error'); }
      }
      pintarFotos();
    };
    boxF.querySelectorAll('[data-quitar]').forEach((b) => b.onclick = () => { st.fotos.splice(+b.dataset.quitar, 1); pintarFotos(); });
    boxF.querySelectorAll('[data-prin]').forEach((b) => b.onclick = () => { const [x] = st.fotos.splice(+b.dataset.prin, 1); st.fotos.unshift(x); pintarFotos(); });
  }
  pintarFotos();

  // ---- Variantes ----
  function pintarVar(k) {
    const box = root.querySelector(`[data-lista="${k}"]`);
    box.innerHTML = st[k].map((x, i) => `<span class="chip-sel">${esc(x)}<button type="button" data-sacar="${k}" data-i="${i}" aria-label="Quitar ${esc(x)}">${ico('cerrar')}</button></span>`).join('');
    box.querySelectorAll('[data-sacar]').forEach((b) => b.onclick = () => { st[k].splice(+b.dataset.i, 1); pintarVar(k); });
  }
  const agregar = (k, val) => {
    const x = String(val || '').trim().slice(0, 20);
    if (!x || st[k].some((y) => y.toLowerCase() === x.toLowerCase()) || st[k].length >= 30) return;
    st[k].push(x); pintarVar(k);
  };
  ['talles', 'colores'].forEach((k) => {
    pintarVar(k);
    const inp = root.querySelector(`[data-nuevo="${k}"]`);
    root.querySelector(`[data-agregar="${k}"]`).onclick = () => { agregar(k, inp.value); inp.value = ''; inp.focus(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(k, inp.value); inp.value = ''; } };
  });
  root.querySelectorAll('[data-rapido]').forEach((b) => b.onclick = () => agregar(b.dataset.rapido, b.dataset.val));

  // ---- Pasos: Producto → Fotos → Detalles → Resumen ----
  let paso = 1, maxVisto = p ? 4 : 1;
  const btnSig = root.querySelector('[data-siguiente]'), btnAnt = root.querySelector('[data-anterior]');
  const leerPrecio = () => Number(String(f.precio.value || '').replace(/\./g, '').replace(',', '.'));
  function irPaso(n) {
    paso = Math.max(1, Math.min(4, n)); maxVisto = Math.max(maxVisto, paso); err.textContent = '';
    root.querySelectorAll('[data-paso]').forEach((x) => { x.hidden = +x.dataset.paso !== paso; });
    root.querySelectorAll('[data-ir-paso]').forEach((li) => {
      const k = +li.dataset.irPaso;
      li.classList.toggle('on', k === paso); li.classList.toggle('hecho', k < paso); li.classList.toggle('se-puede', k <= maxVisto && k !== paso);
    });
    btnAnt.hidden = paso === 1;
    btnSig.innerHTML = paso < 4 ? `Siguiente ${ico('derecha')}` : (p ? 'Guardar cambios' : 'Publicar gratis');
    // Mismo botón azul en todos los pasos; cambia el texto.
    if (paso === 4) pintarResumen();
    window.scrollTo(0, 0);
  }
  function validarPaso(n) {
    if (n === 1) {
      if (f.titulo.value.trim().length < 3) return ['Escribí el nombre del producto.', f.titulo];
      if (!f.categoria.value) return ['Elegí una categoría.', selCat];
      const pr = leerPrecio(); if (!Number.isFinite(pr) || pr <= 0) return ['Poné un precio mayor a cero.', f.precio];
    }
    if (n === 2) {
      if (!String(f.localidad.value || '').trim()) return ['Elegí la localidad.', f.localidad];
      if (ctx.d.modo === 'firebase' && st.fotos.reduce((x, y) => x + pesoGuardadoKB(y), 0) > maxFotoKB) return ['Las fotos pesan demasiado: sacá alguna.', null];
    }
    return null;
  }
  function pintarResumen() {
    const d = Object.fromEntries(new FormData(f)); const c = categoria(d.categoria);
    const fila = (k, x) => (x ? `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>` : '');
    const dispTxt = { disponible: 'Se publica ahora', pausada: 'Queda pausada (no la ve nadie)', vendida: 'Vendida' }[d.disponibilidad] || '';
    root.querySelector('[data-resumen]').innerHTML = `
      <div class="rp-cab">${st.fotos[0] ? `<img src="${st.fotos[0]}" alt="">` : `<span class="rp-sin">${ico('foto')}</span>`}
        <div><strong>${esc(d.titulo)}</strong><span class="rp-precio">$ ${leerPrecio().toLocaleString('es-AR')}</span>
        <small>${st.fotos.length ? `${st.fotos.length} ${st.fotos.length === 1 ? 'foto' : 'fotos'}` : 'Sin fotos: se venden mucho más con fotos'}</small></div></div>
      <dl class="datos">${fila('Categoría', c ? c.nombre + (d.subcategoria ? ' › ' + d.subcategoria : '') : '')}${fila('Estado', d.estado === 'usado' ? 'Usado' : 'Nuevo')}
        ${fila('Ubicación', [d.barrio, d.localidad, d.provincia].filter(Boolean).join(', '))}${fila('Talles', st.talles.join(', '))}${fila('Colores', st.colores.join(', '))}
        ${fila('Cantidad', d.stock)}${fila('Publicación', dispTxt)}</dl>
      ${d.descripcion ? `<p class="rp-desc">${esc(String(d.descripcion).slice(0, 220))}${String(d.descripcion).length > 220 ? '…' : ''}</p>` : ''}
      <p class="ayuda">${ico('info')} Publicar es gratis y sin comisiones. La podés editar cuando quieras.</p>`;
  }
  btnAnt.onclick = () => irPaso(paso - 1);
  root.querySelectorAll('[data-ir-paso]').forEach((li) => li.onclick = () => {
    const k = +li.dataset.irPaso; if (k > maxVisto || k === paso) return;
    for (let n = 1; n < k; n++) { const m = validarPaso(n); if (m) { irPaso(n); err.textContent = m[0]; return; } }
    irPaso(k);
  });
  const volver = root.querySelector('.barra-vista .btn-ico');
  volver.addEventListener('click', (e) => { if (paso > 1) { e.preventDefault(); irPaso(paso - 1); } });
  irPaso(1);

  // ---- Guardar ----
  f.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    if (paso < 4) {
      const m = validarPaso(paso);
      if (m) { err.textContent = m[0]; if (m[1]) m[1].focus(); return; }
      irPaso(paso + 1); return;
    }
    for (const n of [1, 2]) { const m = validarPaso(n); if (m) { irPaso(n); err.textContent = m[0]; if (m[1]) m[1].focus(); return; } }
    const d = Object.fromEntries(new FormData(f));
    const precio = Number(String(d.precio || '').replace(/\./g, '').replace(',', '.'));
    const falta = (m, el) => { err.textContent = m; if (el) el.focus(); };
    if (String(d.titulo || '').trim().length < 3) return falta('Escribí el nombre del producto.', f.titulo);
    if (!d.categoria) return falta('Elegí una categoría.', selCat);
    if (!Number.isFinite(precio) || precio <= 0) return falta('Poné un precio mayor a cero.', f.precio);
    if (!String(d.localidad || '').trim()) return falta('Elegí la localidad.', f.localidad);
    if (ctx.d.modo === 'firebase' && st.fotos.reduce((a, s) => a + pesoGuardadoKB(s), 0) > maxFotoKB) return falta('Las fotos pesan demasiado: sacá alguna.');
    const datos = {
      id: p ? p.id : undefined,
      titulo: d.titulo.trim(), descripcion: String(d.descripcion || '').trim(),
      precio: Math.round(precio), moneda: 'ARS',
      categoria: d.categoria, subcategoria: d.subcategoria || '',
      estado: d.estado === 'usado' ? 'usado' : 'nuevo',
      stock: d.stock ? Math.max(1, Math.min(9999, parseInt(d.stock, 10) || 1)) : null,
      variantes: { talles: st.talles, colores: st.colores },
      fotos: st.fotos,
      provincia: d.provincia, localidad: d.localidad.trim(), barrio: String(d.barrio || '').trim(),
      disponibilidad: ['disponible', 'pausada', 'vendida'].includes(d.disponibilidad) ? d.disponibilidad : 'disponible',
    };
    if (!p) delete datos.id;
    const b = btnSig; cargandoBtn(b, true, p ? 'Guardando…' : 'Publicando…');
    try {
      const id = await ctx.d.guardarPublicacion(datos);
      toast(p ? 'Cambios guardados.' : datos.disponibilidad === 'disponible' ? '¡Publicado!' : 'Guardada como pausada.');
      ctx.ir('producto-' + id);
      if (datos.disponibilidad === 'disponible') Fund.reclamar(ctx, id).catch(() => {});
    } catch (x) { err.textContent = x.message; cargandoBtn(b, false); }
  };
}
