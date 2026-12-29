// Panel de administración de Pekeron (fase 4.5). Solo para cuentas con admins/{uid} (se crea a mano en la consola de
// Firebase). La seguridad está en las reglas: esta pantalla solo muestra lo que las reglas dejan leer y cambiar.
// Sin conexiones en tiempo real: los números son conteos del servidor y las listas tienen tope (50/100).
import { esc, fmtPrecio, hace } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { toast, confirmar, cargandoBtn } from '../lib/dom.js';
import { anuncios as anunciosBase } from '../config.js';
import { vacio } from './componentes.js';
import { invalidar } from '../lib/campana.js';
import { compartir } from '../lib/compartir.js';
import { urlPublica, DOMINIO_PRINCIPAL } from '../lib/entorno.js';

const MOTIVO = { prohibido: 'Prohibido o ilegal', estafa: 'Posible estafa', falso: 'Falso o engañoso', ofensivo: 'Ofensivo', repetido: 'Repetida o spam', otro: 'Otro' };
let pestana = 'resumen';
// Links permitidos en los anuncios: secciones de la app (#solicitar) o páginas de Pekeron (pekeronapp.com y subdominios).
export const LINK_OK = /^(#[a-z0-9-]{1,60}|https:\/\/([a-z0-9-]+\.)?pekeronapp\.com(\/[^\s"'<>]{0,100})?)$/;

export async function vista(root, r, ctx) {
  if (!ctx.usuario) { ctx.ir('ingresar'); return; }
  const si = ctx.d.esAdmin ? await ctx.d.esAdmin() : false;
  if (!si) {
    root.innerHTML = vacio('Esta sección es solo para el equipo de Pekeron', 'Si sos administrador, pedí que agreguen tu cuenta desde la consola de Firebase (colección admins).', '<a class="btn btn-pri" href="#inicio">Volver al inicio</a>');
    return;
  }
  const tabs = [['resumen', 'Resumen'], ['denuncias', 'Denuncias'], ['destacadas', 'Destacadas'], ['suspendidos', 'Suspendidos'], ['fundadores', 'Fundadores'], ['anuncios', 'Anuncios'], ['campana', 'Campaña']];
  root.innerHTML = `<div class="barra-vista"><h1>${ico('escudo')} Administración</h1></div>
    <div class="admin">
      <div class="chips admin-tabs" role="tablist">${tabs.map(([id, t]) => `<button class="chip ${id === pestana ? 'on' : ''}" role="tab" aria-selected="${id === pestana}" data-tab="${id}">${t}</button>`).join('')}</div>
      <div data-cuerpo><p class="txt-sec cargando">Cargando…</p></div>
    </div>`;
  root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { pestana = b.dataset.tab; vista(root, r, ctx); }; });
  const cuerpo = root.querySelector('[data-cuerpo]');
  try { await (SECCION[pestana] || SECCION.resumen)(cuerpo, ctx); }
  catch (e) { cuerpo.innerHTML = `<div class="nota nota-aviso">${ico('info')}<span>No se pudo cargar: ${esc(e.message)}. Si las reglas de administración todavía no están publicadas en Firebase, esta sección no funciona.</span></div>`; }
}

