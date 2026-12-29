// Cuenta: una sola cuenta para comprar y vender. Compras (consultados, favoritos, vistos, lo que necesito),
// Mi negocio para vender, perfil y preferencias, ayuda e instalación opcional.
import { insignia } from '../lib/fundadores.js';
import { esc } from '../lib/util.js';
import { ico } from '../lib/iconos.js';
import { hoja } from '../lib/dom.js';
import { linkGestion } from '../config.js';

const fila = (h, i, t, s, extra = '') => `<a href="${h}"><span class="mp-ico">${ico(i)}</span><span><strong>${t}</strong><small>${s}</small></span>${extra}${ico('derecha', 'chev')}</a>`;

export async function vista(root, _r, ctx) {
  const u = ctx.usuario;
  const [cons, favs] = await Promise.all([ctx.d.consultados().catch(() => []), ctx.d.favoritos().catch(() => [])]);
  const vistos = ctx.d.vistos();
  const badge = (n) => (n ? `<span class="num-badge">${n > 99 ? '99+' : n}</span>` : '');
  const zona = ctx.zona.localidad || ctx.zona.provincia || 'Todo el país';

  root.innerHTML = `
  <h1 class="sr">Cuenta</h1>
  <div class="cuenta-cab">
    <span class="avatar avatar-l" aria-hidden="true">${esc(((u && u.nombre) || 'P').charAt(0).toUpperCase())}</span>
    <div>${u ? `<h2 class="cuenta-nombre">${esc(u.nombre)}</h2><p>${u.tipo === 'comercio' ? 'Comercio' : 'Particular'}${u.localidad ? ' · ' + esc(u.localidad) : ''}</p>${insignia(u.uid)}`
      : '<h2 class="cuenta-nombre">Tu cuenta</h2><p>Explorá sin cuenta. Ingresá para vender, pedir y guardar favoritos.</p>'}</div>
  </div>
  ${u ? '' : `<div class="pad fila-btns cuenta-acceso"><a class="btn btn-pri" href="#ingresar">Ingresar</a><a class="btn btn-sec" href="#registrarse">Crear cuenta gratis</a></div>`}

  <div class="cuenta-grid">
    <section>
      <h2 class="grupo-tit">Tus compras</h2>
      <nav class="accesos" aria-label="Tus compras">
        <a href="#favoritos"><span class="acc-ico">${ico('corazon')}${badge(favs.length)}</span>Favoritos</a>
        <a href="#consultados"><span class="acc-ico">${ico('chat')}${badge(cons.length)}</span>Consultados</a>
        <a href="#vistos"><span class="acc-ico">${ico('historial')}${badge(vistos.length)}</span>Vistos</a>
      </nav>
      <div class="menu-lista" style="margin-top:8px">${fila('#solicitar', 'megafono', 'Lo que necesito', 'Tus pedidos y las ofertas que recibiste')}</div>
    </section>
    <section>
      <h2 class="grupo-tit">Vender</h2>
      ${u ? `<a class="negocio-acceso" href="#panel">
          <span class="negocio-acceso-ico">${ico('tienda')}</span>
          <span><strong>Mi negocio</strong><small>Oportunidades, consultas, publicaciones y tu tienda</small></span>${ico('derecha', 'chev')}</a>`
        : `<a class="negocio-acceso" href="#publicar"><span class="negocio-acceso-ico">${ico('etiqueta')}</span><span><strong>Vendé gratis</strong><small>Publicá en minutos, sin comisiones</small></span>${ico('derecha', 'chev')}</a>`}
    </section>
    <section>
      <h2 class="grupo-tit">Preferencias</h2>
      <div class="menu-lista">
        ${u ? fila('#perfil', 'usuario', 'Perfil', 'Nombre, WhatsApp y ubicación') : ''}
        <button type="button" data-zona><span class="mp-ico">${ico('ubicacion')}</span><span><strong>Zona</strong><small>${esc(zona)}</small></span>${ico('derecha', 'chev')}</button>
        <button type="button" data-instalar><span class="mp-ico">${ico('descargar')}</span><span><strong>Instalar Pekeron</strong><small>Opcional: también funciona desde el navegador</small></span>${ico('derecha', 'chev')}</button>
        <button type="button" data-ayuda><span class="mp-ico">${ico('ayuda')}</span><span><strong>Cómo funciona</strong><small>Comprar, pedir y vender</small></span>${ico('derecha', 'chev')}</button>
        ${u ? `<button type="button" data-salir><span class="mp-ico">${ico('salir')}</span><span><strong>Salir</strong><small>${ctx.d.modo === 'local' ? 'El perfil de prueba queda en este navegador' : 'Cerrar sesión en este dispositivo'}</small></span></button>` : ''}
      </div>
    </section>
  </div>
  <section class="cuenta-legal"><h2 class="grupo-tit">Ayuda y normas</h2><div class="menu-lista">
    ${fila('#legal-seguro', 'escudo', 'Comprar y vender seguro', 'Consejos para evitar estafas')}
    ${fila('#legal-normas', 'info', 'Normas de publicación', 'Qué se puede publicar y qué no')}
    ${fila('#legal-terminos', 'info', 'Términos y condiciones', 'Cómo funciona el servicio')}
    ${fila('#legal-privacidad', 'info', 'Política de privacidad', 'Qué datos guardamos y para qué')}
  </div></section>
  <div data-admin-acceso></div>
  <p class="pie-cuenta"><a href="${esc(linkGestion)}" rel="noopener">¿Tenés un negocio? Conocé Pekeron Gestión</a></p>`;
  if (u && ctx.d.esAdmin) ctx.d.esAdmin().then((si) => { const c = root.querySelector('[data-admin-acceso]'); if (si && c) c.innerHTML = `<div class="menu-lista">${fila('#admin', 'escudo', 'Administración', 'Indicadores, denuncias, destacadas y fundadores')}</div>`; }).catch(() => {});

  root.querySelector('[data-zona]').onclick = () => ctx.cambiarZona();
  root.querySelector('[data-ayuda]').onclick = () => hoja(`<ol class="como-funciona">
      <li><span><strong>Buscá cerca tuyo.</strong> Mirá productos y tiendas de tu zona sin crear cuenta.</span></li>
      <li><span><strong>Consultá al vendedor.</strong> Te abrimos WhatsApp con un mensaje listo. El pago y la entrega se arreglan entre ustedes; Pekeron no cobra comisiones.</span></li>
      <li><span><strong>¿No lo encontrás? Pedilo.</strong> Publicá lo que necesitás y los comercios compatibles te mandan ofertas.</span></li>
      <li><span><strong>Vendé gratis.</strong> Publicá con fotos y precio, y respondé a compradores que buscan lo que tenés.</span></li>
    </ol><p class="txt-sec">Consejo: mirá el producto antes de pagar y no mandes señas a desconocidos.</p>`, { titulo: 'Cómo funciona Pekeron' });
  const s = root.querySelector('[data-salir]');
  if (s) s.onclick = async () => { await ctx.d.auth.salir(); ctx.ir('inicio'); };
}
