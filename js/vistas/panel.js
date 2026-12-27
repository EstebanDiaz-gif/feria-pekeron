// Panel del vendedor: resumen y "Mis productos" (editar, pausar, marcar vendido, borrar).
import { esc, fmtPrecio, hace } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { toast, confirmar, hoja, cargandoBtn } from '../lib/dom.js';
import { linkGestion } from '../config.js';
import { chipEstado, foto, vacio, avatar } from './componentes.js';
import { obtener } from '../lib/campana.js';

let filtro = 'disponible';

export async function vista(root, r, ctx) {
  const u = ctx.usuario;
  const [mias, t, rec] = await Promise.all([
    ctx.d.listar({ uid: u.uid, incluirOcultas: true }), ctx.d.tiendaDeUsuario(u.uid),
    ctx.d.consultasRecibidas().catch(() => ({})),
  ]);
  const n = { disponible: 0, pausada: 0, vendida: 0 };
  for (const p of mias) {
    n[p.disponibilidad] = (n[p.disponibilidad] || 0) + 1;
    const c = rec[p.id];
    p._consultas = c ? c.total : 0;
    p._nuevas = c ? c.fechas.filter((x) => x > (p.revisado || 0)).length : 0;
  }
  if (r.nombre === 'mis-productos') return lista(root, ctx, mias, n);
  const preguntar = mias.filter((p) => p.disponibilidad === 'disponible' && p._nuevas > 0).sort((a, b) => b._nuevas - a._nuevas);

  // Oportunidades: salen de lo mismo que usa la campanita (guardado unos minutos), sin consultas nuevas.
  let ops = [];
  try { const n = await obtener(ctx); ops = (n.ventas || []).filter((x) => String(x.id).startsWith('sol-') && !x.propia); } catch { /* sin conexión: no se muestra */ }
  if (!root.isConnected || location.hash !== '#panel') return;
  const activas = mias.filter((p) => p.disponibilidad === 'disponible').sort((a, b) => (b.actualizado || 0) - (a.actualizado || 0));
  const nombre = esc((t && t.nombre) || u.nombre || 'Mi negocio');

  const nuevasConsultas = mias.reduce((a, p) => a + (p.disponibilidad === 'disponible' ? p._nuevas : 0), 0);
  const urlTienda = t ? location.href.split('#')[0] + '#tienda-' + t.slug : '';
  const estadoTxt = (p) => p.disponibilidad === 'disponible' ? '' : p.disponibilidad === 'vendida' ? 'Vendida' : 'Pausada';

  root.innerHTML = `
  <div class="barra-vista"><a class="btn-ico" href="#cuenta" aria-label="Volver a Cuenta">${ico('atras')}</a><h1>Mi negocio</h1></div>
  <div class="negocio">
  <section class="negocio-hero" aria-label="Resumen de tu negocio">
    <div class="negocio-id">${avatar(t || { nombre: u.nombre }, 'avatar-l')}
      <div><h2>${nombre}</h2><p>${esc([u.localidad, t ? 'Tienda en Pekeron' : u.tipo === 'comercio' ? 'Comercio' : 'Vendedor particular'].filter(Boolean).join(' · '))}</p></div></div>
    <div class="negocio-stats">
      <a href="#mis-productos" data-f="disponible"><strong>${n.disponible}</strong><span>${n.disponible === 1 ? 'publicación activa' : 'publicaciones activas'}</span></a>
      <a href="#oportunidades"><strong>${ops.length}</strong><span>${ops.length === 1 ? 'oportunidad nueva' : 'oportunidades nuevas'}</span></a>
      <a href="#panel-consultas"><strong>${nuevasConsultas}</strong><span>${nuevasConsultas === 1 ? 'consulta nueva' : 'consultas nuevas'}</span></a>
    </div>
  </section>

  <nav class="atajos" aria-label="Accesos de Mi negocio">
    <a href="#oportunidades"><span class="atajo-ico">${ico('bandeja')}</span>Oportunidades</a>
    <a href="#mis-productos" data-f="disponible"><span class="atajo-ico">${ico('caja')}</span>Publicaciones</a>
    <a href="${t ? '#tienda-' + esc(t.slug) : '#mi-tienda'}"><span class="atajo-ico">${ico(t ? 'ojo' : 'tienda')}</span>${t ? 'Ver mi tienda' : 'Crear tienda'}</a>
    ${t ? `<button type="button" data-compartir-tienda><span class="atajo-ico">${ico('compartir')}</span>Compartir tienda</button>` : `<a href="#perfil"><span class="atajo-ico">${ico('usuario')}</span>Perfil</a>`}
  </nav>

  <div class="negocio-cols">
  <div>
    <section class="seccion"><div class="seccion-cab"><div><h2>Oportunidades</h2><p class="seccion-sub">Gente de tu zona que busca lo que vendés</p></div>${ops.length ? '<a href="#oportunidades">Ver todas</a>' : ''}</div>
      ${ops.length ? `<div class="sol-lista" style="padding:0">${ops.slice(0, 3).map((x) => `<div class="solic-item"><span class="solic-ico">${ico('megafono')}</span><span><strong>${esc(x.texto.split(' · ')[0])}</strong>${esc(x.texto.split(' · ').slice(1).join(' · '))} · ${esc(hace(x.at))}</span><a class="btn btn-pri btn-chico" href="#oportunidades">Responder</a></div>`).join('')}</div>`
        : `<div class="nota">${ico('campana')}<span>No hay oportunidades nuevas. Cuando alguien pida algo compatible con tus productos, te avisamos en Actividad.</span></div>`}
    </section>

    <section class="seccion" id="panel-consultas"><div class="seccion-cab"><div><h2>Te consultaron</h2><p class="seccion-sub">Contanos si ya lo vendiste para mantener tu catálogo al día</p></div></div>
    ${preguntar.length ? `<div class="vendiste">
    ${preguntar.map((p) => `<div class="vendiste-item">
      <a class="mi-foto" href="#producto-${esc(p.id)}" aria-hidden="true" tabindex="-1">${foto(p)}</a>
      <div class="vendiste-txt">
        <strong>${p._nuevas === 1 ? '1 persona te consultó' : `${p._nuevas} personas te consultaron`} por “${esc(p.titulo)}”</strong>
        <span>¿Ya lo vendiste?</span>
      </div>
      <div class="vendiste-btns">
        <button class="btn btn-pri btn-chico" data-resp="vendida" data-id="${esc(p.id)}">${ico('check')} Sí, lo vendí</button>
        <button class="btn btn-sec btn-chico" data-resp="no" data-id="${esc(p.id)}">Todavía no</button>
        <button class="btn btn-sec btn-chico" data-resp="pausada" data-id="${esc(p.id)}">Ya no lo tengo</button>
      </div></div>`).join('')}
    </div>` : '<p class="txt-sec">Sin consultas nuevas por WhatsApp.</p>'}</section>
  </div>

  <section class="seccion"><div class="seccion-cab"><div><h2>Mis publicaciones</h2><p class="seccion-sub">${n.disponible} activas · ${n.pausada} pausadas · ${n.vendida} vendidas</p></div>${mias.length ? '<a href="#mis-productos" data-f="disponible">Ver todas</a>' : ''}</div>
    ${mias.length ? `<ul class="mini-lista">${mias.slice().sort((a, b) => (a.disponibilidad === 'disponible' ? 0 : 1) - (b.disponibilidad === 'disponible' ? 0 : 1) || (b.actualizado || 0) - (a.actualizado || 0)).slice(0, 5).map((p) => `<li class="mini-item">
        <a class="mini-foto" href="#producto-${esc(p.id)}" tabindex="-1" aria-hidden="true">${foto(p)}</a>
        <span class="mini-txt"><a href="#producto-${esc(p.id)}">${esc(p.titulo)}</a><span class="precio-chico">${fmtPrecio(p.precio)}</span>
          <span>${estadoTxt(p) ? `<span class="chip-estado ${p.disponibilidad === 'vendida' ? 'gris' : 'aviso'}">${estadoTxt(p)}</span> ` : ''}${p.stock ? `Stock: ${esc(p.stock)}` : 'Stock sin cargar'}${p._consultas ? ` · ${p._consultas} ${p._consultas === 1 ? 'consulta' : 'consultas'}` : ''}</span></span>
        <a class="btn-ico-texto" href="#editar-${esc(p.id)}" aria-label="Editar ${esc(p.titulo)}">${ico('editar')}</a></li>`).join('')}</ul>`
    : `<div class="bloque"><h3>Cómo vender en Pekeron</h3><ol class="como-funciona">
        <li>Publicá tu producto gratis, con fotos, precio y zona.</li>
        <li>Los compradores te escriben directo por WhatsApp. Sin comisiones.</li>
        <li>Respondé solicitudes de gente que busca lo que vendés.</li></ol>
        <p class="txt-sec">No necesitás Pekeron Gestión para vender.</p></div>`}
  </section>
  </div>

  <section class="seccion vinc" id="vinc" aria-live="polite" hidden></section>
  </div>
  <div class="barra-accion"><a class="btn btn-pri btn-grande" href="#publicar">${ico('mas')} Publicar producto</a></div>`;

  pintarVinculo(root, ctx);
  root.querySelector('[data-compartir-tienda]')?.addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: t.nombre, text: `Mirá ${t.nombre} en Pekeron`, url: urlTienda }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(urlTienda); toast('Link de tu tienda copiado.'); } catch { toast('No se pudo copiar el link.', 'error'); }
  });
  root.querySelector('a[href="#panel-consultas"]')?.addEventListener('click', (e) => { e.preventDefault(); root.querySelector('#panel-consultas').scrollIntoView({ behavior: 'smooth' }); });

  root.querySelectorAll('[data-f]').forEach((a) => a.addEventListener('click', () => { filtro = a.dataset.f; }));
  // Salir quedó en Cuenta (sin accesos repetidos).
  const msj = { vendida: '¡Bien ahí! La marcamos como vendida.', no: 'Listo, sigue publicada. Te avisamos si te vuelven a consultar.', pausada: 'La pausamos: ya no la ve nadie.' };
  root.querySelectorAll('[data-resp]').forEach((b) => b.onclick = async () => {
    root.querySelectorAll(`[data-id="${CSS.escape(b.dataset.id)}"]`).forEach((x) => { x.disabled = true; });
    try {
      if (b.dataset.resp !== 'no') await ctx.d.cambiarDisponibilidad(b.dataset.id, b.dataset.resp);
      await ctx.d.marcarRevisado(b.dataset.id);
      toast(msj[b.dataset.resp]);
      vista(root, r, ctx);
    } catch (e) { toast(e.message, 'error'); vista(root, r, ctx); }
  });
}

