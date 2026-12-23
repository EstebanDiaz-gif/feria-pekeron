import { registrarOfertaEnviada } from '../datos/notificaciones.js';
import { esc, fmtPrecio, hace, waLink } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { toast, cargandoBtn } from '../lib/dom.js';
import { CATEGORIAS } from '../datos/catalogo.js';
import { compatible, canalesDeProductos, vigente } from '../datos/solicitudes.js';
import { camposUbicacion, enlazarUbicacion } from './zona.js';
import { grilla } from './componentes.js';

const e = esc;
const catNombre = id => CATEGORIAS.find(c => c.id === id)?.nombre || id;
const estado = s => vigente(s) ? (s.paraHoy ? 'Para hoy · activa por 24 h' : 'Activa por 7 días') : 'Cerrada o vencida';
function resumen(s) {
  return `<span class="ronda-pill">${e(estado(s))}</span><h2>${e(s.titulo)}</h2>
    <p class="txt-sec">${e(s.localidad)}, ${e(s.provincia)} · ${e(catNombre(s.categoria))}</p>
    <p>${s.talle ? 'Talle: ' + e(s.talle) + ' · ' : ''}${s.presupuesto ? 'Hasta ' + fmtPrecio(s.presupuesto) : 'Sin presupuesto máximo'}</p>
    ${s.detalle ? `<p>${e(s.detalle)}</p>` : ''}`;
}
function encabezado(titulo, subtitulo) {
  return `<div class="barra-vista"><a class="btn-ico" href="#cuenta" aria-label="Volver a mi cuenta">${ico('atras')}</a><h1>${e(titulo)}</h1></div><p class="txt-sec">${e(subtitulo)}</p>`;
}
function errorInline(err, msg) { err.textContent = msg || 'No se pudo realizar la operación.'; }

export async function vista(root, r, ctx) {
  if (r.nombre === 'oportunidades') return vendedor(root, ctx);
  return comprador(root, ctx);
}

