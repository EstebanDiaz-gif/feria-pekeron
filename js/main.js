// Arranque y navegación de Feria Pekerón.
// Rutas por "hash" simple (#inicio, #producto-abc123): funcionan en cualquier hosting estático, sin servidor.
import { iniciarDatos } from './datos/index.js';
import { zonaInicial } from './config.js';
import { $, toast } from './lib/dom.js';
import { esc } from './lib/util.js';
import { ico } from './lib/iconos.js';
import { abrirInstalar, revisarInstalacion } from './lib/instalar.js';
import { elegirZona } from './vistas/zona.js';
import { fijarBusqueda } from './vistas/buscar.js';
import { mostrarAnuncio } from './lib/anuncio.js';
import * as Fund from './lib/fundadores.js';
import * as Campana from './lib/campana.js';
import { enPantalla } from './vistas/componentes.js';

const RUTAS = {
  inicio: () => import('./vistas/inicio.js'),
  solicitar: () => import('./vistas/solicitudes.js'),
  oportunidades: () => import('./vistas/solicitudes.js'),
  notificaciones: () => import('./vistas/notificaciones.js'),
  categorias: () => import('./vistas/categorias.js'),
  buscar: () => import('./vistas/buscar.js'),
  categoria: () => import('./vistas/buscar.js'),
  producto: () => import('./vistas/producto.js'),
  tiendas: () => import('./vistas/tiendas.js'),
  tienda: () => import('./vistas/tienda.js'),
  ingresar: () => import('./vistas/cuenta.js'),
  registrarse: () => import('./vistas/cuenta.js'),
  entrar: () => import('./vistas/cuenta.js'),
  'registro-particular': () => import('./vistas/cuenta.js'),
  'registro-comercio': () => import('./vistas/cuenta.js'),
  descargar: () => import('./vistas/descargar.js'),
  cuenta: () => import('./vistas/mi-cuenta.js'),
  consultados: () => import('./vistas/compras.js'),
  favoritos: () => import('./vistas/compras.js'),
  vistos: () => import('./vistas/compras.js'),
  panel: () => import('./vistas/panel.js'),
  'mis-productos': () => import('./vistas/panel.js'),
  publicar: () => import('./vistas/publicar.js'),
  editar: () => import('./vistas/publicar.js'),
  'mi-tienda': () => import('./vistas/mi-tienda.js'),
  perfil: () => import('./vistas/perfil.js'),
};
const CON_PARAM = ['producto', 'tienda', 'editar', 'categoria'];
const PRIVADAS = ['panel', 'mis-productos', 'publicar', 'editar', 'mi-tienda', 'perfil', 'solicitar', 'oportunidades'];

function leerRuta() {
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || 'inicio';
  if (RUTAS[h] && !CON_PARAM.includes(h)) return { nombre: h, param: '' };
  for (const r of CON_PARAM) if (h.startsWith(r + '-')) return { nombre: r, param: h.slice(r.length + 1) };
  return { nombre: 'inicio', param: '' };
}

// ---- Zona elegida por el comprador (comodidad de este navegador) ----
function leerZona() {
  try { const z = JSON.parse(localStorage.getItem('feria.zona') || 'null'); if (z && z.provincia) return z; } catch { /* nada */ }
  return { ...zonaInicial };
}
function guardarZona(z) { try { localStorage.setItem('feria.zona', JSON.stringify(z)); } catch { /* nada */ } }

const ctx = {
  d: null,
  zona: leerZona(),
  get usuario() { return ctx.d.auth.actual(); },
  ir(h) { if (location.hash === '#' + h) mostrar(); else location.hash = h; },
  refrescar() { mostrar(); },
  async cambiarZona() {
    const z = await elegirZona(ctx.zona);
    if (z) { ctx.zona = z; guardarZona(z); pintarCabecera(); ctx.actualizarCampana(ctx.campana); mostrar(); }
  },
  volverA: '',
  despuesDeCuenta: '',
  campana: 0,
  actualizarCampana(n) {
    ctx.campana = n;
    const b = document.querySelector('[data-campana]');
    if (!b) return;
    b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n);
    b.parentElement.setAttribute('aria-label', n ? `Notificaciones, ${n} nuevas` : 'Notificaciones');
  },
  // Cuenta lo nuevo para la campanita. Usa lo guardado si es reciente (lib/campana.js) y descarta la
  // respuesta si en el medio cambió la cuenta.
  async contarNotificaciones({ forzar = false } = {}) {
    const uid = ctx.usuario ? ctx.usuario.uid : null;
    try {
      const N = await import('./datos/notificaciones.js');
      const datos = await Campana.obtener(ctx, { forzar });
      if ((ctx.usuario ? ctx.usuario.uid : null) !== uid) return;
      ctx.actualizarCampana(N.contarNuevas(datos, N.ultimaVista(uid)));
    } catch (e) { if (!Campana.esObsoleto(e)) console.warn('campana', e.message || e); }
  },
  // Después de una acción propia (publicar o cerrar una solicitud, mandar una oferta).
  avisarActividad() { Campana.invalidar(); ctx.contarNotificaciones({ forzar: true }); },
};