function lista(root, ctx, mias, n) {
  const tabs = [['disponible', 'Activas'], ['pausada', 'Pausadas'], ['vendida', 'Vendidas']];
  const l = mias.filter((p) => p.disponibilidad === filtro).sort((a, b) => b.actualizado - a.actualizado);
  root.innerHTML = `
  <div class="barra-vista"><a class="btn-ico" href="#panel" aria-label="Volver a Mi negocio">${ico('atras')}</a><h1>Mis publicaciones</h1>
    <div class="barra-acc"><a class="btn btn-pri btn-chico" href="#publicar">${ico('mas')} Publicar</a></div></div>
  <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" aria-selected="${filtro === k}" class="tab ${filtro === k ? 'on' : ''}" data-tab="${k}">${t} <span>${n[k] || 0}</span></button>`).join('')}</div>
  ${l.length ? `<ul class="mis-lista">${l.map((p) => `<li class="mi-item">
      <a class="mi-foto" href="#producto-${esc(p.id)}" aria-label="Ver ${esc(p.titulo)}">${foto(p)}</a>
      <div class="mi-txt"><a href="#producto-${esc(p.id)}"><strong>${esc(p.titulo)}</strong></a>
        <span class="precio-chico">${fmtPrecio(p.precio)}</span>
        <span class="txt-sec">${chipEstado(p)} · actualizada ${hace(p.actualizado)}</span>
        ${p._consultas ? `<span class="txt-sec">${ico('chat')} ${p._consultas} ${p._consultas === 1 ? 'consulta' : 'consultas'} por WhatsApp</span>` : ''}</div>
      <div class="mi-acciones">
        <a class="btn btn-sec btn-chico" href="#editar-${esc(p.id)}">${ico('editar')} Editar</a>
        ${p.disponibilidad === 'disponible' ? `<button class="btn btn-sec btn-chico" data-acc="pausada" data-id="${esc(p.id)}">${ico('pausa')} Pausar</button>
          <button class="btn btn-sec btn-chico" data-acc="vendida" data-id="${esc(p.id)}">${ico('check')} Vendido</button>`
        : `<button class="btn btn-sec btn-chico" data-acc="disponible" data-id="${esc(p.id)}">${ico('play')} ${p.disponibilidad === 'vendida' ? 'Volver a publicar' : 'Reactivar'}</button>`}
        <button class="btn btn-ico-texto peligro" data-borrar="${esc(p.id)}" aria-label="Borrar ${esc(p.titulo)}">${ico('basura')}</button>
      </div></li>`).join('')}</ul>`
    : vacio(filtro === 'disponible' ? 'No tenés publicaciones activas' : filtro === 'pausada' ? 'No tenés publicaciones pausadas' : 'Todavía no marcaste ventas',
      filtro === 'disponible' ? 'Publicá tu primer producto: es gratis.' : 'Cuando pauses o vendas algo, aparece acá.',
      filtro === 'disponible' ? '<a class="btn btn-pri" href="#publicar">Crear publicación</a>' : '')}`;

  root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { filtro = b.dataset.tab; vista(root, { nombre: 'mis-productos' }, ctx); });
  const txt = { pausada: 'Publicación pausada: ya no la ve nadie.', vendida: '¡Felicitaciones por la venta!', disponible: 'Publicación activa otra vez.' };
  root.querySelectorAll('[data-acc]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await ctx.d.cambiarDisponibilidad(b.dataset.id, b.dataset.acc); toast(txt[b.dataset.acc]); vista(root, { nombre: 'mis-productos' }, ctx); }
    catch (e) { toast(e.message, 'error'); b.disabled = false; }
  });
  root.querySelectorAll('[data-borrar]').forEach((b) => b.onclick = async () => {
    const p = mias.find((x) => x.id === b.dataset.borrar);
    const ok = await confirmar({ titulo: 'Borrar publicación', texto: `Se borra "${p.titulo}" y no se puede recuperar. Si solo querés ocultarla, usá Pausar.`, si: 'Borrar', peligro: true });
    if (!ok) return;
    try { await ctx.d.borrarPublicacion(p.id); toast('Publicación borrada.'); vista(root, { nombre: 'mis-productos' }, ctx); }
    catch (e) { toast(e.message, 'error'); }
  });
}

// ---------- Conexión con Pekeron Gestión (fase 4.2) ----------
const MOTIVOS = {
  vencido: 'pasaron 7 días sin poder renovarla',
  gestion: 'un administrador la desconectó desde Pekeron Gestión',
  vendedor: 'la desconectaste vos',
  'catalogo-apagado': 'el catálogo de la tienda está apagado en Pekeron Gestión',
  'tienda-fuera': 'la tienda dejó de mostrarse en el marketplace',
};
const promoGestion = () => `<a class="gestion-card" href="${esc(linkGestion)}" rel="noopener">
    <strong>¿Querés controlar stock, ventas y caja?</strong><span>Pekeron Gestión es opcional: caja, stock y fiado desde el celular.</span></a>`;

async function pintarVinculo(root, ctx) {
  const box = root.querySelector('#vinc'); if (!box) return;
  const u = ctx.usuario, V = ctx.d.vinculo;
  let e;
  try { e = await V.estado(); }
  catch (er) {
    if (!box.isConnected) return;
    if (u.tipo === 'comercio') { box.outerHTML = promoGestion(); }
    return;
  }
  if (!box.isConnected) return;
  const act = (e.vinculos || []).filter((v) => v.estado === 'verificado');
  const cortado = (e.vinculos || []).filter((v) => v.estado !== 'verificado' && !act.some((a) => a.sid === v.sid)).slice(0, 1)[0];
  if (!act.length && u.tipo !== 'comercio' && !cortado) { box.outerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<div class="seccion-cab"><div><h2>Pekeron Gestión</h2><p class="seccion-sub">${act.length ? 'Tu tienda está conectada' : '¿Usás Pekeron Gestión para tu negocio?'}</p></div></div>
    ${act.map((v) => `<div class="vinc-ok">
        <span class="vinc-ico">${ico('check')}</span>
        <span class="vinc-txt"><strong>Conectada: ${esc(v.slug)}</strong><span>Se renueva sola mientras tu tienda siga autorizándola desde Gestión.</span></span>
        <button class="btn btn-sec btn-chico" data-desc="${esc(v.sid)}" data-slug="${esc(v.slug)}">Desconectar</button></div>`).join('')}
    ${cortado ? `<div class="nota nota-aviso">${ico('info')}<span><strong>Se cortó la conexión con ${esc(cortado.slug)}</strong>${esc('Motivo: ' + (MOTIVOS[cortado.motivo] || 'ya no estaba autorizada') + '. Para volver a conectarla, pedí un código nuevo.')}</span></div>` : ''}
    ${act.length ? '' : `<div class="vinc-intro">
        <p>Conectá tu tienda de Gestión con tu cuenta de Pekeron. Lo confirma un administrador de tu negocio desde Gestión, así nadie puede hacerse pasar por vos.</p>
        <button class="btn btn-pri" data-conectar>${ico('link')} Conectar mi tienda</button>
        <a class="txt-sec vinc-no" href="${esc(linkGestion)}" rel="noopener">No uso Pekeron Gestión: es opcional</a></div>`}`;
  box.querySelector('[data-conectar]')?.addEventListener('click', () => abrirConexion(root, ctx));
  box.querySelectorAll('[data-desc]').forEach((b) => b.onclick = async () => {
    const ok = await confirmar({ titulo: 'Desconectar tienda', texto: `Tu cuenta deja de estar conectada con ${b.dataset.slug}. Para volver a conectarla vas a necesitar un código nuevo y la confirmación de un administrador.`, si: 'Desconectar', peligro: true });
    if (!ok) return;
    try { await V.desvincular(b.dataset.desc); toast('Listo, desconectamos tu tienda.'); pintarVinculo(root, ctx); }
    catch (er) { toast(er.message, 'error'); }
  });
}

