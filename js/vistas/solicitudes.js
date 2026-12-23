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

export async function vista(root, r, ctx) {
  if (r.nombre === 'oportunidades') return vendedor(root, ctx);
  return comprador(root, ctx);
}

async function comprador(root, ctx) {
  const s = await ctx.d.miSolicitud();
  const activa = vigente(s);
  const ofertas = s ? await ctx.d.misOfertasRecibidas(s.version) : [];
  // Consulta acotada: solo cuando el comprador tiene una solicitud activa.
  let compatibles = [], errorCatalogo = false;
  if (activa) {
    try {
      const candidatos = await ctx.d.listar({ localidad: s.localidad, categoria: s.categoria });
      compatibles = candidatos.filter((p) => p.uid !== ctx.usuario.uid && compatible(p, s)).slice(0, 12);
    } catch { errorCatalogo = true; }
  }
  const productos = await Promise.all(ofertas.map(async (o) => {
    try { return { ...o, pub: await ctx.d.publicacion(o.producto) }; } catch { return { ...o, pub: null }; }
  }));
  if (location.hash !== '#solicitar') return;
  const zona = { provincia: ctx.zona.provincia || ctx.usuario.provincia || 'Tucumán', localidad: ctx.zona.localidad || ctx.usuario.localidad || '' };

  root.innerHTML = `${barra('Lo que necesito')}<div class="sol">
  ${s ? `<div class="pagina" style="padding-bottom:0"><section class="sol-card" aria-label="Tu solicitud">${resumen(s)}
    <p class="txt-sec">Publicada ${e(hace(s.creado))}</p>
    <div class="sol-acciones">${activa ? '<button class="btn btn-sec btn-chico" data-cerrar-sol>Cerrar solicitud</button>' : ''}<button class="btn btn-sec btn-chico" data-refrescar>${ico('actualizar')} Actualizar</button></div>
    <p class="error" data-error-cerrar role="alert"></p></section></div>` : ''}

  ${s ? `<section class="seccion"><div class="seccion-cab"><h2>Ofertas recibidas${productos.length ? ` (${productos.length})` : ''}</h2></div>
    ${productos.length ? `<div class="sol-lista" style="padding:0">${productos.map((o) => {
      const p = o.pub, ok = p && p.disponibilidad === 'disponible' && p.uid === o.vendedor;
      const wa = ok ? waLink(p.whatsapp, 'Hola, recibí tu oferta por ' + p.titulo + ' a ' + fmtPrecio(o.precio) + ' en Pekeron. ¿Sigue disponible?') : '';
      return `<article class="oferta">
        <span class="oferta-foto">${ok ? foto(p) : `<span class="sin-foto">${ico('caja')}</span>`}</span>
        <div class="oferta-txt"><strong>${e(ok ? p.tiendaNombre || p.vendedorNombre || 'Vendedor' : 'Producto no disponible')}</strong>
          <span class="precio">${fmtPrecio(o.precio)}</span>
          ${ok ? `<span>${e(p.titulo)}${p.localidad ? ' · ' + e(p.localidad) : ''}</span>` : '<span class="txt-sec">El vendedor retiró el producto o ya no está disponible.</span>'}
          <span class="txt-sec">${e(hace(o.creado))}</span>
          ${o.mensaje ? `<p class="oferta-msj">${e(o.mensaje)}</p>` : ''}</div>
        ${ok ? `<div class="sol-acciones"><a class="btn btn-sec btn-chico" href="#producto-${e(p.id)}">Ver producto</a>${wa ? `<a class="btn btn-wa btn-chico" data-contacto="${e(p.id)}" href="${e(wa)}" target="_blank" rel="noopener">${ico('chat')} Consultar</a>` : ''}</div>` : ''}
      </article>`;
    }).join('')}</div>` : activa ? `<div class="nota">${ico('campana')}<span>Todavía no recibiste ofertas. Te avisamos en Actividad cuando un comercio te ofrezca algo.</span></div>` : '<p class="txt-sec">Esta solicitud no recibió ofertas.</p>'}
  </section>` : ''}

  ${activa ? `<section class="seccion"><div class="seccion-cab"><h2>Coincidencias en el catálogo</h2></div>
    <p class="txt-sec" style="margin-bottom:12px">Productos publicados que se parecen a lo que pediste. No son ofertas: consultá disponibilidad con el vendedor.</p>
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
    const p = productos.find((o) => o.pub?.id === a.dataset.contacto)?.pub;
    if (p) ctx.d.registrarConsulta(p).catch(() => {});
  });
  root.querySelector('[data-refrescar]')?.addEventListener('click', () => ctx.refrescar());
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
  const mias = await ctx.d.listar({ uid: ctx.usuario.uid, incluirOcultas: false });
  if (location.hash !== '#oportunidades') return;
  const grupos = canalesDeProductos(mias, Number.MAX_SAFE_INTEGER);
  root.innerHTML = `${barra('Oportunidades de venta')}<div class="sol"><div class="pagina">
    <p class="txt-sec">Compradores de tu zona que buscan algo parecido a lo que publicaste. Respondé con una oferta: no cobramos comisiones.</p>
    ${grupos.length ? `<div class="campo"><label for="op-canal">Categoría y zona</label><select id="op-canal" data-canal>${grupos.map((g, i) => {
        const p = g.productos[0]; return `<option value="${i}">${e(cat(p.categoria)?.corto || catNombre(p.categoria))} · ${e(p.localidad)}</option>`;
      }).join('')}</select></div>
      <button class="btn btn-sec" data-recargar>${ico('actualizar')} Actualizar</button>
      <div data-oportunidades aria-live="polite" class="sol-lista" style="padding:0"></div>`
    : `<div class="vacio">${ico('bandeja', 'vacio-ico')}<strong>Publicá para ver oportunidades</strong><p>Cuando tengas un producto disponible con categoría y localidad, acá aparecen las solicitudes compatibles.</p><a class="btn btn-pri" href="#publicar">Publicar producto</a></div>`}
    <p class="centro txt-sec">¿Buscás algo para vos? <a href="#solicitar">Pedilo</a></p>
  </div></div>`;
  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'panel');
  if (!grupos.length) return;
  const selector = root.querySelector('[data-canal]'), salida = root.querySelector('[data-oportunidades]');
  let turno = 0;
  async function cargar() {
    const n = ++turno, g = grupos[Number(selector.value)];
    salida.innerHTML = '<p class="cargando">Buscando solicitudes…</p>';
    try {
      const solicitudes = (await ctx.d.oportunidades(g.canal)).filter(vigente);
      if (n !== turno || !salida.isConnected) return;
      const enviadas = ofertasEnviadas(ctx.usuario.uid);
      const opciones = solicitudes.map((s) => ({ s, productos: g.productos.filter((p) => compatible(p, s, { precio: false, textoBusqueda: false })) })).filter((x) => x.productos.length);
      salida.innerHTML = opciones.length ? opciones.map(({ s, productos }, i) => {
        const ya = enviadas[s.version];
        const tope = s.presupuesto || 1000000000;
        return `<article class="sol-card">${resumen(s, 'h3')}
          <p class="op-match">${ico('caja')}<span>Coincidencia aproximada con <b>${e(productos[0].titulo)}</b>${productos.length > 1 ? ` y ${productos.length - 1} más` : ''}. Confirmá stock y talle antes de ofertar.</span></p>
          <p class="op-ya" data-ya="${i}" ${ya ? '' : 'hidden'}>${ico('okCirculo')}<span data-ya-txt>${ya ? `Ya ofertaste ${fmtPrecio(ya.precio)}` : ''}</span></p>
          <button class="btn ${ya ? 'btn-sec' : 'btn-pri'}" data-abrir="${i}" aria-expanded="false" aria-controls="of-${i}">${ya ? 'Actualizar oferta' : 'Responder'}</button>
          <form class="form op-responder" id="of-${i}" data-oferta="${i}" hidden>
            <div class="campo"><label for="of-prod-${i}">Tu producto</label><select id="of-prod-${i}" name="producto" required>${productos.map((p, j) => `<option value="${j}">${e(p.titulo)} · ${fmtPrecio(p.precio)}</option>`).join('')}</select></div>
            <div class="campo"><label for="of-precio-${i}">Precio de tu oferta</label><div class="con-prefijo"><span>$</span><input id="of-precio-${i}" name="precio" type="number" inputmode="numeric" required min="1" step="1" max="${tope}" value="${ya ? ya.precio : Math.min(Math.round(productos[0].precio), tope)}"></div>
              ${s.presupuesto ? `<small class="ayuda">El comprador pidió hasta ${fmtPrecio(s.presupuesto)}.</small>` : ''}</div>
            <div class="campo"><label for="of-msg-${i}">Mensaje <span class="opc">(opcional)</span></label><textarea id="of-msg-${i}" name="mensaje" maxlength="300" rows="2" placeholder="Confirmá disponibilidad y cómo se entrega"></textarea></div>
            <p class="error" data-error role="alert"></p><button class="btn btn-pri" type="submit">${ico('enviar')} Enviar oferta</button>
          </form></article>`;
      }).join('') : `<div class="vacio">${ico('bandeja', 'vacio-ico')}<strong>Sin solicitudes compatibles por ahora</strong><p>Volvé más tarde o probá con otra categoría.</p></div>`;
      salida.querySelectorAll('[data-abrir]').forEach((b) => b.onclick = () => {
        const f = salida.querySelector(`[data-oferta="${b.dataset.abrir}"]`);
        f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden));
        if (!f.hidden) f.elements.precio.focus();
      });
      salida.querySelectorAll('[data-oferta]').forEach((f) => {
        const k = Number(f.dataset.oferta), { s, productos } = opciones[k];
        const sel = f.elements.producto;
        sel.onchange = () => { f.elements.precio.value = Math.min(Math.round(productos[Number(sel.value)].precio), s.presupuesto || 1000000000); };
        f.onsubmit = async (ev) => {
          ev.preventDefault(); const b = f.querySelector('button[type=submit]'), err = f.querySelector('[data-error]');
          err.textContent = ''; cargandoBtn(b, true, 'Enviando…');
          try {
            await ctx.d.enviarOferta(s.comprador, s.version, { producto: productos[Number(sel.value)].id, precio: f.elements.precio.value, mensaje: f.elements.mensaje.value });
            registrarOfertaEnviada(ctx.usuario && ctx.usuario.uid, s.version, f.elements.precio.value);
            toast('Oferta enviada.'); ctx.avisarActividad && ctx.avisarActividad();
            const ya = salida.querySelector(`[data-ya="${k}"]`); ya.hidden = false;
            ya.querySelector('[data-ya-txt]').textContent = `Ya ofertaste ${fmtPrecio(f.elements.precio.value)}`;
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