function pintarCabecera() {
  const lugar = esc(ctx.zona.localidad || ctx.zona.provincia || 'Todo el país');
  $('#top').innerHTML = `<div class="top-in">
    <div class="top-fila">
      <a class="marca" href="#inicio" aria-label="Feria Pekerón, inicio"><img src="icons/icon-192.png" alt="" width="38" height="38"></a>
      <a class="marca-nombre" href="#inicio" aria-hidden="true" tabindex="-1"><span>Feria</span> <b>Pekerón</b></a>
      <nav class="top-links" aria-label="Secciones">
        <a href="#categorias">Categorías</a><a href="#solicitar">Solicitar</a><a href="#tiendas">Tiendas</a><a href="#publicar">Vender</a><a href="#cuenta">Mi cuenta</a>
      </nav>
      <a class="btn-ico campana" href="#notificaciones" aria-label="Notificaciones">${ico('campana')}<span class="campana-num" data-campana hidden></span></a>
    </div>
    <form class="top-buscar" role="search" data-top-buscar>
      ${ico('buscar')}<input type="search" name="q" placeholder="Buscar productos, tiendas o servicios" aria-label="Buscar productos, tiendas o servicios" autocomplete="off" enterkeyhint="search">
    </form>
    <div class="zona-fila">
      <button class="zona" data-zona>${ico('ubicacion')}<span>${lugar}</span>${ico('abajo', 'zona-flecha')}</button>
      <button class="zona-pill" data-zona>${ico('ubicacion')} Cambiar zona</button>
    </div>
  </div>`;
  $('#top').querySelectorAll('[data-zona]').forEach((b) => b.onclick = () => ctx.cambiarZona());
  $('#top [data-top-buscar]').onsubmit = (e) => {
    e.preventDefault();
    const q = String(new FormData(e.target).get('q') || '').trim();
    e.target.q.blur();
    fijarBusqueda({ q });
    ctx.ir('buscar');
  };
}

// ---- Corazón de favoritos en las tarjetas ----
let favIds = null;
async function cargarFavs() { try { favIds = new Set((await ctx.d.favoritos()).map((x) => String(x.id))); } catch { favIds = new Set(); } return favIds; }
async function pintarFavs(root) {
  const bs = root.querySelectorAll('[data-fav-card]'); if (!bs.length) return;
  const ids = favIds || await cargarFavs();
  bs.forEach((b) => marcarFav(b, ids.has(b.dataset.favCard)));
}
function marcarFav(b, si) { b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); b.setAttribute('aria-label', si ? 'Quitar de favoritos' : 'Guardar en favoritos'); }
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('[data-fav-card]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.favCard, p = enPantalla.get(id); if (!p) return;
  const si = b.getAttribute('aria-pressed') !== 'true';
  const todos = document.querySelectorAll(`[data-fav-card="${CSS.escape(id)}"]`);
  todos.forEach((x) => marcarFav(x, si));
  try { await ctx.d.ponerFavorito(p, si); (favIds || (favIds = new Set()))[si ? 'add' : 'delete'](id); toast(si ? 'Guardado en favoritos.' : 'Quitado de favoritos.'); }
  catch (er) { todos.forEach((x) => marcarFav(x, !si)); toast(er.message, 'error'); }
}, true);

function pintarTabbar(activa) {
  const it = [
    ['inicio', 'Inicio', 'casa'], ['categorias', 'Categorías', 'grilla'], ['publicar', 'Vender', 'mas'],
    ['tiendas', 'Tiendas', 'tienda'], ['cuenta', 'Mi cuenta', 'usuario'],
  ];
  const grupo = { categoria: 'categorias', buscar: 'categorias', tienda: 'tiendas' };
  const cuenta = ['panel', 'mis-productos', 'editar', 'mi-tienda', 'perfil', 'ingresar', 'registrarse', 'entrar', 'registro-particular', 'registro-comercio', 'consultados', 'favoritos', 'vistos', 'solicitar', 'oportunidades'];
  const a = cuenta.includes(activa) ? 'cuenta' : grupo[activa] || activa;
  $('#tabbar').innerHTML = it.map(([h, t, i]) => {
    const on = a === h;
    return `<a href="#${h}" class="${h === 'publicar' ? 'tab-vender ' : ''}${on ? 'activa' : ''}" ${on ? 'aria-current="page"' : ''}>
      <span class="tab-ico">${ico(i)}</span><span>${t}</span></a>`;
  }).join('');
}