function abrirConexion(root, ctx) {
  const V = ctx.d.vinculo;
  let reloj = 0, sondeo = 0;
  const parar = () => { clearInterval(reloj); clearInterval(sondeo); };
  const { el, cerrar } = hoja('<div data-paso></div>', { titulo: 'Conectar con Pekeron Gestión', alCerrar: () => { parar(); pintarVinculo(root, ctx); } });
  const paso = el.querySelector('[data-paso]');
  const pasos = (n) => `<ol class="vinc-pasos" aria-label="Pasos"><li class="${n === 1 ? 'on' : 'hecho'}"><span>1</span>Tu tienda</li><li class="${n === 2 ? 'on' : ''}"><span>2</span>Confirmar en Gestión</li></ol>`;

  function uno(error = '') {
    paso.innerHTML = `${pasos(1)}
      <div class="campo"><label for="vinc-slug">Dirección de tu catálogo de Pekeron</label>
        <div class="vinc-dir"><span aria-hidden="true">pekeronapp.com/</span><input id="vinc-slug" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="tu-tienda" maxlength="80" aria-describedby="vinc-ayuda"${error ? ' aria-invalid="true"' : ''}></div>
        <p class="txt-sec" id="vinc-ayuda">Es la dirección que compartís con tus clientes. Si no la recordás, está en Gestión → Ajustes → Catálogo.</p>
        ${error ? `<p class="error-campo" role="alert">${esc(error)}</p>` : ''}</div>
      <button class="btn btn-pri btn-grande" data-pedir>Pedir código</button>`;
    const inp = paso.querySelector('#vinc-slug'), b = paso.querySelector('[data-pedir]');
    setTimeout(() => inp.focus(), 40);
    const ir = async () => {
      if (!inp.value.trim()) return uno('Escribí la dirección de tu tienda.');
      cargandoBtn(b, true, 'Pidiendo código…');
      try {
        const r = await V.pedir(inp.value);
        if (r.yaVinculado) { cerrar(); toast('Tu tienda ya estaba conectada.'); return; }
        dos(r);
      } catch (er) { uno(er.message); }
    };
    b.onclick = ir; inp.onkeydown = (ev) => { if (ev.key === 'Enter') ir(); };
  }

  function dos(r) {
    paso.innerHTML = `${pasos(2)}
      <div class="vinc-codigo"><small>Tu código para ${esc(r.tienda || r.slug || '')}</small><strong data-cod>${esc(r.codigo)}</strong><span data-reloj></span></div>
      <ol class="como-funciona">
        <li><span>Abrí <strong>Pekeron Gestión</strong> con la cuenta de un administrador de tu negocio.</span></li>
        <li><span>Entrá a <strong>Ajustes → Feria Pekerón</strong> y tocá <strong>Conectar cuenta</strong>.</span></li>
        <li><span>Escribí este código, revisá que aparezca tu nombre y confirmá.</span></li>
      </ol>
      <div class="nota">${ico('escudo')}<span>El código sirve una sola vez. No lo compartas con nadie de afuera de tu negocio.</span></div>
      <div class="fila-btns"><button class="btn btn-sec" data-copiar>Copiar código</button><button class="btn btn-pri" data-revisar>Ya lo confirmé</button></div>
      ${V.simulado ? '<button class="btn btn-sec" data-simular>Simular la confirmación (modo prueba)</button>' : ''}`;
    const rl = paso.querySelector('[data-reloj]');
    const tic = () => {
      const s = Math.max(0, Math.round((r.vence - Date.now()) / 1000));
      rl.textContent = s ? `Vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'El código venció.';
      if (!s) { parar(); paso.querySelector('[data-revisar]').outerHTML = '<button class="btn btn-pri" data-otro>Pedir otro código</button>'; paso.querySelector('[data-otro]').onclick = () => uno(); }
    };
    tic(); reloj = setInterval(tic, 1000);
    const listo = async (manual) => {
      try {
        const e = await V.estado();
        if ((e.vinculos || []).some((v) => v.estado === 'verificado' && v.slug === r.slug)) { parar(); cerrar(); toast('¡Listo! Tu tienda quedó conectada.'); return; }
        if (manual) toast('Todavía no lo confirmaron en Gestión.');
      } catch (er) { if (manual) toast(er.message, 'error'); }
    };
    sondeo = setInterval(() => listo(false), 8000);
    paso.querySelector('[data-revisar]').onclick = () => listo(true);
    paso.querySelector('[data-copiar]').onclick = async () => { try { await navigator.clipboard.writeText(r.codigo); toast('Código copiado.'); } catch { toast('No se pudo copiar: anotalo.', 'error'); } };
    paso.querySelector('[data-simular]')?.addEventListener('click', async () => { await V.simularConfirmacion(); listo(true); });
  }
  uno();
}
