// "Lo que necesito" (comprador) y "Oportunidades" (vendedor).
// Misma lógica de la etapa 1: una solicitud activa por cuenta, vence en 24 h ("Lo necesito hoy") o 7 días,
// ofertas solo con productos propios disponibles y compatibles, y coincidencias automáticas separadas de las ofertas.
import { registrarOfertaEnviada, ofertasEnviadas } from '../datos/notificaciones.js';
import { esc, fmtPrecio, hace, waLink } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { toast, cargandoBtn } from '../lib/dom.js';
import { CATEGORIAS } from '../datos/catalogo.js';
import { compatible, canalesDeProductos, vigente } from '../datos/solicitudes.js';
import { camposUbicacion, enlazarUbicacion } from './zona.js';
import { grilla, foto, atras } from './componentes.js';

const e = esc;
const cat = (id) => CATEGORIAS.find((c) => c.id === id);
const catNombre = (id) => cat(id)?.nombre || id;
function estado(s) {
  if (!vigente(s)) return `<span class="chip-estado gris">${ico('reloj')} Cerrada o vencida</span>`;
  return s.paraHoy ? `<span class="chip-estado aviso">${ico('reloj')} Para hoy · activa por 24 h</span>` : `<span class="chip-estado azul">${ico('reloj')} Activa por 7 días</span>`;
}
function resumen(s, nivel = 'h2') {
  return `${estado(s)}<${nivel}>${e(s.titulo)}</${nivel}>
    <div class="sol-datos">
      <span>${ico(cat(s.categoria)?.icono || 'etiqueta')}${e(catNombre(s.categoria))}</span>
      ${s.talle ? `<span>${ico('regla')}Talle ${e(s.talle)}</span>` : ''}
      <span>${ico('etiqueta')}${s.presupuesto ? 'Hasta ' + fmtPrecio(s.presupuesto) : 'Sin presupuesto máximo'}</span>
      <span>${ico('ubicacion')}${e(s.localidad)}, ${e(s.provincia)}</span>
    </div>
    ${s.detalle ? `<p class="sol-detalle">${e(s.detalle)}</p>` : ''}`;
}
function barra(titulo, defecto) {
  return `<div class="barra-vista"><button class="btn-ico" data-atras aria-label="Volver">${ico('atras')}</button><h1>${e(titulo)}</h1></div>`;
}

