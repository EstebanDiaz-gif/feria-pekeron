// Lógica compartida por Firestore y la demostración local. Sin IA ni servicios de pago.
import { CATEGORIAS, PROVINCIAS } from './catalogo.js';
import { normalizar, palabras } from '../lib/util.js';

export const DIA = 86400000;
export const MAX_OFERTAS = 30;
export const MAX_OPORTUNIDADES = 20;
const stop = new Set(['necesito', 'busco', 'quiero', 'comprar', 'para', 'hoy', 'una', 'uno', 'unos', 'unas', 'de', 'del', 'con', 'el', 'la', 'los', 'las']);

const texto = (v) => String(v ?? '').trim();
export const canal = (p) => [p.provincia, p.localidad, p.categoria].map(normalizar).join('|');
export function validarSolicitud(d) {
  const titulo = texto(d.titulo), detalle = texto(d.detalle), provincia = texto(d.provincia), localidad = texto(d.localidad);
  const categoria = texto(d.categoria), talle = texto(d.talle), presupuesto = Number(d.presupuesto || 0);
  if (titulo.length < 3 || titulo.length > 100) throw new Error('Escribí un producto de entre 3 y 100 caracteres.');
  if (detalle.length > 400 || talle.length > 20) throw new Error('La descripción o el talle son demasiado largos.');
  if (!PROVINCIAS.includes(provincia) || !localidad || localidad.length > 60) throw new Error('Elegí tu provincia y localidad.');
  if (!CATEGORIAS.some((c) => c.id === categoria)) throw new Error('Elegí una categoría.');
  if (!Number.isSafeInteger(presupuesto) || presupuesto < 0 || presupuesto > 1000000000) throw new Error('El presupuesto debe estar entre $0 y $1.000.000.000.');
  const s = { titulo, detalle, provincia, localidad, categoria, talle, presupuesto, paraHoy: d.paraHoy === true };
  return { ...s, canal: canal(s) };
}

export const ms = (t) => typeof t === 'number' ? t : (t?.toMillis?.() || 0);
export const vigente = (s, ahora = Date.now()) => !!s && s.estado === 'abierta' && ms(s.creado) > 0 && ahora - ms(s.creado) < (s.paraHoy ? DIA : 7 * DIA);
export const fecha = (s) => ms(s.creado);
export function compatible(p, s, { precio = true, textoBusqueda = true } = {}) {
  if (!p || !s || p.disponibilidad !== 'disponible' || canal(p) !== canal(s)) return false;
  if (p.stock != null && Number(p.stock) <= 0) return false;
  if (s.talle && !(p.variantes?.talles || []).some(t => normalizar(t) === normalizar(s.talle))) return false;
  if (precio && s.presupuesto && Number(p.precio) > s.presupuesto) return false;
  if (!textoBusqueda) return true;
  const q = palabras(s.titulo).filter(w => !stop.has(w) && w.length >= 2);
  const candidatos = palabras(p.titulo, p.descripcion, p.subcategoria, ...(p.variantes?.colores || []), ...(p.variantes?.talles || []));
  return q.length > 0 && q.every(w => candidatos.some(c => c === w || (w.length >= 3 && c.length >= 3 && (c.startsWith(w) || w.startsWith(c)))));
}

export function validarOferta(d, solicitud, producto) {
  if (!vigente(solicitud)) throw new Error('Esta solicitud ya no está abierta.');
  if (!compatible(producto, solicitud, { precio: false, textoBusqueda: false })) throw new Error('El producto debe estar disponible en esa zona, categoría y talle.');
  const precio = Number(d.precio), mensaje = texto(d.mensaje);
  if (!Number.isSafeInteger(precio) || precio <= 0 || precio > 1000000000) throw new Error('Ingresá un precio válido.');
  if (solicitud.presupuesto && precio > solicitud.presupuesto) throw new Error('El precio supera el presupuesto del comprador.');
  if (mensaje.length > 300) throw new Error('El mensaje admite hasta 300 caracteres.');
  return { version: solicitud.version, producto: producto.id, precio, mensaje };
}

// Un máximo acotado de canales por consulta automática (la sección Oportunidades permite todos).
// gestion: true incluye productos de Pekeron Gestión (solo los de tiendas conectadas a la cuenta, fase 4.3).
export function canalesDeProductos(productos, max = 4, { gestion = false } = {}) {
  const grupos = new Map();
  for (const p of productos) {
    if (p.disponibilidad !== 'disponible' || !p.provincia || !p.localidad || !p.categoria || (p.origen === 'gestion' && !gestion)) continue;
    const k = canal(p);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(p);
  }
  return [...grupos].slice(0, max).map(([k, productos]) => ({ canal: k, productos }));
}
