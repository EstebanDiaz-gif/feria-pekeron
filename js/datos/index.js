// Elige el backend: Firebase (datos reales) en los dominios publicados de la Feria; en cualquier otro lado
// (la compu de desarrollo, una vista previa) modo prueba local, para no mezclar pruebas con datos reales.
// Encima suma, solo lectura, las tiendas de Pekerón Gestión conectadas a la Feria (datos/gestion.js).
import { firebase as cfgReal, firebasePruebas } from '../config.js';
import { modoDatos } from '../lib/entorno.js';
import { slug as aSlug } from '../lib/util.js';
import * as G from './gestion.js';
import * as L from './guardado-local.js';
import { crearVinculo } from './vinculo.js';
import { crearOfertasGestion } from './ofertas-gestion.js';
import * as DG from './demo-gestion.js';
import { PAGINA } from './limites.js';

let api = null;

// Fase 4.4: producción usa el proyecto real; el entorno de pruebas, SOLO un proyecto de prueba distinto del real.
export let entornoDatos = 'local';
function configElegida() {
  let preferencia;
  try { preferencia = localStorage.getItem('feria.modo'); } catch { /* nada */ }
  const m = modoDatos(location.origin, preferencia);
  if (m === 'real') { entornoDatos = 'real'; return cfgReal; }
  if (m === 'pruebas' && firebasePruebas && firebasePruebas.apiKey && firebasePruebas.projectId
    && firebasePruebas.projectId !== cfgReal.projectId && firebasePruebas.apiKey !== cfgReal.apiKey) { entornoDatos = 'pruebas'; return firebasePruebas; }
  entornoDatos = 'local'; return null;
}

export async function iniciarDatos() {
  let base;
  const cfg = configElegida();
  if (cfg && cfg.apiKey) {
    try {
      base = await import('./firebase.js');
      await base.iniciar(cfg);
    } catch (e) {
      console.error('No se pudo conectar con Firebase', e);
      throw new Error('No se pudo conectar con el servidor. Revisá tu conexión y recargá la página.');
    }
  } else {
    base = await import('./local.js');
    await base.iniciar();
  }
  if (base.modo === 'firebase') G.cargar(); // producción o pruebas (cada una con su propio servidor)
  api = conExtras(base);
  return api;
}

