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
    <span class="avatar" aria-hidden="true">${esc(((u && u.nombre) || 'P').charAt(0).toUpperCase())}</span>
    <div>${u ? `<h2 class="tienda-nombre" style="font-size:22px">Hola, ${esc(u.nombre.split(' ')[0] || 'vecino')}</h2>${insignia(u.uid)}<p>${u.tipo === 'comercio' ? 'Comercio' : 'Particular'}${u.localidad ? ' · ' + esc(u.localidad) : ''}</p>`
      : '<h2 class="tienda-nombre" style="font-size:22px">Tu cuenta</h2><p>Podés explorar sin cuenta. Ingresá para vender, pedir y guardar favoritos.</p>'}</div>
  </div>
  ${u ? '' : `<div class="pad fila-btns" style="margin-top:4px"><a class="btn btn-pri" href="#ingresar">Ingresar</a><a class="btn btn-sec" href="#registrarse">Crear cuenta gratis</a></div>`}

  <nav class="accesos" aria-label="Lo que miraste">
    <a href="#favoritos"><span class="acc-ico">${ico('corazon')}${badge(favs.length)}</span>Favoritos</a>
    <a href="#consultados"><span class="acc-ico">${ico('chat')}${badge(cons.length)}</span>Consultados</a>
    <a href="#vistos"><span class="acc-ico">${ico('historial')}${badge(vistos.length)}</span>Vistos</a>
  </nav>

  <h2 class="grupo-tit">Comprar</h2>
  <div class="menu-lista">${fila('#solicitar', 'megafono', 'Lo que necesito', 'Tus pedidos y las ofertas que recibiste')}</div>

  <h2 class="grupo-tit">Vender</h2>
  <div class="menu-lista">
    ${u ? fila('#panel', 'tienda', 'Mi negocio', 'Oportunidades, consultas y tus publicaciones')
      + fila('#oportunidades', 'bandeja', 'Oportunidades de venta', 'Compradores que buscan lo que vendés')
      + fila('#mis-productos', 'caja', 'Mis publicaciones', 'Editar, pausar o marcar vendido')
      + fila('#mi-tienda', 'panel', 'Mi tienda', 'Tu página con todos tus productos')
      : fila('#publicar', 'etiqueta', 'Vender un producto', 'Publicar es gratis y sin comisiones')}
  </div>

  <h2 class="grupo-tit">Preferencias</h2>
  <div class="menu-lista">
    ${u ? fila('#perfil', 'usuario', 'Perfil', 'Nombre, WhatsApp y ubicación') : ''}
    <button type="button" data-zona><span class="mp-ico">${ico('ubicacion')}</span><span><strong>Zona</strong><small>${esc(zona)}</small></span>${ico('derecha', 'chev')}</button>
    <button type="button" data-instalar><span class="mp-ico">${ico('descargar')}</span><span><strong>Instalar Pekeron</strong><small>Opcional: también funciona desde el navegador</small></span>${ico('derecha', 'chev')}</button>
    <button type="button" data-ayuda><span class="mp-ico">${ico('ayuda')}</span><span><strong>Cómo funciona</strong><small>Comprar, pedir y vender en Pekeron</small></span>${ico('derecha', 'chev')}</button>
    ${u ? `<button type="button" data-salir><span class="mp-ico">${ico('salir')}</span><span><strong>Salir</strong><small>${ctx.d.modo === 'local' ? 'El perfil de prueba queda guardado en este navegador' : 'Cerrar sesión en este dispositivo'}</small></span></button>` : ''}
  </div>

  <a class="gestion-card" href="${esc(linkGestion)}" rel="noopener">
    <strong>¿Tenés un negocio?</strong><span>Pekeron Gestión (opcional) te ayuda con stock, ventas y caja, y tus productos aparecen acá.</span></a>
  <div style="height:24px"></div>`;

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