const n = (x) => (x == null ? '—' : Number(x).toLocaleString('es-AR'));
const tarjeta = (t, v, sub = '') => `<div class="admin-num"><b>${n(v)}</b><span>${esc(t)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

const SECCION = {
  async resumen(el, ctx) {
    const r = await ctx.d.resumenAdmin();
    el.innerHTML = `<div class="admin-grid">
      ${tarjeta('Usuarios registrados', r.usuarios, `+${n(r.u7)} en 7 días · +${n(r.u30)} en 30`)}
      ${tarjeta('Comercios', r.comercios)}
      ${tarjeta('Tiendas creadas', r.tiendas)}
      ${tarjeta('Publicaciones', r.pubs, `${n(r.disponibles)} disponibles`)}
      ${tarjeta('Publicadas', r.p7, `en 7 días · ${n(r.p30)} en 30`)}
      ${tarjeta('Solicitudes abiertas', r.solicitudes)}
      ${tarjeta('Ofertas enviadas', r.ofertas)}
      ${tarjeta('Denuncias pendientes', r.denuncias)}
    </div>
    <p class="txt-sec admin-ayuda">Los números son conteos del servidor (no bajan los datos). Los productos de Pekeron Gestión no están incluidos: se ven en el marketplace desde su propio catálogo.</p>`;
  },

  async denuncias(el, ctx) {
    const l = await ctx.d.denunciasAdmin();
    if (!l.length) { el.innerHTML = vacio('No hay denuncias pendientes', 'Cuando alguien denuncie una publicación, aparece acá.'); return; }
    const pubs = await ctx.d.publicacionesPorId([...new Set(l.map((x) => x.pub))]).catch(() => new Map());
    el.innerHTML = `<ul class="admin-lista">${l.map((x) => {
      const p = pubs.get(x.pub);
      return `<li data-id="${esc(x.id)}">
        <div><b>${p ? esc(p.titulo) : 'Publicación ' + esc(x.pub)}</b> ${p ? `<span class="txt-sec">· ${fmtPrecio(p.precio)} · ${esc(p.vendedorNombre || '')}</span>` : '<span class="txt-sec">(ya no existe)</span>'}</div>
        <div class="txt-sec">${esc(MOTIVO[x.motivo] || x.motivo)}${x.at ? ' · ' + esc(hace(x.at)) : ''}${x.detalle ? ' — «' + esc(x.detalle) + '»' : ''}</div>
        <div class="fila-btns">
          ${p ? `<a class="btn btn-sec btn-chico" href="#producto-${esc(x.pub)}">Ver</a>
          <button class="btn btn-peligro btn-chico" data-acc="ocultar" data-pub="${esc(x.pub)}">${p.oculta ? 'Ya oculta' : 'Ocultar'}</button>
          <button class="btn btn-sec btn-chico" data-acc="suspender" data-uid="${esc(p.uid)}">Suspender vendedor</button>` : ''}
          <button class="btn btn-sec btn-chico" data-acc="descartar">Descartar</button>
        </div></li>`;
    }).join('')}</ul>`;
    el.querySelectorAll('[data-acc]').forEach((b) => { b.onclick = async () => {
      const li = b.closest('li'), acc = b.dataset.acc;
      try {
        if (acc === 'ocultar') {
          if (!(await confirmar({ titulo: 'Ocultar publicación', texto: 'Deja de verse en Pekeron. El vendedor la sigue viendo pausada y no puede volver a mostrarla.', si: 'Ocultar', peligro: true }))) return;
          cargandoBtn(b, true); await ctx.d.moderar(b.dataset.pub, { oculta: true }); b.textContent = 'Oculta'; toast('Publicación oculta.');
        } else if (acc === 'suspender') {
          const motivo = prompt('Motivo de la suspensión (lo ve solo el equipo):', 'Incumple las normas de publicación');
          if (motivo === null) return;
          cargandoBtn(b, true); await ctx.d.suspender(b.dataset.uid, motivo); b.textContent = 'Suspendido'; toast('Cuenta suspendida: ya no puede publicar ni contactar.');
        } else {
          cargandoBtn(b, true); await ctx.d.descartarDenuncia(li.dataset.id); li.remove(); toast('Denuncia descartada.');
          if (!el.querySelector('.admin-lista li')) el.innerHTML = vacio('No hay denuncias pendientes', 'Cuando alguien denuncie una publicación, aparece acá.');
        }
      } catch (e) { cargandoBtn(b, false); toast(e.message, 'error'); }
    }; });
  },

  async destacadas(el, ctx) {
    const l = await ctx.d.destacadasAdmin();
    el.innerHTML = `<p class="txt-sec admin-ayuda">Las destacadas aparecen primero en el inicio. Para destacar, abrí la publicación y tocá <b>Destacar</b> (lo ven solo los administradores). Por ahora es manual y sin cobro.</p>
      ${l.length ? `<ul class="admin-lista">${l.map((p) => `<li data-pub="${esc(p.id)}"><div><b>${esc(p.titulo)}</b> <span class="txt-sec">· ${fmtPrecio(p.precio)} · ${esc(p.vendedorNombre || '')}</span></div>
        <div class="fila-btns"><a class="btn btn-sec btn-chico" href="#producto-${esc(p.id)}">Ver</a><button class="btn btn-sec btn-chico" data-quitar>Quitar destacado</button></div></li>`).join('')}</ul>`
      : vacio('No hay publicaciones destacadas', '')}`;
    el.querySelectorAll('[data-quitar]').forEach((b) => { b.onclick = async () => {
      const li = b.closest('li'); cargandoBtn(b, true);
      try { await ctx.d.moderar(li.dataset.pub, { destacada: false }); li.remove(); toast('Listo.'); } catch (e) { cargandoBtn(b, false); toast(e.message, 'error'); }
    }; });
  },

  async suspendidos(el, ctx) {
    const l = await ctx.d.suspendidosAdmin();
    el.innerHTML = l.length ? `<ul class="admin-lista">${l.map((x) => `<li data-uid="${esc(x.uid)}"><div><b>Cuenta ${esc(x.uid.slice(0, 8))}…</b> <span class="txt-sec">${x.at ? '· ' + esc(hace(x.at)) : ''}</span></div>
      <div class="txt-sec">${esc(x.motivo || 'Sin motivo')}</div><div class="fila-btns"><button class="btn btn-sec btn-chico" data-reactivar>Reactivar</button></div></li>`).join('')}</ul>`
      : vacio('No hay cuentas suspendidas', 'Se suspende desde una denuncia. Una cuenta suspendida no puede publicar, editar, consultar ni ofertar.');
    el.querySelectorAll('[data-reactivar]').forEach((b) => { b.onclick = async () => {
      const li = b.closest('li'); cargandoBtn(b, true);
      try { await ctx.d.reactivar(li.dataset.uid); li.remove(); toast('Cuenta reactivada.'); } catch (e) { cargandoBtn(b, false); toast(e.message, 'error'); }
    }; });
  },

  async fundadores(el, ctx) {
    const l = await ctx.d.fundadoresAdmin();
    el.innerHTML = `<p class="txt-sec admin-ayuda"><b>${l.length} de 100</b> lugares de Vendedor Fundador ocupados. El número lo asigna el servidor en orden y no se puede cambiar ni repetir.</p>
      ${l.length ? `<ol class="admin-lista">${l.map((x) => `<li><b>#${esc(x.n)}</b> <span class="txt-sec">cuenta ${esc(String(x.uid).slice(0, 8))}…${x.at ? ' · ' + esc(hace(x.at)) : ''}</span>${x.pub ? ` · <a href="#producto-${esc(x.pub)}">ver publicación</a>` : ''}</li>`).join('')}</ol>` : ''}`;
  },

  // Links y QR de la campaña de lanzamiento (siempre con el dominio principal: js/lib/entorno.js).
  async campana(el) {
    const L = [['Registro de compradores', 'registro-particular', 'Crear cuenta para comprar y pedir'], ['Registro de vendedores y comercios', 'registro-comercio', 'Crear cuenta para vender gratis'],
      ['Pedí lo que necesitás', 'solicitar', 'El comprador publica lo que busca y le ofertan'], ['Publicar un producto', 'publicar', 'Directo al formulario de venta'],
      ['Instalar la app', '?v', 'Pantalla de descarga e instalación'], ['Inicio', 'inicio', 'Publicá gratis. Vendé sin comisiones. Comprá cerca.']];
    const url = (h) => (h.startsWith('?') ? `https://${DOMINIO_PRINCIPAL}/${h}` : urlPublica(h));
    el.innerHTML = `<p class="txt-sec admin-ayuda">Links directos para la campaña <b>«Publicá gratis. Vendé sin comisiones. Comprá cerca.»</b> Tocá uno para ver su QR, descargarlo o compartirlo.</p>
      <ul class="admin-lista">${L.map(([t, h, s2]) => `<li><div><b>${esc(t)}</b> <span class="txt-sec">· ${esc(s2)}</span></div><div class="txt-sec">${esc(url(h))}</div>
        <div class="fila-btns"><button class="btn btn-sec btn-chico" data-qr="${esc(h)}" data-t="${esc(t)}">QR y compartir</button></div></li>`).join('')}</ul>`;
    el.querySelectorAll('[data-qr]').forEach((b) => { b.onclick = () => compartir({ titulo: b.dataset.t, texto: 'Pekeron: publicá gratis, vendé sin comisiones, comprá cerca.', url: url(b.dataset.qr), archivo: 'qr-' + b.dataset.qr.replace(/[^a-z-]/g, '') }); });
  },

  async anuncios(el, ctx) {
    const guardados = await ctx.d.anunciosAdmin().catch(() => null);
    const lista = guardados || anunciosBase || [];
    el.innerHTML = `<p class="txt-sec admin-ayuda">Novedades que ve la gente en Actividad (hasta 5). Si no guardás nada, se usan las que vienen con la app.</p>
      <form class="form" data-f>${[0, 1, 2, 3, 4].map((i) => { const a = lista[i] || {}; return `<fieldset class="admin-anuncio"><legend class="etq">Anuncio ${i + 1}</legend>
        <input name="t${i}" maxlength="80" placeholder="Título" value="${esc(a.titulo || '')}">
        <textarea name="x${i}" maxlength="240" rows="2" placeholder="Texto">${esc(a.texto || '')}</textarea>
        <input name="l${i}" maxlength="120" placeholder="Link (ej: #solicitar o https://pekeronapp.com)" value="${esc(a.link || '')}"></fieldset>`; }).join('')}
        <button class="btn btn-pri" data-g>Guardar anuncios</button></form>`;
    el.querySelector('[data-f]').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), b = el.querySelector('[data-g]'), out = [];
      for (let i = 0; i < 5; i++) {
        const titulo = String(f.get('t' + i) || '').trim(), texto = String(f.get('x' + i) || '').trim(), link = String(f.get('l' + i) || '').trim();
        if (!titulo && !texto) continue;
        if (link && !LINK_OK.test(link)) { toast('El link tiene que ser de Pekeron: interno (ej: #solicitar) o de pekeronapp.com.', 'error'); return; }
        out.push({ titulo, texto, link });
      }
      cargandoBtn(b, true);
      try { await ctx.d.guardarAnuncios(out); invalidar(); toast('Anuncios guardados.'); } catch (er) { toast(er.message, 'error'); } finally { cargandoBtn(b, false); }
    };
  },
};