const MOTIVO = {
  producto: 'El comercio ya no lo tiene publicado (se vendió, se ocultó o se quitó).',
  talle: 'Ya no hay publicado el talle que te ofrecieron.',
  vinculo: 'La tienda dejó de estar conectada a la cuenta que te ofertó.',
  tienda: 'La tienda apagó su catálogo.',
  verificacion: 'No pudimos confirmar si sigue disponible. Probá actualizar en un rato.',
};
// Una oferta recibida. Las de Gestión guardan nombre, precio y tienda (historial) aunque el producto ya no esté.
function tarjetaOferta(o) {
  const p = o.pub;
  if (o.estado === 'sin-verificar') {
    return `<article class="oferta oferta-sinver" data-oferta-id="${e(o.id || o.vendedor)}">
      <span class="oferta-foto"><span class="sin-foto">${ico('caja')}</span></span>
      <div class="oferta-txt"><span class="chip-estado aviso">${ico('reloj')} Sin confirmar</span><strong>${e(o.tienda || 'Comercio')}</strong>
        <span class="precio">${fmtPrecio(o.precio)}</span>${o.titulo ? `<span>${e(o.titulo)}</span>` : ''}
        <span class="txt-sec">${e(MOTIVO.verificacion)}</span><span class="txt-sec">${e(hace(o.creado))}</span></div>
    </article>`;
  }
  if (!o.ok) {
    const titulo = o.g ? o.titulo : '';
    const quien = o.g ? o.tienda : 'Producto no disponible';
    return `<article class="oferta oferta-off" data-oferta-id="${e(o.id || o.vendedor)}">
      <span class="oferta-foto"><span class="sin-foto">${ico('caja')}</span></span>
      <div class="oferta-txt"><span class="chip-estado gris">Ya no disponible</span><strong>${e(quien)}</strong>
        <span class="precio">${fmtPrecio(o.precio)}</span>${titulo ? `<span>${e(titulo)}</span>` : ''}
        <span class="txt-sec">${e(o.g ? MOTIVO[o.motivo] || MOTIVO.producto : 'El vendedor retiró el producto o ya no está disponible.')}</span>
        <span class="txt-sec">${e(hace(o.creado))}</span></div>
    </article>`;
  }
  const nombre = o.g ? o.titulo : p.titulo, tienda = o.g ? o.tienda : (p.tiendaNombre || p.vendedorNombre || 'Vendedor');
  const loc = o.g ? o.localidad : p.localidad, tel = o.g ? o.wa : p.whatsapp;
  const wa = waLink(tel, 'Hola, recibí tu oferta por ' + nombre + ' a ' + fmtPrecio(o.precio) + ' en Pekeron. ¿Sigue disponible?');
  const idPub = p ? p.id : (o.g ? o.producto : '');
  return `<article class="oferta" data-oferta-id="${e(o.id || o.vendedor)}">
    <span class="oferta-foto">${p ? foto(p) : `<span class="sin-foto">${ico('caja')}</span>`}</span>
    <div class="oferta-txt">${o.g ? `<span class="chip-estado ok">${ico('okCirculo')} Comercio verificado</span>` : ''}<strong>${e(tienda)}</strong>
      <span class="precio">${fmtPrecio(o.precio)}</span>
      <span>${e(nombre)}${o.g && o.talle ? ' · Talle ' + e(o.talle) : ''}</span>
      ${loc ? `<span class="txt-sec">${ico('ubicacion')} ${e(loc)}</span>` : ''}
      ${o.g && o.recargo ? `<span class="txt-sec">Incluye el recargo nocturno del ${e(o.recargo)}% que la tienda aplica en su catálogo.</span>` : ''}
      <span class="txt-sec">${e(hace(o.creado))}</span>
      ${o.mensaje ? `<p class="oferta-msj">${e(o.mensaje)}</p>` : ''}</div>
    <div class="sol-acciones">${p ? `<a class="btn btn-sec btn-chico" href="#producto-${e(idPub)}">Ver producto</a>` : ''}${wa ? `<a class="btn btn-wa btn-chico" data-contacto="${e(idPub)}" href="${e(wa)}" target="_blank" rel="noopener">${ico('chat')} Consultar</a>` : ''}</div>
  </article>`;
}

export async function vista(root, r, ctx) {
  if (r.nombre === 'oportunidades') return vendedor(root, ctx);
  return comprador(root, ctx);
}

// Completa una tanda de ofertas: las independientes con sus publicaciones (consultas de a 30, no una por oferta) y
// las de Gestión con su estado del servidor (disponible, no disponible o sin verificar).
async function completarOfertas(ctx, ofertas) {
  const ids = ofertas.filter((o) => o.origen !== 'gestion').map((o) => o.producto);
  const idsG = ofertas.filter((o) => o.origen === 'gestion').map((o) => o.id);
  const [pubs, estG] = await Promise.all([
    ids.length ? (ctx.d.publicacionesPorId ? ctx.d.publicacionesPorId(ids) : Promise.resolve(new Map())).catch(() => new Map()) : new Map(),
    idsG.length ? ctx.d.ofertasGestion.estado(idsG).then((r) => Object.fromEntries((r.ofertas || []).map((x) => [x.id, x]))).catch(() => ({})) : {},
  ]);
  const catalogo = Object.values(estG).some((x) => x.estado === 'disponible')
    ? await ctx.d.publicacionesPorId(Object.values(estG).filter((x) => x.producto).map((x) => x.producto)).catch(() => new Map()) : new Map();
  return ofertas.map((o) => {
    if (o.origen === 'gestion') {
      const st = estG[o.id];
      const estado = st ? st.estado || (st.disponible ? 'disponible' : 'no-disponible') : 'sin-verificar';
      return { ...o, g: true, estado, ok: estado === 'disponible', pub: estado === 'disponible' ? catalogo.get(st.producto || o.producto) || null : null, motivo: st ? st.motivo : 'verificacion' };
    }
    const pub = pubs.get(o.producto) || null;
    const ok = !!(pub && pub.disponibilidad === 'disponible' && pub.uid === o.vendedor);
    return { ...o, g: false, pub, ok, estado: ok ? 'disponible' : 'no-disponible' };
  });
}

