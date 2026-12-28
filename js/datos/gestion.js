// Tiendas de Pekerón Gestión dentro de la Feria (solo lectura).
// Los datos llegan de /api/gestion (functions/api/gestion.js), que lee el catálogo público de cada tienda conectada.
// Sus publicaciones se mezclan con las de la Feria pero no se pueden editar acá: se manejan desde Gestión.
import { palabras, coincide } from '../lib/util.js';

const VACIO = { tiendas: [], publicaciones: [] };
let prom = null;

export function cargar() {
  if (!prom) {
    prom = fetch('api/gestion', { headers: { accept: 'application/json' } })
      .then((r) => (r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : VACIO))
      .then((d) => {
        const h = hidratar(d);
        const pubs = h.publicaciones.map((p) => ({ ...p, palabras: palabras(p.titulo, p.descripcion, p.subcategoria, p.tiendaNombre) }));
        return { tiendas: h.tiendas, publicaciones: pubs };
      })
      .catch(() => VACIO);
  }
  return prom;
}

// Fase 4.4: /api/gestion manda los datos de cada tienda una sola vez; acá se completan en cada producto.
// (Si un producto ya trae sus datos, como en respuestas viejas guardadas en caché, se respetan.)
export function hidratar(d = {}) {
  const tiendas = d.tiendas || [], porSid = new Map(tiendas.filter((t) => t.sid).map((t) => [t.sid, t]));
  const publicaciones = (d.publicaciones || []).map((p) => {
    const t = porSid.get(p.sid); if (!t || p.tiendaNombre) return p;
    return { origen: 'gestion', uid: 'gestion:' + t.sid, tienda: t.slug, tiendaNombre: t.nombre, vendedorNombre: t.nombre, whatsapp: t.whatsapp,
      provincia: t.provincia, localidad: t.localidad, barrio: '', estado: 'nuevo', disponibilidad: 'disponible', destacada: false, creado: null,
      linkCatalogo: t.linkCatalogo, categoria: t.categoria, ultimas: false, ...p };
  });
  return { ...d, tiendas, publicaciones };
}

export function filtrar(l, f = {}) {
  if (f.uid) return [];
  if (f.soloDestacadas) return [];
  if (f.tienda) l = l.filter((p) => p.tienda === f.tienda);
  if (f.categoria) l = l.filter((p) => p.categoria === f.categoria);
  if (f.sub) l = l.filter((p) => p.subcategoria === f.sub);
  if (f.estado) l = l.filter((p) => p.estado === f.estado);
  if (f.provincia) l = l.filter((p) => p.provincia === f.provincia);
  if (f.localidad) l = l.filter((p) => p.localidad === f.localidad);
  if (f.q) l = l.filter((p) => coincide(p, f.q));
  return l;
}

export function ordenar(l, orden = 'recientes') {
  const c = orden === 'precio-asc' ? (a, b) => a.precio - b.precio
    : orden === 'precio-desc' ? (a, b) => b.precio - a.precio
    : (a, b) => (b.creado || 0) - (a.creado || 0);
  return [...l].sort(c);
}
