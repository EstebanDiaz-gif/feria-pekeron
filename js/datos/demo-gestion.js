// Solo modo prueba local: tiendas de Pekeron Gestión de ejemplo, para probar las ofertas con productos de Gestión
// (fase 4.3) sin tocar Gestión ni el servidor. Se activan con localStorage 'feria.demoGestion' = '1'.
// Coinciden con los vínculos que simula datos/vinculo.js: conectar "urbana" da el sid 'prueba-urbana'.
// 'feria.demoGestion.ocultos' = lista de ids públicos que "Gestión dejó de publicar" (oculto, sin stock o borrado).
import { palabras } from '../lib/util.js';

const lee = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || d); } catch { return JSON.parse(d); } };
export const activo = () => { try { return localStorage.getItem('feria.demoGestion') === '1'; } catch { return false; } };

const TIENDAS = [
  { sid: 'prueba-urbana', slug: 'urbana', nombre: 'Urbana Calzados', whatsapp: '5493815550101', localidad: 'San Miguel de Tucumán', productos: [
    ['zapa-nike-blanca', 'Zapatillas Nike Air blancas', 85000, ['38', '39', '40', '41', '42']],
    ['zapa-adidas-negra', 'Zapatillas Adidas Run negras', 70000, ['39', '40', '41']],
    ['remera-basica', 'Remera básica de algodón', 15000, ['S', 'M', 'L']],
  ] },
  { sid: 'prueba-urbana-centro', slug: 'urbana-centro', nombre: 'Urbana Centro (sucursal)', whatsapp: '5493815550102', localidad: 'San Miguel de Tucumán', productos: [
    ['zapa-puma-blanca', 'Zapatillas Puma Smash blancas', 60000, ['39', '40']],
  ] },
];

export function catalogo() {
  if (!activo()) return { tiendas: [], publicaciones: [] };
  const ocultos = new Set(lee('feria.demoGestion.ocultos', '[]'));
  const tiendas = [], publicaciones = [];
  for (const t of TIENDAS) {
    tiendas.push({ slug: t.slug, origen: 'gestion', nombre: t.nombre, descripcion: '', logo: '', portada: '', whatsapp: t.whatsapp, instagram: '', direccion: '',
      provincia: 'Tucumán', localidad: t.localidad, linkCatalogo: 'https://pekeronapp.com/' + t.slug });
    for (const [k, titulo, precio, talles] of t.productos) {
      const id = `g-${t.slug}-${encodeURIComponent(k)}`;
      if (ocultos.has(id)) continue;
      publicaciones.push({ id, gk: k, sid: t.sid, origen: 'gestion', uid: 'gestion:' + t.sid, tienda: t.slug, tiendaNombre: t.nombre, vendedorNombre: t.nombre,
        whatsapp: t.whatsapp, provincia: 'Tucumán', localidad: t.localidad, barrio: '', estado: 'nuevo', disponibilidad: 'disponible', destacada: false,
        creado: null, linkCatalogo: 'https://pekeronapp.com/' + t.slug, categoria: 'ropa', titulo, descripcion: '', precio,
        subcategoria: titulo.startsWith('Zapatillas') ? 'Zapatillas' : '', fotos: [], variantes: { talles, colores: [] }, stock: null,
        palabras: palabras(titulo, t.nombre) });
    }
  }
  return { tiendas, publicaciones };
}
