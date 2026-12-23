// Página pública de una tienda: portada, perfil, datos de contacto y catálogo.
import { esc, srcSeguro, waLink } from '../lib/util.js';
import { protegerWhatsApp } from '../lib/acceso.js';
import { insignia } from '../lib/fundadores.js';
import { ico } from '../lib/iconos.js';
import { toast } from '../lib/dom.js';
import { avatar, grilla, vacio, atras } from './componentes.js';

export async function vista(root, r, ctx) {
  const t = await ctx.d.tienda(r.param);
  if (!t) { root.innerHTML = vacio('No encontramos esta tienda', 'Revisá que el link esté bien escrito.', '<a class="btn btn-pri" href="#tiendas">Ver tiendas</a>'); return; }
  const prods = await ctx.d.listar({ tienda: t.slug });
  const mia = ctx.usuario && ctx.usuario.uid === t.uid;
  const portada = srcSeguro(t.portada);
  // Sin portada cargada: se arma con las fotos de sus productos (datos reales de la tienda).
  const mosaico = prods.map((p) => srcSeguro(p.fotos && p.fotos[0])).filter(Boolean).slice(0, 3);
  const url = location.href.split('#')[0] + '#tienda-' + t.slug;
  const wa = waLink(t.whatsapp, `Hola ${t.nombre}! Vi tu tienda en Pekeron.`);
  const ig = String(t.instagram || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, '');
  const lugar = [t.direccion, t.localidad, t.provincia].filter(Boolean).join(', ');

  root.innerHTML = `
    <div class="barra-vista"><button class="btn-ico" data-atras aria-label="Volver">${ico('atras')}</button><h1>${esc(t.nombre)}</h1>
      <div class="barra-acc"><button class="btn-ico" data-link aria-label="Compartir tienda">${ico('compartir')}</button></div></div>
    ${portada ? `<div class="tienda-portada"><img src="${portada}" alt=""></div>`
      : mosaico.length ? `<div class="tienda-portada mosaico n${mosaico.length}" aria-hidden="true">${mosaico.map((f) => `<img src="${f}" alt="">`).join('')}</div>`
      : '<div class="tienda-portada"></div>'}
    <div class="tienda-cab">
      ${avatar(t, 'avatar-xl')}
      <h2 class="tienda-nombre">${esc(t.nombre)}</h2>
      ${insignia(t.uid)}
      ${lugar ? `<p class="txt-sec">${ico('ubicacion')} ${esc(lugar)}</p>` : ''}
      ${t.descripcion ? `<p class="tienda-desc">${esc(t.descripcion)}</p>` : ''}
      ${t.origen === 'gestion' ? `<span class="chip-tipo">${ico('check')} Usa Pekeron Gestión</span>` : ''}
      <div class="fila-btns">
        ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" target="_blank" rel="noopener">${ico('chat')} Consultar</a>` : ''}
        ${t.origen === 'gestion' && /^https:\/\/pekeronapp\.com\//.test(t.linkCatalogo || '') ? `<a class="btn btn-sec" href="${esc(t.linkCatalogo)}" target="_blank" rel="noopener">${ico('tienda')} Catálogo y pedidos</a>` : ''}
        ${ig ? `<a class="btn btn-sec" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">${ico('instagram')} Instagram</a>` : ''}
      </div>
      ${mia ? `<p class="nota">${ico('info')}<span>Es tu tienda. <a href="#mi-tienda">Editar datos</a> · <a href="#publicar">Publicar producto</a></span></p>` : ''}
    </div>
    <section class="seccion"><div class="seccion-cab"><h2>Catálogo</h2><span class="txt-sec">${prods.length} ${prods.length === 1 ? 'producto' : 'productos'}</span></div>
      ${prods.length ? grilla(prods, { mostrarTienda: false }) : vacio('Esta tienda todavía no publicó productos', mia ? 'Publicá tu primer producto y aparece acá.' : 'Volvé a mirar en unos días.', mia ? '<a class="btn btn-pri" href="#publicar">Publicar</a>' : '', 'tienda')}
    </section>`;

  protegerWhatsApp(root, ctx, { vendedor: t.nombre });
  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'tiendas');
  root.querySelector('[data-link]').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: t.nombre, text: `${t.nombre} en Pekeron`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link de la tienda copiado.'); }
    catch { toast('No se pudo copiar en este navegador.', 'error'); }
  };
}
