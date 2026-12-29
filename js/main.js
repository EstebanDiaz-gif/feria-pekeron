// Arranque y navegación de Feria Pekerón.
// Rutas por "hash" simple (#inicio, #producto-abc123): funcionan en cualquier hosting estático, sin servidor.
import { iniciarDatos } from './datos/index.js';
import { zonaInicial } from './config.js';
import { $, toast, hoja, ocultarToastViejo } from './lib/dom.js';
import { esc } from './lib/util.js';
import { ico } from './lib/iconos.js';
import { abrirInstalar, revisarInstalacion } from './lib/instalar.js';
import { elegirZona } from './vistas/zona.js';
import { fijarBusqueda } from './vistas/buscar.js';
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
  admin: () => import('./vistas/admin.js'),
  legal: () => import('./vistas/legal.js'),
};
const CON_PARAM = ['producto', 'tienda', 'editar', 'categoria', 'legal'];
const PRIVADAS = ['admin', 'panel', 'mis-productos', 'publicar', 'editar', 'mi-tienda', 'perfil', 'solicitar', 'oportunidades'];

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
  // El número de avisos nuevos aparece en la campana, en "Actividad" de la barra y en el menú de escritorio.
  actualizarCampana(n) {
    ctx.campana = n;
    document.querySelectorAll('[data-campana]').forEach((b) => {
      b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n);
      const el = b.closest('a, button');
      if (el) el.setAttribute('aria-label', n ? `Actividad, ${n} ${n === 1 ? 'aviso nuevo' : 'avisos nuevos'}` : 'Actividad');
    });
  },
  abrirPublicar,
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

// Cabecera: marca, zona elegida a mano y buscador. En el celular solo se ve en el inicio (las demás
// pantallas tienen su propia barra con "volver"); al bajar queda fijo solo el buscador.
// En la compu suma el menú de secciones (no hay barra inferior).
const SECCIONES = [
  ['inicio', 'Inicio', 'casa'], ['buscar', 'Explorar', 'buscar'], ['tiendas', 'Tiendas', 'tienda'],
  ['solicitar', 'Pedir algo', 'megafono'], ['notificaciones', 'Actividad', 'campana'], ['cuenta', 'Cuenta', 'usuario'],
];
function pintarCabecera() {
  const lugar = esc(ctx.zona.localidad || ctx.zona.provincia || 'Todo el país');
  $('#top').innerHTML = `<div class="top-in">
      <a class="marca-logo" href="#inicio" aria-label="Pekeron, ir al inicio"><img class="marca-img" src="icons/logo-pekeron-azul.png" alt="" width="122" height="30"></a>
      <div class="top-acc">
        <nav class="top-links" aria-label="Secciones">
          ${SECCIONES.map(([h, t, i]) => `<a href="#${h}" data-sec="${h}">${h === 'notificaciones' ? `<span class="tab-ico">${ico(i)}<span class="num-aviso" data-campana hidden></span></span>` : ''}${t}</a>`).join('')}
          <button type="button" class="btn-publicar" data-publicar>${ico('mas')} Publicar</button>
        </nav>
        <a class="btn-ico campana" href="#notificaciones" aria-label="Actividad">${ico('campana')}<span class="num-aviso" data-campana hidden></span></a>
      </div>
      <button class="zona" type="button" data-zona aria-label="Zona: ${lugar}. Cambiar zona">${ico('ubicacion')}<span>${lugar}</span>${ico('abajo', 'zona-flecha')}</button>
      <form class="top-buscar" role="search" data-top-buscar>
        ${ico('buscar')}<input type="search" name="q" placeholder="¿Qué estás buscando?" aria-label="¿Qué estás buscando?" autocomplete="off" enterkeyhint="search">
      </form>
  </div>`;
  $('#top [data-zona]').onclick = () => ctx.cambiarZona();
  $('#top [data-publicar]').onclick = abrirPublicar;
  $('#top [data-top-buscar]').onsubmit = (e) => {
    e.preventDefault();
    const q = String(new FormData(e.target).get('q') || '').trim();
    e.target.q.blur();
    fijarBusqueda({ q });
    ctx.ir('buscar');
  };
  ctx.actualizarCampana(ctx.campana);
  medirCabecera();
}
// Cuánto sube la cabecera hasta dejar fijo solo el buscador, y su alto (para las barras fijas en la compu).
function medirCabecera() {
  const top = $('#top'), f = top.querySelector('.top-buscar');
  if (!f || !top.offsetHeight) return;
  top.style.setProperty('--top-colapso', Math.max(0, f.offsetTop - 8) + 'px');
  document.documentElement.style.setProperty('--alto-top', top.offsetHeight + 'px');
}
window.addEventListener('resize', medirCabecera);

// "Publicar" abre dos caminos: vender algo o pedir lo que necesitás.
function abrirPublicar() {
  const { el, cerrar } = hoja(`
    <a class="hoja-opcion" href="#publicar">${ico('etiqueta')}<span><strong>Vender un producto</strong><small>Publicalo gratis y sin comisiones. Te escriben directo.</small></span>${ico('derecha', 'chev')}</a>
    <a class="hoja-opcion sol-op" href="#solicitar">${ico('megafono')}<span><strong>Pedir algo</strong><small>Contá qué buscás y recibí ofertas de comercios de tu zona.</small></span>${ico('derecha', 'chev')}</a>`,
  { titulo: '¿Qué querés publicar?' });
  el.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => cerrar()));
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