async function comprador(root, ctx) {
  const s = await ctx.d.miSolicitud();
  const active = vigente(s);
  const ofertas = s ? await ctx.d.misOfertasRecibidas(s.version) : [];
  // Consulta acotada: solo cuando el comprador tiene una solicitud. El puente de Gestión ya combina ambos catálogos.
  let compatibles = [];
  let errorCatalogo = false;
  if (active) {
    try {
      const candidatos = await ctx.d.listar({ localidad:s.localidad, categoria:s.categoria });
      compatibles = candidatos.filter(p => p.uid !== ctx.usuario.uid && compatible(p, s)).slice(0, 12);
    } catch { errorCatalogo = true; }
  }
  const productos = await Promise.all(ofertas.map(async o => {
    try { return { ...o, pub: await ctx.d.publicacion(o.producto) }; }
    catch { return { ...o, pub: null }; }
  }));
  if (location.hash !== '#solicitar') return;
  const zona = { provincia: ctx.zona.provincia || ctx.usuario.provincia || 'Tucumán', localidad: ctx.zona.localidad || ctx.usuario.localidad || '' };
  root.innerHTML = `<div class="ronda-solicitudes">
  ${encabezado('Lo que necesito', 'Publicá qué buscás. Los vendedores con productos compatibles pueden responderte con una oferta.')}
  ${s ? `<section class="ronda-card">${resumen(s)}
    <div class="ronda-actions">${active ? '<button class="btn btn-sec" data-cerrar-sol>Cerrar solicitud</button>' : ''}<button class="btn btn-sec" data-refrescar>Actualizar</button></div>
    <p class="error" data-error-cerrar role="alert"></p></section>` : ''}
  ${s && productos.length ? `<section class="seccion"><h2>Ofertas recibidas (${productos.length})</h2>${productos.map(o => {
    const p = o.pub, ok = p && p.disponibilidad === 'disponible' && p.uid === o.vendedor;
    const wa = ok ? waLink(p.whatsapp, 'Hola, recibí tu oferta por '+p.titulo+' a '+fmtPrecio(o.precio)+'. ¿Sigue disponible?') : '';
    return `<article class="ronda-card"><h3>${e(ok ? p.tiendaNombre || p.vendedorNombre || 'Vendedor' : 'Producto no disponible')}</h3>
      <p><strong>${fmtPrecio(o.precio)}</strong> · ${e(hace(o.creado))}</p>${ok ? `<p>${e(p.titulo)} · ${e(p.localidad || '')}</p>` : ''}
      ${o.mensaje ? `<p>${e(o.mensaje)}</p>` : ''}
      ${ok ? `<div class="ronda-actions"><a class="btn btn-sec" href="#producto-${e(p.id)}">Ver producto</a>${wa ? `<a class="btn btn-wa" data-contacto="${e(p.id)}" href="${e(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>` : '<p class="txt-sec">El producto fue retirado o ya no está disponible.</p>'}</article>`;
  }).join('')}</section>` : active ? '<div class="ronda-empty">Todavía no recibiste ofertas. Podés volver a esta pantalla para ver las respuestas.</div>' : ''}
  ${active ? `<section class="seccion"><h2>Productos compatibles del catálogo</h2><p class="txt-sec">Coincidencias automáticas, no ofertas confirmadas. Consultá disponibilidad con el vendedor.</p>
    ${errorCatalogo ? '<p class="error">No se pudo consultar el catálogo. Probá actualizar.</p>' : compatibles.length ? grilla(compatibles) : '<div class="ronda-empty">Por ahora no encontramos coincidencias en los productos consultados.</div>'}</section>` : `
  <section class="ronda-card">
    <h2>${s ? 'Publicar otra solicitud' : '¿Qué estás buscando?'}</h2>
    <form class="form" data-solicitud>
      <div class="campo"><label for="so-titulo">Producto</label><input id="so-titulo" name="titulo" required minlength="3" maxlength="100" placeholder="Ej.: zapatillas blancas"></div>
      <div class="campo"><label for="so-cat">Categoría</label><select id="so-cat" name="categoria" required><option value="">Seleccioná una categoría</option>${CATEGORIAS.map(c=>`<option value="${e(c.id)}">${e(c.nombre)}</option>`).join('')}</select></div>
      <div class="ronda-split"><div class="campo"><label for="so-talle">Talle (opcional)</label><input id="so-talle" name="talle" maxlength="20" placeholder="Ej.: 39"></div>
      <div class="campo"><label for="so-pres">Hasta $ (opcional)</label><input id="so-pres" name="presupuesto" type="number" min="0" max="1000000000" step="1" inputmode="numeric" placeholder="50000"></div></div>
      ${camposUbicacion(zona, { barrio:false })}
      <div class="campo"><label for="so-det">Detalles (opcional)</label><textarea id="so-det" name="detalle" maxlength="400" rows="3" placeholder="Color, modelo, estado..."></textarea><small class="ayuda">No incluyas tu teléfono, dirección exacta ni otros datos personales.</small></div>
      <label class="toggle"><input name="paraHoy" type="checkbox" checked><span>Lo necesito hoy</span></label>
      <p class="txt-sec">La solicitud vence automáticamente en 24 horas o 7 días. Podés tener una activa a la vez.</p>
      <p class="error" data-error role="alert"></p><button class="btn btn-pri ancho" type="submit">Publicar solicitud gratis</button>
    </form></section>`}
    <a class="btn btn-sec ancho" href="#oportunidades">Soy vendedor · Ver oportunidades</a>
  </div>`;
  root.querySelectorAll('[data-contacto]').forEach(a => a.onclick = () => {
    const p = productos.find(o => o.pub?.id === a.dataset.contacto)?.pub;
    if (p) ctx.d.registrarConsulta(p).catch(() => {});
  });
  root.querySelector('[data-refrescar]')?.addEventListener('click', () => ctx.refrescar());
  const cerrar = root.querySelector('[data-cerrar-sol]');
  if (cerrar) cerrar.onclick = async () => {
    cerrar.disabled = true;
    try { await ctx.d.cerrarSolicitud(s.version); toast('Solicitud cerrada.'); ctx.avisarActividad && ctx.avisarActividad(); ctx.refrescar(); }
    catch (err) { errorInline(root.querySelector('[data-error-cerrar]'), err.message); cerrar.disabled = false; }
  };
  const form = root.querySelector('[data-solicitud]');
  if (!form) return;
  enlazarUbicacion(form);
  form.onsubmit = async ev => {
    ev.preventDefault();
    const b = form.querySelector('button[type=submit]'), err = form.querySelector('[data-error]');
    const d = Object.fromEntries(new FormData(form)); d.paraHoy = form.elements.paraHoy.checked;
    err.textContent = ''; cargandoBtn(b, true, 'Publicando…');
    try { await ctx.d.nuevaSolicitud(d); toast('Solicitud publicada.'); ctx.avisarActividad && ctx.avisarActividad(); ctx.refrescar(); }
    catch (x) { errorInline(err,x.message); cargandoBtn(b,false); }
  };
}

async function vendedor(root, ctx) {
  const mias = await ctx.d.listar({ uid:ctx.usuario.uid, incluirOcultas:false });
  if (location.hash !== '#oportunidades') return;
  const grupos = canalesDeProductos(mias, Number.MAX_SAFE_INTEGER);
  root.innerHTML = `<div class="ronda-solicitudes">${encabezado('Oportunidades de venta', 'Respondé a compradores de tu zona con productos de tu catálogo. No cobramos comisiones.')}
    ${grupos.length ? `<div class="campo"><label for="op-canal">Categoría y zona</label><select id="op-canal" data-canal>${grupos.map((g,i) => {
        const p=g.productos[0]; return `<option value="${i}">${e(catNombre(p.categoria))} · ${e(p.localidad)}, ${e(p.provincia)}</option>`;
      }).join('')}</select></div><div class="ronda-actions"><button class="btn btn-sec ancho" data-recargar>Actualizar oportunidades</button></div><div data-oportunidades aria-live="polite"></div>` :
      '<div class="ronda-empty">Publicá un producto disponible con categoría y localidad para ver solicitudes compatibles.</div><a class="btn btn-pri ancho" href="#publicar">Crear una publicación</a>'}
    <a class="btn btn-sec ancho" href="#solicitar">Buscar como comprador</a></div>`;
  if (!grupos.length) return;
  const selector = root.querySelector('[data-canal]'), salida = root.querySelector('[data-oportunidades]');
  let turno = 0;
  async function cargar() {
    const n = ++turno, g = grupos[Number(selector.value)];
    salida.innerHTML = '<p class="cargando">Buscando solicitudes…</p>';
    try {
      const solicitudes = await ctx.d.oportunidades(g.canal);
      if (n !== turno || !salida.isConnected) return;
      const opciones = solicitudes.map(s => ({ s, productos: g.productos.filter(p => compatible(p,s,{ precio:false, textoBusqueda:false })) })).filter(x=>x.productos.length);
      salida.innerHTML = opciones.length ? opciones.map(({s,productos},i) => `<article class="ronda-card">${resumen(s)}
        <form class="form" data-oferta="${i}">
          <div class="campo"><label for="of-prod-${i}">Tu producto</label><select id="of-prod-${i}" name="producto" required>${productos.map((p,j)=>`<option value="${j}">${e(p.titulo)} · ${fmtPrecio(p.precio)}</option>`).join('')}</select></div>
          <div class="campo"><label for="of-precio-${i}">Precio de tu oferta (ARS)</label><input id="of-precio-${i}" name="precio" type="number" required min="1" step="1" max="${s.presupuesto || 1000000000}" value="${Math.min(Math.round(productos[0].precio),s.presupuesto || 1000000000)}"></div>
          <div class="campo"><label for="of-msg-${i}">Mensaje (opcional)</label><textarea id="of-msg-${i}" name="mensaje" maxlength="300" rows="2" placeholder="Confirmá disponibilidad y modalidad de entrega"></textarea></div>
          <p class="error" data-error role="alert"></p><button class="btn btn-pri ancho" type="submit">Enviar o actualizar oferta</button>
        </form></article>`).join('') : '<div class="ronda-empty">No hay solicitudes compatibles por el momento. Volvé a actualizar más tarde.</div>';
      salida.querySelectorAll('[data-oferta]').forEach(f => {
        const {s,productos}=opciones[Number(f.dataset.oferta)];
        const sel=f.elements.producto; sel.onchange=()=>{f.elements.precio.value=Math.min(Math.round(productos[Number(sel.value)].precio),s.presupuesto || 1000000000);};
        f.onsubmit=async ev=>{
          ev.preventDefault(); const b=f.querySelector('button[type=submit]'), err=f.querySelector('[data-error]');
          err.textContent=''; cargandoBtn(b,true,'Enviando…');
          try { await ctx.d.enviarOferta(s.comprador,s.version,{producto:productos[Number(sel.value)].id,precio:f.elements.precio.value,mensaje:f.elements.mensaje.value}); toast('Oferta enviada.'); registrarOfertaEnviada(ctx.usuario && ctx.usuario.uid, s.version, f.elements.precio.value); ctx.avisarActividad && ctx.avisarActividad(); }
          catch(x){errorInline(err,x.message);}
          finally {cargandoBtn(b,false);}
        };
      });
    } catch(x) { if(n===turno && salida.isConnected) salida.innerHTML=`<p class="error" role="alert">${e(x.message)}</p>`; }
  }
  selector.onchange=cargar; root.querySelector('[data-recargar]').onclick=cargar; await cargar();
}