async function comprador(root, ctx) {
  const s = await ctx.d.miSolicitud();
  const activa = vigente(s);
  const ofertas = s ? await ctx.d.misOfertasRecibidas(s.version) : [];
  let hayMas = !!ofertas.mas, ultimo = ofertas.ultimo || '';
  // Consulta acotada: solo cuando el comprador tiene una solicitud activa (una página, no 300 publicaciones).
  let compatibles = [], errorCatalogo = false;
  const [productos0] = await Promise.all([
    completarOfertas(ctx, ofertas),
    activa ? ctx.d.listar({ localidad: s.localidad, categoria: s.categoria, paginar: true })
      .then((c) => { compatibles = c.filter((p) => p.uid !== ctx.usuario.uid && compatible(p, s)).slice(0, 12); }).catch(() => { errorCatalogo = true; }) : null,
  ]);
  const productos = productos0;
  const vigentes = productos.filter((o) => o.estado === 'disponible'), caidas = productos.filter((o) => o.estado === 'no-disponible');
  const sinVer = productos.filter((o) => o.estado === 'sin-verificar');
  if (location.hash !== '#solicitar') return;
  const zona = { provincia: ctx.zona.provincia || ctx.usuario.provincia || 'Tucumán', localidad: ctx.zona.localidad || ctx.usuario.localidad || '' };

  root.innerHTML = `${barra('Lo que necesito')}<div class="sol">
  ${s ? `<div class="pagina" style="padding-bottom:0"><section class="sol-card" aria-label="Tu solicitud">${resumen(s)}
    <p class="txt-sec">Publicada ${e(hace(s.creado))}</p>
    <div class="sol-acciones">${activa ? '<button class="btn btn-sec btn-chico" data-cerrar-sol>Cerrar solicitud</button>' : ''}<button class="btn btn-sec btn-chico" data-refrescar>${ico('actualizar')} Actualizar</button></div>
    <p class="error" data-error-cerrar role="alert"></p></section></div>` : ''}

  ${s ? `<section class="seccion" data-ofertas-recibidas><div class="seccion-cab"><h2>Ofertas recibidas${vigentes.length ? ` (${vigentes.length})` : ''}</h2></div>
    <p class="txt-sec" style="margin-bottom:12px">Respuestas que te mandaron los comercios. Escribiles para coordinar: Pekeron no participa del pago ni cobra comisiones.</p>
    ${vigentes.length ? `<div class="sol-lista" style="padding:0">${vigentes.map(tarjetaOferta).join('')}</div>` : activa ? `<div class="nota">${ico('campana')}<span>Todavía no recibiste ofertas. Te avisamos en Actividad cuando un comercio te ofrezca algo.</span></div>` : '<p class="txt-sec">Esta solicitud no recibió ofertas disponibles.</p>'}
    ${sinVer.length ? `<h3 class="op-sub">Sin confirmar por ahora (${sinVer.length})</h3><p class="txt-sec">No pudimos comprobar si siguen disponibles. No es que se hayan vendido: probá actualizar en un rato.</p><div class="sol-lista" style="padding:0" data-ofertas-sinver>${sinVer.map(tarjetaOferta).join('')}</div>` : ''}
    ${caidas.length ? `<h3 class="op-sub">Ya no disponibles (${caidas.length})</h3><div class="sol-lista" style="padding:0" data-ofertas-caidas>${caidas.map(tarjetaOferta).join('')}</div>` : ''}
    ${hayMas ? '<div class="centro" style="padding:12px"><button class="btn btn-sec" data-mas-ofertas>Ver más ofertas</button></div>' : ''}
  </section>` : ''}

  ${activa ? `<section class="seccion"><div class="seccion-cab"><h2>Coincidencias en el catálogo</h2></div>
    <p class="txt-sec" style="margin-bottom:12px">Productos publicados que se parecen a lo que pediste. <b>No son ofertas</b>: nadie te los ofreció todavía, consultá disponibilidad con el vendedor.</p>
    ${errorCatalogo ? '<p class="error">No se pudo consultar el catálogo. Probá actualizar.</p>' : compatibles.length ? grilla(compatibles) : '<p class="txt-sec">Por ahora no encontramos coincidencias.</p>'}</section>` : `
  <div class="sol-intro"><p class="marca-lema">Lo que buscás, más cerca</p><h2>${s ? 'Pedir otra cosa' : '¿Qué estás buscando?'}</h2>
    <p class="txt-sec">Contalo y los comercios de tu zona con productos compatibles te responden con una oferta.</p></div>
  <form class="form" data-solicitud novalidate>
    <div class="campo"><label for="so-titulo">Qué necesitás</label>
      <div class="con-prefijo">${ico('buscar')}<input id="so-titulo" name="titulo" required minlength="3" maxlength="100" placeholder="Ej.: zapatillas blancas" autocomplete="off"></div></div>
    <div class="campo"><label for="so-cat">Categoría</label><select id="so-cat" name="categoria" required><option value="">Elegí una categoría</option>${CATEGORIAS.map((c) => `<option value="${e(c.id)}">${e(c.nombre)}</option>`).join('')}</select></div>
    <div class="campo" data-talle hidden><label for="so-talle">Talle <span class="opc">(opcional)</span></label><input id="so-talle" name="talle" maxlength="20" placeholder="Ej.: 39 o M" disabled></div>
    <div class="campo"><label for="so-pres">Presupuesto máximo <span class="opc">(opcional)</span></label>
      <div class="con-prefijo"><span>$</span><input id="so-pres" name="presupuesto" type="number" min="0" max="1000000000" step="1" inputmode="numeric" placeholder="50.000"></div></div>
    ${camposUbicacion(zona, { barrio: false })}
    <label class="interruptor"><span><strong>Lo necesito hoy</strong><small>Vence en 24 h. Si lo apagás, queda activa 7 días.</small></span><input name="paraHoy" type="checkbox" role="switch"></label>
    <div class="campo"><label for="so-det">Detalles <span class="opc">(opcional)</span></label><textarea id="so-det" name="detalle" maxlength="400" rows="3" placeholder="Color, modelo, estado…"></textarea>
      <small class="ayuda">No pongas tu teléfono, tu dirección ni otros datos personales.</small></div>
    <div class="nota nota-aviso">${ico('campana')}<span><strong>Recibí ofertas de comercios de tu zona</strong>Tu teléfono no aparece en la solicitud: vos elegís a quién escribirle. Podés tener una solicitud activa a la vez.</span></div>
    <p class="error" data-error role="alert"></p>
    <div class="barra-accion" style="margin:0 calc(-1 * var(--margen))"><button class="btn btn-pri btn-grande" type="submit">Publicar solicitud</button></div>
  </form>`}
  <p class="centro txt-sec" style="padding:20px 16px 28px">¿Vendés? <a href="#oportunidades">Mirá lo que buscan cerca tuyo</a></p>
  </div>`;

  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'inicio');
  root.querySelectorAll('[data-contacto]').forEach((a) => a.onclick = () => {
    const p = productos.find((o) => o.pub && o.pub.id === a.dataset.contacto)?.pub;
    if (p) ctx.d.registrarConsulta(p).catch(() => {});
  });
  root.querySelector('[data-refrescar]')?.addEventListener('click', () => ctx.refrescar());
  const bMasOf = root.querySelector('[data-mas-ofertas]');
  if (bMasOf) bMasOf.onclick = async () => {
    bMasOf.disabled = true;
    try {
      const sig = await ctx.d.misOfertasRecibidas(s.version, ultimo);
      hayMas = !!sig.mas; ultimo = sig.ultimo || ultimo;
      const extra = await completarOfertas(ctx, sig);
      productos.push(...extra);
      const lista = root.querySelector('[data-ofertas-recibidas] .sol-lista');
      const ok = extra.filter((o) => o.estado === 'disponible');
      if (lista && ok.length) lista.insertAdjacentHTML('beforeend', ok.map(tarjetaOferta).join(''));
      else if (ok.length) bMasOf.parentElement.insertAdjacentHTML('beforebegin', `<div class="sol-lista" style="padding:0">${ok.map(tarjetaOferta).join('')}</div>`);
      const resto = extra.filter((o) => o.estado !== 'disponible');
      if (resto.length) bMasOf.parentElement.insertAdjacentHTML('beforebegin', `<div class="sol-lista" style="padding:0">${resto.map(tarjetaOferta).join('')}</div>`);
      root.querySelectorAll('[data-contacto]').forEach((a) => a.onclick = () => { const p = productos.find((o) => o.pub && o.pub.id === a.dataset.contacto)?.pub; if (p) ctx.d.registrarConsulta(p).catch(() => {}); });
      if (!hayMas) bMasOf.parentElement.remove(); else bMasOf.disabled = false;
    } catch (x) { bMasOf.disabled = false; toast(x.message, 'error'); }
  };
  const cerrar = root.querySelector('[data-cerrar-sol]');
  if (cerrar) cerrar.onclick = async () => {
    cerrar.disabled = true;
    try { await ctx.d.cerrarSolicitud(s.version); toast('Solicitud cerrada.'); ctx.avisarActividad && ctx.avisarActividad(); ctx.refrescar(); }
    catch (err) { root.querySelector('[data-error-cerrar]').textContent = err.message; cerrar.disabled = false; }
  };
  const form = root.querySelector('[data-solicitud]');
  if (!form) return;
  enlazarUbicacion(form);
  // El talle solo aparece en categorías que lo usan (ropa y calzado).
  const talle = form.querySelector('[data-talle]');
  form.categoria.addEventListener('change', () => {
    const v = !!cat(form.categoria.value)?.variantes;
    talle.hidden = !v; form.talle.disabled = !v; if (!v) form.talle.value = '';
  });
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = form.querySelector('button[type=submit]'), err = form.querySelector('[data-error]');
    err.textContent = '';
    form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const malo = (campo, msj) => { campo.setAttribute('aria-invalid', 'true'); err.textContent = msj; campo.focus(); };
    if (form.titulo.value.trim().length < 3) return malo(form.titulo, 'Contá qué necesitás (al menos 3 letras).');
    if (!form.categoria.value) return malo(form.categoria, 'Elegí una categoría.');
    if (!form.localidad.value.trim()) return malo(form.localidad, 'Elegí tu localidad.');
    const d = Object.fromEntries(new FormData(form)); d.paraHoy = form.elements.paraHoy.checked;
    cargandoBtn(b, true, 'Publicando…');
    try { await ctx.d.nuevaSolicitud(d); toast('Solicitud publicada.'); ctx.avisarActividad && ctx.avisarActividad(); ctx.refrescar(); }
    catch (x) { err.textContent = x.message; cargandoBtn(b, false); }
  };
}