let turno = 0;
async function mostrar() {
  const n = ++turno;
  let { nombre, param } = leerRuta();
  if (PRIVADAS.includes(nombre) && !ctx.usuario) {
    ctx.volverA = location.hash.replace(/^#/, '');
    nombre = 'entrar'; param = '';
  } else if (PRIVADAS.includes(nombre) && ctx.usuario.incompleto) {
    // Entró con Google y todavía no completó su perfil (tipo, WhatsApp y zona).
    ctx.volverA = location.hash.replace(/^#/, '');
    nombre = 'registrarse'; param = '';
  }
  pintarTabbar(nombre);
  document.body.classList.toggle('vista-limpia', nombre === 'entrar');
  const root = $('#app');
  try {
    const m = await RUTAS[nombre]();
    if (n !== turno) return;
    root.innerHTML = '<div class="cargando">Cargando…</div>';
    await m.vista(root, { nombre, param }, ctx);
    if (n !== turno) return;
    pintarFavs(root);
    window.scrollTo(0, 0);
    root.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    if (n === turno) root.innerHTML = `<div class="vacio"><strong>No se pudo abrir esta pantalla</strong><p>${esc(e.message)}</p><a class="btn btn-pri" href="#inicio">Ir al inicio</a></div>`;
  }
}

function avisoModo() {
  const a = $('#aviso-modo');
  if (ctx.d.modo === 'local') {
    a.innerHTML = ctx.d.memoria
      ? `${ico('info')}<span><b>Modo prueba:</b> este navegador no permite guardar datos, así que lo que cargues se borra al recargar la página.</span>`
      : `${ico('info')}<span><b>Modo prueba:</b> lo que publiques se guarda solo en este navegador. Nadie más lo ve todavía.</span>`;
    a.hidden = false;
  }
}

async function arrancar() {
  try {
    ctx.d = await iniciarDatos();
  } catch (e) {
    $('#app').innerHTML = `<div class="vacio"><strong>No se pudo iniciar la Feria</strong><p>${esc(e.message)}</p></div>`;
    return;
  }
  avisoModo();
  pintarCabecera();
  revisarInstalacion();
  ctx.d.auth.alCambiar(() => { favIds = null; Campana.limpiar(); ctx.actualizarCampana(0); Fund.reclamar(ctx); pintarCabecera(); ctx.contarNotificaciones(); });
  window.addEventListener('hashchange', mostrar);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-instalar]') && !e.target.closest('#top')) abrirInstalar(); });
  mostrar();
  // Vendedores Fundadores: se cargan aparte (no frenan la primera pantalla); si hay alguno, se repinta
  // la pantalla actual para que aparezcan las insignias.
  Fund.cargar(ctx.d).then((m) => {
    const { nombre } = leerRuta();
    if (m.size && ['inicio', 'buscar', 'categoria', 'producto', 'tienda'].includes(nombre)) mostrar();
    window.dispatchEvent(new Event('fundadores'));
    Fund.reclamar(ctx);
  });
  // Viene del QR de "Descargá la app" (feria.pekeronapp.com/?app): se ofrece instalar en vez del anuncio.
  const qs = new URLSearchParams(location.search);
  const desdeQR = qs.has('app') || qs.has('v');
  if (desdeQR) {
    // ?v (campaña de vendedores) abre la pantalla de descarga; ?app, el cartel de instalar sobre el inicio.
    const destino = qs.has('v') && !location.hash ? '#descargar' : location.hash;
    history.replaceState(null, '', location.pathname + destino);
    if (qs.has('v')) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else setTimeout(() => { if (!document.body.classList.contains('app-instalada')) abrirInstalar(); }, 1500);
  } else setTimeout(() => mostrarAnuncio(ctx), 900);
  setTimeout(() => ctx.contarNotificaciones(), 2500);
  // Campanita: al abrir, cada 10 min con la app visible y al volver a la app (por ejemplo desde WhatsApp).
  // Si lo guardado es reciente no se lee nada; en segundo plano no se consulta.
  setInterval(() => { if (!document.hidden && ctx.usuario) ctx.contarNotificaciones(); }, 10 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx.usuario) ctx.contarNotificaciones(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* vista previa o navegador sin soporte */ });
  }
}

window.addEventListener('unhandledrejection', (e) => { toast((e.reason && e.reason.message) || 'Ocurrió un error', 'error'); });
arrancar();