function conExtras(base) {
  // En modo prueba local, solo si se activó el catálogo de ejemplo de Gestión (datos/demo-gestion.js).
  const cargarGestion = () => base.modo === 'firebase' ? G.cargar() : Promise.resolve(DG.catalogo());
  // Productos de las tiendas de Gestión conectadas a esta cuenta (fase 4.3). Memoria corta por cuenta: la consulta
  // de vínculos pasa por el servidor. error = true si no se pudo saber (se ofertan solo publicaciones propias).
  let mios = { uid: '', t: 0, prom: null };
  async function productosGestionMios(forzar) {
    const u = base.auth.actual(); if (!u) return { productos: [], tiendas: [], error: false };
    if (!forzar && mios.uid === u.uid && mios.prom && Date.now() - mios.t < 5 * 60000) return mios.prom;
    const prom = (async () => {
      let vs;
      // Sin la conexión habilitada en el servidor (antes de publicar la fase 4.2) no hay tiendas: no es un error.
      try { vs = (await vinculo.estado()).vinculos || []; } catch (e) { return { productos: [], tiendas: [], error: e.codigo !== 'deshabilitado' }; }
      const sids = new Set(vs.filter((v) => v.estado === 'verificado' && v.vence > Date.now()).map((v) => v.sid));
      if (!sids.size) return { productos: [], tiendas: [], error: false };
      const g = await cargarGestion();
      const productos = g.publicaciones.filter((p) => sids.has(p.sid));
      const tiendas = [...new Map(productos.map((p) => [p.sid, { sid: p.sid, slug: p.tienda, nombre: p.tiendaNombre, localidad: p.localidad }])).values()];
      return { productos, tiendas, error: false };
    })();
    mios = { uid: u.uid, t: Date.now(), prom };
    prom.catch(() => { mios = { uid: '', t: 0, prom: null }; });
    return prom;
  }
  // Al conectar o desconectar una tienda se olvida la memoria de productos de Gestión de la cuenta.
  const v0 = crearVinculo(base);
  const vinculo = Object.fromEntries(Object.entries(v0).map(([k, f]) => [k, typeof f !== 'function' || k === 'estado' ? f
    : async (...a) => { mios = { uid: '', t: 0, prom: null }; return f(...a); }]));
  const quien = () => { const u = base.auth.actual(); return u ? u.uid : 'anon'; };
  const unir = (a, b) => { const v = new Map(); for (const x of [...a, ...b]) if (!v.has(x.id) || v.get(x.id).at < x.at) v.set(x.id, x); return [...v.values()].sort((x, y) => y.at - x.at); };
  return {
    ...base,
    get memoria() { return base.memoria; },

    // ---- Publicaciones y tiendas (propias + Gestión) ----
    async listar(f = {}) {
      const propias = await base.listar(f);
      if (f.uid || f.incluirOcultas || f.soloDestacadas) return propias;
      const g = await cargarGestion();
      let extra = G.filtrar(g.publicaciones, f), mas = !!propias.mas;
      if (f.paginar) {   // fase 4.4: los productos de Gestión también de a páginas (no miles en una pantalla)
        const n = f.pagina || 0, tot = extra.length;
        extra = G.ordenar(extra, f.orden).slice(n * PAGINA, (n + 1) * PAGINA);
        mas = mas || (n + 1) * PAGINA < tot;
      }
      if (!extra.length) return propias;
      const todo = G.ordenar([...propias, ...extra], f.orden);
      const r = f.limite ? todo.slice(0, f.limite) : todo;
      Object.defineProperty(r, 'mas', { value: mas, enumerable: false });
      Object.defineProperty(r, 'cursor', { value: propias.cursor, enumerable: false });
      return r;
    },
    async publicacion(id) {
      if (String(id).startsWith('g-')) return (await cargarGestion()).publicaciones.find((p) => p.id === id) || null;
      return base.publicacion(id);
    },
    // Fase 4.4: varias por id (propias en consultas de a 30; las de Gestión salen del catálogo ya cargado).
    async publicacionesPorId(ids) {
      const g = ids.some((x) => String(x).startsWith('g-')) ? await cargarGestion() : { publicaciones: [] };
      const m = base.publicacionesPorId ? await base.publicacionesPorId(ids.filter((x) => !String(x).startsWith('g-'))) : new Map();
      for (const p of g.publicaciones) if (ids.includes(p.id)) m.set(p.id, p);
      return m;
    },
    // Fotos completas de una publicación (las de Gestión ya vienen como enlaces).
    async fotosDe(p) { return p && (p.origen === 'gestion' || !base.fotosDe) ? (p.fotos || []) : base.fotosDe(p); },
    async tienda(s) {
      const g = (await cargarGestion()).tiendas.find((t) => t.slug === s);
      return g || base.tienda(s);
    },
    async listarTiendas(f = {}) {
      const [propias, g] = await Promise.all([base.listarTiendas(f), cargarGestion()]);
      const ext = g.tiendas.filter((t) => !f.localidad || t.localidad === f.localidad);
      const lista = [...ext, ...propias.filter((t) => !ext.some((e) => e.slug === t.slug))];
      return f.limite ? lista.slice(0, f.limite) : lista;
    },
    async guardarTienda(d) {
      const previa = base.auth.actual() ? await base.tiendaDeUsuario(base.auth.actual().uid) : null;
      if (!previa && (await cargarGestion()).tiendas.some((t) => t.slug === aSlug(d.nombre))) {
        throw new Error('Ese nombre ya lo usa una tienda de Pekeron Gestión. Probá con otro.');
      }
      return base.guardarTienda(d);
    },

    // ---- Comprador ----
    // Sin cuenta: se guarda en este navegador. Con cuenta: en la cuenta (Firebase) o en el perfil de prueba (local).
    async registrarConsulta(p) {
      const g = String(p.id).startsWith('g-');
      if (!g) await base.registrarConsulta(p);
      if (g || !base.auth.actual()) L.poner('consultados.' + quien(), p);
    },
    async consultados() {
      const propios = base.auth.actual() ? await base.consultados() : [];
      return unir(propios, L.lista('consultados.' + quien()));
    },
    async favoritos() {
      return base.auth.actual() ? base.favoritos() : L.lista('favoritos.anon');
    },
    async ponerFavorito(p, si) {
      if (base.auth.actual()) return base.ponerFavorito(p, si);
      if (si) L.poner('favoritos.anon', p); else L.quitar('favoritos.anon', p.id);
    },
    async esFavorito(id) { return (await this.favoritos()).some((x) => x.id === id); },
    // ---- Conexión con Pekeron Gestión (fase 4.2) ----
    vinculo,
    // ---- Ofertas con productos de Gestión (fase 4.3) ----
    ofertasGestion: crearOfertasGestion(base, cargarGestion),
    productosGestionMios,
    registrarVisto(p) { L.poner('vistos', p); },
    vistos() { return L.lista('vistos'); },
  };
}

export const datos = () => api;