async function vendedor(root, ctx) {
  // Publicaciones propias + productos de las tiendas de Pekeron Gestión conectadas a esta cuenta (fase 4.3).
  const sinG = { productos: [], tiendas: [], error: false };
  const [mias, gm] = await Promise.all([ctx.d.listar({ uid: ctx.usuario.uid, incluirOcultas: false }),
    ctx.d.productosGestionMios ? ctx.d.productosGestionMios(true).catch(() => ({ ...sinG, error: true })) : sinG]);
  if (location.hash !== '#oportunidades') return;
  const grupos = canalesDeProductos([...mias, ...gm.productos], Number.MAX_SAFE_INTEGER, { gestion: true });
  const tiendasTxt = gm.tiendas.map((t) => t.nombre).join(', ');
  root.innerHTML = `${barra('Oportunidades de venta')}<div class="sol"><div class="pagina">
    <p class="txt-sec">Compradores de tu zona que buscan algo parecido a lo que vendés. Respondé con una oferta: no cobramos comisiones.</p>
    ${gm.tiendas.length ? `<div class="nota" data-tiendas-gestion>${ico('tienda')}<span><strong>También podés ofertar con tu catálogo de Pekeron Gestión</strong>${e(tiendasTxt)}. Foto, nombre y precio salen de tu catálogo: no cargás nada de nuevo.</span></div>` : ''}
    ${gm.error ? `<div class="nota nota-aviso" data-error-gestion>${ico('info')}<span>No pudimos revisar tus tiendas de Pekeron Gestión. Por ahora podés ofertar con tus publicaciones; probá actualizar en un rato.</span></div>` : ''}
    ${grupos.length ? `<div class="campo"><label for="op-canal">Categoría y zona</label><select id="op-canal" data-canal>${grupos.map((g, i) => {
        const p = g.productos[0]; return `<option value="${i}">${e(cat(p.categoria)?.corto || catNombre(p.categoria))} · ${e(p.localidad)}</option>`;
      }).join('')}</select></div>
      <button class="btn btn-sec" data-recargar>${ico('actualizar')} Actualizar</button>
      <div data-oportunidades aria-live="polite" class="sol-lista" style="padding:0"></div>`
    : `<div class="vacio">${ico('bandeja', 'vacio-ico')}<strong>Publicá para ver oportunidades</strong><p>Cuando tengas un producto disponible con categoría y localidad (o conectes tu tienda de Pekeron Gestión desde Mi negocio), acá aparecen las solicitudes compatibles.</p><a class="btn btn-pri" href="#publicar">Publicar producto</a></div>`}
    <p class="centro txt-sec">¿Buscás algo para vos? <a href="#solicitar">Pedilo</a></p>
  </div></div>`;
  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'panel');
  if (!grupos.length) return;
  const selector = root.querySelector('[data-canal]'), salida = root.querySelector('[data-oportunidades]');
  let turno = 0;
  const yaTxt = (ya) => (ya.desde && ya.desde.length > 1 ? `Ya ofertaste desde ${ya.desde.slice(0, -1).join(', ')} y ${ya.desde[ya.desde.length - 1]}`
    : `Ya ofertaste ${fmtPrecio(ya.precio)}${ya.desde && ya.desde.length ? ' desde ' + ya.desde[0] : ''}`);
  async function cargar() {
    const n = ++turno, g = grupos[Number(selector.value)];
    salida.innerHTML = '<p class="cargando">Buscando solicitudes…</p>';
    try {
      const solicitudes = (await ctx.d.oportunidades(g.canal)).filter(vigente);
      if (n !== turno || !salida.isConnected) return;
      const enviadas = ofertasEnviadas(ctx.usuario.uid);
      const opciones = solicitudes.map((s) => {
        const compat = g.productos.filter((p) => compatible(p, s, { precio: false, textoBusqueda: false }));
        const propios = compat.filter((p) => p.origen !== 'gestion'), gest = compat.filter((p) => p.origen === 'gestion');
        // Con Gestión el precio es el del catálogo: los que superan el presupuesto no se pueden ofertar.
        const gestOk = gest.filter((p) => !s.presupuesto || p.precio <= s.presupuesto);
        return { s, items: [...propios.map((p) => ({ p, g: false })), ...gestOk.map((p) => ({ p, g: true }))], caros: gest.length - gestOk.length };
      }).filter((x) => x.items.length);
      salida.innerHTML = opciones.length ? opciones.map(({ s, items, caros }, i) => {
        const ya = enviadas[s.version];
        const tope = s.presupuesto || 1000000000;
        const propios = items.map((x, j) => ({ ...x, j })).filter((x) => !x.g);
        const porTienda = new Map();
        for (const x of items.map((x, j) => ({ ...x, j })).filter((x) => x.g)) {
          if (!porTienda.has(x.p.sid)) porTienda.set(x.p.sid, []);
          porTienda.get(x.p.sid).push(x);
        }
        const opt = (x) => `<option value="${x.j}">${e(x.p.titulo)} · ${fmtPrecio(x.p.precio)}</option>`;
        const primero = items[0];
        return `<article class="sol-card" data-sol="${e(s.version)}">${resumen(s, 'h3')}
          <p class="op-match">${ico('caja')}<span>Coincidencia aproximada con <b>${e(primero.p.titulo)}</b>${items.length > 1 ? ` y ${items.length - 1} más` : ''}. Confirmá stock y talle antes de ofertar.</span></p>
          <p class="op-ya" data-ya="${i}" ${ya ? '' : 'hidden'}>${ico('okCirculo')}<span data-ya-txt>${ya ? e(yaTxt(ya)) : ''}</span></p>
          <button class="btn ${ya ? 'btn-sec' : 'btn-pri'}" data-abrir="${i}" aria-expanded="false" aria-controls="of-${i}">${ya ? 'Actualizar oferta' : 'Responder'}</button>
          <form class="form op-responder" id="of-${i}" data-oferta="${i}" hidden>
            <div class="campo"><label for="of-prod-${i}">Producto que ofrecés</label><select id="of-prod-${i}" name="producto" required>
              ${propios.length ? `<optgroup label="Tus publicaciones">${propios.map(opt).join('')}</optgroup>` : ''}
              ${[...porTienda.values()].map((xs) => `<optgroup label="${e(xs[0].p.tiendaNombre)} · Pekeron Gestión">${xs.map(opt).join('')}</optgroup>`).join('')}
            </select>
            <p class="op-desde" data-desde></p>
            ${caros ? `<small class="ayuda">${caros === 1 ? '1 producto de tu tienda supera' : caros + ' productos de tu tienda superan'} el presupuesto del comprador y no se ${caros === 1 ? 'puede' : 'pueden'} ofertar.</small>` : ''}</div>
            <div class="campo" data-precio-libre><label for="of-precio-${i}">Precio de tu oferta</label><div class="con-prefijo"><span>$</span><input id="of-precio-${i}" name="precio" type="number" inputmode="numeric" required min="1" step="1" max="${tope}" value="${ya ? ya.precio : Math.min(Math.round(primero.p.precio), tope)}"></div>
              ${s.presupuesto ? `<small class="ayuda">El comprador pidió hasta ${fmtPrecio(s.presupuesto)}.</small>` : ''}</div>
            <div class="campo op-fijo" data-precio-fijo hidden><span class="op-fijo-tit">Precio de tu catálogo</span><strong class="precio" data-precio-txt></strong>
              <small class="ayuda">Pekeron lo toma de tu catálogo de Gestión al enviar, con los recargos vigentes. Para cambiarlo, editalo en Pekeron Gestión.</small></div>
            <div class="campo"><label for="of-msg-${i}">Mensaje <span class="opc">(opcional)</span></label><textarea id="of-msg-${i}" name="mensaje" maxlength="300" rows="2" placeholder="Confirmá disponibilidad y cómo se entrega"></textarea></div>
            <p class="error" data-error role="alert"></p><button class="btn btn-pri" type="submit">${ico('enviar')} Enviar oferta</button>
          </form></article>`;
      }).join('') : `<div class="vacio">${ico('bandeja', 'vacio-ico')}<strong>Sin solicitudes compatibles por ahora</strong><p>Volvé más tarde o probá con otra categoría.</p></div>`;
      salida.querySelectorAll('[data-abrir]').forEach((b) => b.onclick = () => {
        const f = salida.querySelector(`[data-oferta="${b.dataset.abrir}"]`);
        f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden));
        if (!f.hidden) f.elements.producto.focus();
      });
      salida.querySelectorAll('[data-oferta]').forEach((f) => {
        const k = Number(f.dataset.oferta), { s, items } = opciones[k];
        const sel = f.elements.producto, libre = f.querySelector('[data-precio-libre]'), fijo = f.querySelector('[data-precio-fijo]');
        const mostrar = () => {
          const x = items[Number(sel.value)];
          libre.hidden = x.g; f.elements.precio.disabled = x.g; fijo.hidden = !x.g;
          f.querySelector('[data-desde]').innerHTML = x.g
            ? `${ico('tienda')}<span>Ofrece <b>${e(x.p.tiendaNombre)}</b>${x.p.localidad ? ' · ' + e(x.p.localidad) : ''} · desde tu catálogo de Pekeron Gestión</span>`
            : `${ico('caja')}<span>Desde tu publicación en Pekeron</span>`;
          if (x.g) fijo.querySelector('[data-precio-txt]').textContent = fmtPrecio(x.p.precio);
          else f.elements.precio.value = Math.min(Math.round(x.p.precio), s.presupuesto || 1000000000);
        };
        sel.onchange = mostrar; mostrar();
        f.onsubmit = async (ev) => {
          ev.preventDefault(); const b = f.querySelector('button[type=submit]'), err = f.querySelector('[data-error]');
          err.textContent = ''; cargandoBtn(b, true, 'Enviando…');
          const x = items[Number(sel.value)];
          try {
            let precio = f.elements.precio.value, desde = '';
            if (x.g) {
              const r = await ctx.d.ofertasGestion.enviar(s.comprador, s.version, { sid: x.p.sid, k: x.p.gk, mensaje: f.elements.mensaje.value });
              precio = r.oferta.precio; desde = r.oferta.tienda || x.p.tiendaNombre;
            } else {
              await ctx.d.enviarOferta(s.comprador, s.version, { producto: x.p.id, precio, mensaje: f.elements.mensaje.value });
            }
            registrarOfertaEnviada(ctx.usuario && ctx.usuario.uid, s.version, precio, Date.now(), desde);
            toast(desde ? `Oferta enviada desde ${desde}.` : 'Oferta enviada.'); ctx.avisarActividad && ctx.avisarActividad();
            const ya = salida.querySelector(`[data-ya="${k}"]`); ya.hidden = false;
            ya.querySelector('[data-ya-txt]').textContent = yaTxt(ofertasEnviadas(ctx.usuario.uid)[s.version] || { precio, desde: desde ? [desde] : [] });
            const ab = salida.querySelector(`[data-abrir="${k}"]`); ab.textContent = 'Actualizar oferta'; ab.className = 'btn btn-sec'; ab.setAttribute('aria-expanded', 'false');
            f.hidden = true; ab.focus();
          } catch (x) { err.textContent = x.message; }
          finally { cargandoBtn(b, false); }
        };
      });
    } catch (x) { if (n === turno && salida.isConnected) salida.innerHTML = `<p class="error" role="alert">${e(x.message)}</p>`; }
  }
  selector.onchange = cargar; root.querySelector('[data-recargar]').onclick = cargar; await cargar();
}