// Barra inferior: Inicio / Buscar / Publicar / Actividad / Cuenta.
const GRUPO = {
  inicio: 'inicio', buscar: 'buscar', categoria: 'buscar', categorias: 'buscar', tiendas: 'buscar', tienda: 'buscar', producto: 'buscar',
  publicar: 'publicar', editar: 'publicar', solicitar: 'publicar', notificaciones: 'notificaciones',
};
const SIN_TABBAR = ['producto', 'publicar', 'editar', 'solicitar', 'mi-tienda', 'perfil', 'ingresar', 'registrarse', 'entrar', 'registro-particular', 'registro-comercio', 'descargar'];
function pintarTabbar(activa) {
  const a = GRUPO[activa] || 'cuenta';
  const it = [['inicio', 'Inicio', 'casa'], ['buscar', 'Buscar', 'buscar'], ['publicar', 'Publicar', 'publicar'], ['notificaciones', 'Actividad', 'campana'], ['cuenta', 'Cuenta', 'usuario']];
  $('#tabbar').innerHTML = it.map(([h, t, i]) => {
    const cur = a === h ? 'aria-current="page"' : '';
    if (h === 'publicar') return `<button type="button" class="tab-item tab-publicar" data-publicar ${cur} aria-haspopup="dialog"><span class="tab-ico">${ico(i)}</span><span>${t}</span></button>`;
    return `<a href="#${h}" class="tab-item" ${cur}><span class="tab-ico">${ico(i)}${h === 'notificaciones' ? '<span class="num-aviso" data-campana hidden></span>' : ''}</span><span>${t}</span></a>`;
  }).join('');
  $('#tabbar [data-publicar]').onclick = abrirPublicar;
  document.querySelectorAll('#top [data-sec]').forEach((x) => {
    const sec = ['tiendas', 'tienda'].includes(activa) ? 'tiendas' : activa === 'solicitar' ? 'solicitar' : a;
    const on = x.dataset.sec === sec;
    if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
  ctx.actualizarCampana(ctx.campana);
}

let turno = 0;
async function mostrar() {
  const n = ++turno;
  let { nombre, param } = leerRuta();
  const rutaAntes = document.body.dataset.ruta;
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
  document.body.classList.toggle('cab-oculta', nombre !== 'inicio');
  document.body.dataset.ruta = nombre;
  if (rutaAntes && rutaAntes !== nombre) ocultarToastViejo();
  document.body.classList.toggle('sin-tabbar', SIN_TABBAR.includes(nombre));
  if (nombre === 'inicio') requestAnimationFrame(medirCabecera);
  const root = $('#app');
  try {
    const m = await RUTAS[nombre]();
    if (n !== turno) return;
    root.innerHTML = '<div class="cargando">Cargando…</div>';
    root.style.paddingBottom = '';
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

async function avisoModo() {
  const a = $('#aviso-modo');
  // Fase 4.4: en el entorno de pruebas se avisa siempre (datos de prueba, nunca reales).
  const D = await import('./datos/index.js');
  if (D.entornoDatos === 'pruebas') { a.innerHTML = `${ico('info')}<span><b>Entorno de pruebas:</b> cuentas y datos de prueba, separados de Pekeron real.</span>`; a.hidden = false; return; }
  if (ctx.d.modo !== 'local') return;
  a.innerHTML = ctx.d.memoria
    ? `${ico('info')}<span><b>Modo prueba:</b> este navegador no permite guardar datos, así que lo que cargues se borra al recargar la página.</span>`
    : `${ico('info')}<span><b>Modo prueba:</b> lo que publiques se guarda solo en este navegador.</span>`;
  a.hidden = false;
  // Catálogo de demostración (fotos reales, solo en este navegador) para evaluar el diseño.
  const Demo = await import('./datos/demo.js');
  if (Demo.yaCargada() || ctx.d.memoria) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'aviso-btn'; b.textContent = 'Cargar productos de demostración';
  a.append(b);
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Cargando…';
    ctx.cargandoDemo = true;
    try { const n = await Demo.cargarDemo(ctx.d); b.remove(); toast(`Listo: ${n} productos de demostración en 5 tiendas.`); }
    catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Cargar productos de demostración'; }
    finally { ctx.cargandoDemo = false; Campana.limpiar(); pintarCabecera(); mostrar(); }
  };
}

async function arrancar() {
  try {
    ctx.d = await iniciarDatos();
  } catch (e) {
    $('#app').innerHTML = `<div class="vacio"><strong>No se pudo iniciar Pekeron</strong><p>${esc(e.message)}</p></div>`;
    return;
  }
  avisoModo();
  pintarCabecera();
  revisarInstalacion();
  ctx.d.auth.alCambiar(() => {
    if (ctx.cargandoDemo) return; // la carga de demostración cambia de perfil varias veces: sin efectos
    favIds = null; Campana.limpiar(); ctx.actualizarCampana(0); Fund.reclamar(ctx); pintarCabecera(); ctx.contarNotificaciones();
  });
  // Profundidad de navegación dentro de la app: "volver" usa el historial solo si hay a dónde volver adentro.
  let prof = (history.state && history.state.pk) || 0;
  if (!history.state) history.replaceState({ pk: 0 }, '');
  window.addEventListener('hashchange', () => {
    if (history.state && typeof history.state.pk === 'number') prof = history.state.pk;
    else history.replaceState({ pk: ++prof }, '');
    mostrar();
  });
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
  }
  // Ya no se muestra un anuncio al abrir: las novedades de Pekeron quedan en Actividad.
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
