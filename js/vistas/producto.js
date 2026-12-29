// Detalle de una publicación: fotos, precio, descripción, vendedor, ubicación y WhatsApp.
import { esc, srcSeguro, fmtPrecio, waLink } from '../lib/util.js';
import { protegerWhatsApp } from '../lib/acceso.js';
import { insignia } from '../lib/fundadores.js';
import { ico } from '../lib/iconos.js';
import { toast, hoja, cargandoBtn } from '../lib/dom.js';
import { categoria, ESTADOS } from '../datos/catalogo.js';
import { avatar, grilla, metaPub, vacio, atras } from './componentes.js';

let reservarActual = null, escuchando = false;

export async function vista(root, r, ctx) {
  const p = await ctx.d.publicacion(r.param);
  const u = ctx.usuario;
  const mia = p && u && p.uid === u.uid;
  const admin = !!(p && p.disponibilidad === 'pausada' && !mia && u && ctx.d.esAdmin && await ctx.d.esAdmin().catch(() => false));
  if (!p || (p.disponibilidad === 'pausada' && !mia && !admin)) {
    root.innerHTML = vacio('Esta publicación no está disponible', 'Puede que la hayan pausado o borrado.', '<a class="btn btn-pri" href="#buscar">Ver otras publicaciones</a>');
    return;
  }
  // Fase 4.4: las fotos completas se bajan recién acá (los listados usan una miniatura), junto con la tienda.
  const [t, completas] = await Promise.all([p.tienda ? ctx.d.tienda(p.tienda) : null, ctx.d.fotosDe ? ctx.d.fotosDe(p).catch(() => p.fotos || []) : p.fotos || []]);
  const fotos = (completas || []).map(srcSeguro).filter(Boolean);
  const cat = categoria(p.categoria);
  const vendida = p.disponibilidad === 'vendida';
  const url = location.href.split('#')[0] + '#producto-' + p.id;
  const wa = waLink((t && t.whatsapp) || p.whatsapp,`Hola! Vi "${p.titulo}" (${fmtPrecio(p.precio)}) en Pekeron. ¿Sigue disponible?\n${url}`);
  const otras = p.tienda ? (await ctx.d.listar({ tienda: p.tienda, limite: 7 })).filter((x) => x.id !== p.id).slice(0, 6) : [];
  const v = p.variantes || {};
  const lugar = [p.barrio, p.localidad, p.provincia].filter(Boolean).join(', ');

  const nFotos = fotos.length;
  const talles = (v.talles || []).filter(Boolean), colores = (v.colores || []).filter(Boolean);
  const stock = Number(p.stock) || 0;
  const quien = t ? t.nombre : p.vendedorNombre;

  root.innerHTML = `
  <div class="barra-vista sin-borde">
    <button class="btn-ico" data-atras aria-label="Volver">${ico('atras')}</button>
    <h1 class="sr">${esc(p.titulo)}</h1>
    <div class="barra-acc">
      <button class="btn-ico" data-compartir aria-label="Compartir publicación">${ico('compartir')}</button>
      <button class="btn-ico" data-fav aria-pressed="false" aria-label="Guardar en favoritos">${ico('corazon')}</button>
    </div>
  </div>
  <div class="detalle">
    <div class="galeria-wrap">
      <div class="galeria">
        ${nFotos ? `<div class="galeria-pista" data-pista tabindex="0" aria-label="Fotos de ${esc(p.titulo)}">${fotos.map((x, i) => `<img src="${x}" alt="Foto ${i + 1} de ${nFotos}: ${esc(p.titulo)}" ${i ? 'loading="lazy"' : ''}>`).join('')}</div>`
        : `<div class="galeria-vacia">${ico('foto')}<span>El vendedor no cargó fotos</span></div>`}
      </div>
      ${nFotos > 1 ? `<div class="galeria-puntos" aria-hidden="true" data-puntos>${fotos.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div><p class="sr" aria-live="polite" data-num>Foto 1 de ${nFotos}</p>` : ''}
    </div>

    <div class="detalle-info">
      ${mia ? `<div class="nota">${ico('info')}<span>Es tu publicación${p.disponibilidad !== 'disponible' ? ` · <b>${p.disponibilidad === 'vendida' ? 'marcada como vendida' : 'pausada: no la ve nadie'}</b>` : ''}. <a href="#editar-${esc(p.id)}">Editar</a></span></div>` : ''}
      <h2 class="detalle-tit">${esc(p.titulo)}</h2>
      <p class="detalle-precio">${fmtPrecio(p.precio)}</p>
      <p class="detalle-vend">${ico(t ? 'tienda' : 'usuario')}<span>${esc(quien)}${p.localidad ? ' · ' + esc(p.localidad) : ''}</span></p>
      <div class="det-chips">
        <span class="det-chip">${esc(ESTADOS[p.estado] || '')}</span>
        ${p.subcategoria ? `<span class="det-chip">${esc(p.subcategoria)}</span>` : ''}
        ${vendida ? '<span class="chip-estado gris">Vendido</span>' : ''}
      </div>

      ${talles.length || colores.length ? `<div class="variantes">
        ${talles.length ? `<fieldset><legend class="etq">Talle</legend><div class="opciones">${talles.map((x) => `<label class="opcion"><input type="radio" name="talle" value="${esc(x)}" ${talles.length === 1 ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div></fieldset>` : ''}
        ${colores.length ? `<fieldset><legend class="etq">Color</legend><div class="opciones">${colores.map((x) => `<label class="opcion"><input type="radio" name="color" value="${esc(x)}" ${colores.length === 1 ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div></fieldset>` : ''}
        <p class="ayuda">Elegí ${talles.length && colores.length ? 'talle y color' : talles.length ? 'tu talle' : 'el color'} y lo sumamos al mensaje para el vendedor.</p>
      </div>` : ''}

      <div class="entrega">${ico('caja')}<span><strong>Retiro o envío a coordinar con el vendedor</strong>
        ${stock ? `El vendedor cargó ${stock} ${stock === 1 ? 'unidad' : 'unidades'}. ` : p.ultimas ? 'Quedan pocas unidades. ' : ''}Consultá disponibilidad antes de ir o pagar.</span></div>

      ${p.descripcion ? `<h2 class="sub-tit">Descripción</h2><p class="descripcion">${esc(p.descripcion)}</p>` : ''}

      <dl class="datos">
        <div><dt>Estado</dt><dd>${esc(ESTADOS[p.estado] || '')}</dd></div>
        ${cat ? `<div><dt>Categoría</dt><dd><a href="#categoria-${esc(cat.id)}">${esc(cat.nombre)}</a>${p.subcategoria ? ' › ' + esc(p.subcategoria) : ''}</dd></div>` : ''}
        ${lugar ? `<div><dt>Ubicación</dt><dd>${esc(lugar)}</dd></div>` : ''}
        ${p.creado ? `<div><dt>Publicado</dt><dd>${esc(metaPub(p).split(' · ').pop())}</dd></div>` : ''}
      </dl>

      <h2 class="sub-tit">Vendedor</h2>
      <div class="vendedor">
        ${avatar(t || { nombre: p.vendedorNombre })}
        <div class="vendedor-txt"><strong>${esc(quien)}</strong>${insignia(p.uid)}
          <span class="txt-sec">${t ? (t.origen === 'gestion' ? 'Tienda con Pekeron Gestión' : 'Tienda en Pekeron') : 'Vendedor particular'}</span>
          ${lugar ? `<span class="txt-sec vend-lugar">${ico('ubicacion')} ${esc(p.localidad || lugar)}</span>` : ''}</div>
        ${t ? `<a class="btn btn-sec btn-chico" href="#tienda-${esc(t.slug)}">Ver tienda</a>` : ''}
      </div>

      <div class="nota nota-aviso">${ico('escudo')}<span>Comprá seguro: mirá el producto antes de pagar y nunca mandes una seña a alguien que no conocés. Pekeron no cobra ni intermedia en el pago.</span></div>

      <div class="barra-accion">
        ${vendida ? '<span class="btn btn-sec" aria-disabled="true">Este producto ya se vendió</span>'
          : wa ? `<a class="btn btn-wa btn-grande" href="${esc(wa)}" target="_blank" rel="noopener" data-consultar>${ico('chat')} Consultar al vendedor</a>`
          : '<span class="btn btn-sec" aria-disabled="true">El vendedor no cargó un contacto</span>'}
        ${p.origen === 'gestion' && /^https:\/\/pekeronapp\.com\//.test(p.linkCatalogo || '') ? `<a class="btn btn-sec btn-catalogo" href="${esc(p.linkCatalogo)}" target="_blank" rel="noopener">${ico('tienda')} Ver el catálogo completo y pedir</a>` : ''}
        ${!vendida && wa ? '<span class="barra-accion-txt">Se abre WhatsApp con un mensaje listo para enviar.</span>' : ''}
      </div>
    </div>

    <div class="detalle-pie">
      ${!mia && p.origen !== 'gestion' ? `<button class="btn-link txt-sec" data-denunciar>${ico('info')} Denunciar esta publicación</button>` : ''}
      <div data-admin-pub></div>
    </div>

    ${otras.length ? `<section class="seccion"><div class="seccion-cab"><h2>Más de ${esc(t.nombre)}</h2><a href="#tienda-${esc(t.slug)}">Ver tienda</a></div>${grilla(otras, { mostrarTienda: false })}</section>` : ''}
  </div>`;

  // El talle o color elegido viaja en el mensaje de WhatsApp.
  const btnC = root.querySelector('[data-consultar]');
  const armarMensaje = () => {
    if (!btnC) return;
    const tl = root.querySelector('input[name=talle]:checked'), co = root.querySelector('input[name=color]:checked');
    const extra = [tl ? 'talle ' + tl.value : '', co ? 'color ' + co.value : ''].filter(Boolean).join(', ');
    const link = waLink((t && t.whatsapp) || p.whatsapp, `Hola! Vi "${p.titulo}" (${fmtPrecio(p.precio)}) en Pekeron${extra ? ' (' + extra + ')' : ''}. ¿Sigue disponible?\n${url}`);
    if (link) btnC.href = link;
  };
  root.querySelectorAll('input[name=talle], input[name=color]').forEach((x) => x.addEventListener('change', armarMensaje));
  // En el celular la acción queda fija abajo: se reserva su alto para que no tape el final de la ficha.
  const barra = root.querySelector('.detalle-info > .barra-accion');
  const reservar = () => { if (root.isConnected && location.hash.startsWith('#producto-')) root.style.paddingBottom = matchMedia('(max-width: 899px)').matches && barra ? barra.offsetHeight + 'px' : ''; };
  reservar(); requestAnimationFrame(reservar);
  reservarActual = reservar;
  if (!escuchando) { escuchando = true; addEventListener('resize', () => reservarActual && reservarActual(), { passive: true }); }
  armarMensaje();

  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'inicio');
  if (!mia) ctx.d.registrarVisto(p);

  // Favorito
  const fav = root.querySelector('[data-fav]');
  const pintarFav = (si) => { fav.setAttribute('aria-pressed', si); fav.classList.toggle('on', si); fav.setAttribute('aria-label', si ? 'Quitar de favoritos' : 'Guardar en favoritos'); };
  ctx.d.esFavorito(p.id).then(pintarFav).catch(() => {});
  fav.onclick = async () => {
    const si = fav.getAttribute('aria-pressed') !== 'true';
    pintarFav(si);
    try { await ctx.d.ponerFavorito(p, si); toast(si ? 'Guardado en favoritos.' : 'Quitado de favoritos.'); }
    catch (e) { pintarFav(!si); toast(e.message, 'error'); }
  };

  // Para escribir hace falta cuenta (navegar no).
  if (protegerWhatsApp(root, ctx, { vendedor: (t && t.nombre) || '' }) === 'listo') toast('¡Listo! Ya podés escribirle por WhatsApp.');
  // Consulta: queda registrada para el aviso "¿Ya lo vendiste?" del vendedor y en "Consultados" del comprador.
  const btnWa = root.querySelector('.btn-wa');
  if (btnWa && !mia) btnWa.addEventListener('click', () => { ctx.d.registrarConsulta(p).catch(() => {}); });
  root.querySelector('[data-compartir]').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: p.titulo, text: `${p.titulo} · ${fmtPrecio(p.precio)} en Pekeron`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copiado. Pegalo donde quieras compartirlo.'); }
    catch { toast('No se pudo copiar el link en este navegador.', 'error'); }
  };
  // ---- Fase 4.5: denuncias y moderación ----
  const bDen = root.querySelector('[data-denunciar]');
  if (bDen) bDen.onclick = () => abrirDenuncia(p, ctx);
  if (u && p.origen !== 'gestion' && ctx.d.esAdmin) ctx.d.esAdmin().then((si) => { if (si && root.isConnected) barraAdmin(root.querySelector('[data-admin-pub]'), p, ctx); }).catch(() => {});

  const pista = root.querySelector('[data-pista]'), num = root.querySelector('[data-num]'), puntos = root.querySelectorAll('[data-puntos] span');
  if (pista && num) pista.addEventListener('scroll', () => {
    const i = Math.round(pista.scrollLeft / pista.clientWidth);
    puntos.forEach((x, k) => x.classList.toggle('on', k === i));
    num.textContent = `Foto ${i + 1} de ${fotos.length}`;
  }, { passive: true });
}

const MOTIVOS = [['prohibido', 'Producto prohibido o ilegal'], ['estafa', 'Posible estafa'], ['falso', 'Falso o engañoso'],
  ['ofensivo', 'Contenido ofensivo'], ['repetido', 'Publicación repetida o spam'], ['otro', 'Otro motivo']];
function abrirDenuncia(p, ctx) {
  if (!ctx.usuario) { toast('Ingresá con tu cuenta para denunciar una publicación.'); ctx.ir('ingresar'); return; }
  const { el, cerrar } = hoja(`<form class="form" data-f>
    <p class="txt-sec">Contanos qué pasa con «${esc(p.titulo)}». El equipo de Pekeron la revisa; el vendedor no ve quién denunció.</p>
    <fieldset><legend class="etq">Motivo</legend>${MOTIVOS.map(([id, t], i) => `<label class="opcion-fila"><input type="radio" name="motivo" value="${id}" ${i ? '' : 'required'}> ${esc(t)}</label>`).join('')}</fieldset>
    <label class="etq" for="den-det">Detalle (opcional)</label>
    <textarea id="den-det" name="detalle" maxlength="300" rows="3" placeholder="Ej: pide una seña por transferencia antes de mostrar el producto"></textarea>
    <div class="fila-btns"><button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn btn-pri" data-enviar>Enviar denuncia</button></div>
  </form>`, { titulo: 'Denunciar publicación' });
  el.querySelector('[data-f]').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), b = el.querySelector('[data-enviar]');
    if (!f.get('motivo')) { toast('Elegí un motivo.', 'error'); return; }
    cargandoBtn(b, true, 'Enviando…');
    try { await ctx.d.denunciar(p.id, f.get('motivo'), f.get('detalle') || ''); cerrar(); toast('Gracias. Recibimos tu denuncia y la vamos a revisar.'); }
    catch (er) {
      cargandoBtn(b, false);
      toast(/permis|insufficient/i.test(er.message) ? 'Ya habías denunciado esta publicación, o las denuncias todavía no están habilitadas.' : er.message, 'error');
    }
  };
}
function barraAdmin(caja, p, ctx) {
  if (!caja) return;
  const pintar = () => {
    caja.innerHTML = `<div class="nota admin-nota">${ico('escudo')}<span><b>Administración</b>${p.oculta ? ' · oculta por moderación' : ''}${p.destacada ? ' · destacada' : ''}</span></div>
      <div class="fila-btns"><button class="btn btn-sec btn-chico" data-adm="dest">${p.destacada ? 'Quitar destacado' : 'Destacar'}</button>
      <button class="btn ${p.oculta ? 'btn-sec' : 'btn-peligro'} btn-chico" data-adm="ocul">${p.oculta ? 'Volver a mostrar' : 'Ocultar publicación'}</button></div>`;
    caja.querySelectorAll('[data-adm]').forEach((b) => { b.onclick = async () => {
      const cambio = b.dataset.adm === 'dest' ? { destacada: !p.destacada } : { oculta: !p.oculta };
      cargandoBtn(b, true, 'Guardando…');
      try { await ctx.d.moderar(p.id, cambio); Object.assign(p, cambio); toast('Listo.'); pintar(); }
      catch (e) { cargandoBtn(b, false); toast(e.message, 'error'); }
    }; });
  };
  pintar();
}
