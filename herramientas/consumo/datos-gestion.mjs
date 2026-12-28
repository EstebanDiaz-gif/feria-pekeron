// Catálogos ficticios de Pekeron Gestión con el MISMO formato que publica Gestión (usa catpub.js de Gestión para
// repartir productos y fotos en bloques). Tamaños realistas: miniatura ~45 KB codificada, 70 % de productos con foto.
import { planear } from '../../../controlcompraventa/catpub.js';

export const G = 'controlcompraventa';
const foto = (n, i) => 'data:image/jpeg;base64,' + String(i).padStart(8, '0') + 'B'.repeat(n);

export function tienda(f, sid, slug, { productos = 80, cambio = 0, conFotos = 0.7, logo = true, sinCa = false } = {}) {
  const lista = [], fotos = {};
  for (let j = 0; j < productos; j++) {
    const k = `prod ${j}${j < cambio ? ' v2' : ''}`;
    lista.push({ k, n: `Zapatillas modelo ${j}`, cat: 'Zapatillas', pn: 30000 + j * 100 + (j < cambio ? 1 : 0), z: ['38', '39', '40', '41'], d: 'Cómodas y livianas para todos los días.' });
    if (j / productos < conFotos) { fotos[k] = foto(45000, j); lista[lista.length - 1].f = 1; }
  }
  lista.sort((a, b) => (a.k < b.k ? -1 : 1));
  const { cabecera, escribir } = planear({ productos: lista, fotos }, null, Date.now(), { q: false, on: true, ih: 'ih-' + sid });
  f.poner(G, 'feria/' + sid, { slug, prov: 'Tucumán', loc: 'San Miguel de Tucumán', cat: 'ropa', at: 1, ...(sinCa ? {} : { ca: Date.now() + cambio }) });
  f.poner(G, 'slugs/' + slug, { sid });
  f.poner(G, `stores/${sid}/public/info`, { enabled: true, name: 'Tienda ' + slug, slug, wa: '5493815550101', logo: logo ? 'data:image/png;base64,' + 'L'.repeat(20000) : '' });
  f.poner(G, `stores/${sid}/public/cat`, cabecera);
  for (const [id, d] of escribir) f.poner(G, `stores/${sid}/public/${id}`, d);
  return cabecera;
}
export function sembrar(f, n, opciones = {}) {
  for (let i = 0; i < n; i++) tienda(f, 's' + i, 't' + i, opciones);
}
