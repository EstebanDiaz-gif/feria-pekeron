// Productos de demostración con fotos reales (Pexels, licencia libre; ver demo/CREDITOS.md).
// SOLO para el modo prueba local: nunca escribe en Firebase. Sirve para evaluar el diseño con un catálogo creíble.
// Todo queda en este navegador y se marca como demostración.

const ZONA = { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán' };
const YB = { provincia: 'Tucumán', localidad: 'Yerba Buena' };

const VENDEDORES = [
  { nombre: 'Tienda Norte', tipo: 'comercio', whatsapp: '3815123456', ...ZONA, barrio: 'Centro',
    tienda: { nombre: 'Tienda Norte', descripcion: 'Calzado y ropa urbana. Atendemos de lunes a sábado en el centro.', categoria: 'ropa', instagram: '' },
    productos: [
      { foto: 'zapatillas-blancas', titulo: 'Zapatillas urbanas blancas de cuero', precio: 45000, categoria: 'ropa', subcategoria: 'Zapatillas', stock: 5, talles: ['38', '39', '40', '41'], colores: ['Blanco'], descripcion: 'Zapatillas de cuero sintético, suela de goma cosida. Cómodas para todos los días.' },
      { foto: 'remera', titulo: 'Remera de algodón peinado', precio: 12000, categoria: 'ropa', subcategoria: 'Ropa de hombre', stock: 12, talles: ['S', 'M', 'L', 'XL'], colores: ['Blanco'], descripcion: 'Remera lisa de algodón 24/1, cuello redondo reforzado.' },
      { foto: 'campera-jean', titulo: 'Campera de jean clásica', precio: 38500, categoria: 'ropa', subcategoria: 'Ropa de hombre', stock: 3, talles: ['M', 'L'], colores: ['Celeste'], descripcion: 'Jean rígido lavado, botones metálicos. Talles M y L.' },
      { foto: 'mochila', titulo: 'Mochila urbana impermeable', precio: 29900, categoria: 'ropa', subcategoria: 'Bolsos y mochilas', stock: 4, colores: ['Beige'], descripcion: 'Tela impermeable acolchada, bolsillo frontal y espacio para notebook de 14".' },
    ] },
  { nombre: 'TecnoCenter', tipo: 'comercio', whatsapp: '3815999999', ...ZONA, barrio: 'Barrio Norte',
    tienda: { nombre: 'TecnoCenter', descripcion: 'Celulares, audio y accesorios. Garantía escrita en todos los equipos nuevos.', categoria: 'tecnologia' },
    productos: [
      { foto: 'auriculares', titulo: 'Auriculares inalámbricos Bluetooth', precio: 28000, categoria: 'tecnologia', subcategoria: 'Audio', stock: 8, colores: ['Negro'], descripcion: 'Vincha plegable, hasta 20 h de batería y micrófono para llamadas.' },
      { foto: 'celular', titulo: 'Celular Honor 128 GB con funda', precio: 215000, categoria: 'tecnologia', subcategoria: 'Celulares', stock: 2, descripcion: 'Cámara de 108 MP, 128 GB de memoria. Incluye funda transparente.' },
    ] },
  { nombre: 'Casa Verde', tipo: 'comercio', whatsapp: '3815777888', ...YB, barrio: 'Av. Aconquija',
    tienda: { nombre: 'Casa Verde', descripcion: 'Plantas, deco y cosas lindas para la casa en Yerba Buena.', categoria: 'hogar' },
    productos: [
      { foto: 'monstera', titulo: 'Monstera en maceta de 30 cm', precio: 18500, categoria: 'hogar', subcategoria: 'Jardín', stock: 6, descripcion: 'Planta de interior sana, con tres hojas grandes. Maceta incluida.' },
      { foto: 'mate', titulo: 'Set matero: termo 1 L y mate calabaza', precio: 32000, categoria: 'hogar', subcategoria: 'Cocina', stock: 5, descripcion: 'Termo de acero inoxidable con pico cebador, mate de calabaza forrado y bombilla.' },
      { foto: 'lampara', titulo: 'Lámpara de pie de madera torneada', precio: 54000, categoria: 'hogar', subcategoria: 'Decoración', estado: 'usado', stock: 1, descripcion: 'Pie de madera maciza y pantalla de tela azul. Funciona perfecto.' },
    ] },
  { nombre: 'Aroma Norte', tipo: 'comercio', whatsapp: '3815222333', ...ZONA, barrio: 'Centro',
    tienda: { nombre: 'Aroma Norte', descripcion: 'Perfumes y cuidado personal.', categoria: 'belleza' },
    productos: [
      { foto: 'perfume', titulo: 'Perfume ámbar 100 ml', precio: 26500, categoria: 'belleza', subcategoria: 'Perfumes', stock: 7, descripcion: 'Fragancia ámbar y vainilla, duración prolongada. 100 ml.' },
    ] },
  { nombre: 'Lucía', tipo: 'particular', whatsapp: '3815111111', ...YB,
    productos: [
      { foto: 'pelota', titulo: 'Pelota de fútbol N°5', precio: 18000, categoria: 'deportes', subcategoria: 'Fútbol', estado: 'usado', stock: 1, descripcion: 'Usada pocas veces, sin pinchaduras.' },
    ] },
];

async function aDataUrl(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error('No se pudo cargar ' + ruta);
  const b = await r.blob();
  return new Promise((ok, mal) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = mal; f.readAsDataURL(b); });
}

export const yaCargada = () => { try { return localStorage.getItem('feria.demo') === '1'; } catch { return false; } };

export async function cargarDemo(d) {
  if (d.modo !== 'local') throw new Error('Los productos de demostración solo existen en el modo prueba.');
  const previo = d.auth.actual();
  let i = 0;
  for (const v of VENDEDORES) {
    const p = await d.auth.registrar({ nombre: v.nombre, tipo: v.tipo, whatsapp: v.whatsapp, provincia: v.provincia, localidad: v.localidad, barrio: v.barrio || '' });
    if (v.tienda) await d.guardarTienda({ ...v.tienda, whatsapp: v.whatsapp, provincia: v.provincia, localidad: v.localidad });
    for (const x of v.productos) {
      await d.guardarPublicacion({
        titulo: x.titulo, descripcion: x.descripcion, precio: x.precio, moneda: 'ARS', categoria: x.categoria, subcategoria: x.subcategoria || '',
        estado: x.estado || 'nuevo', stock: x.stock || null, variantes: { talles: x.talles || [], colores: x.colores || [] },
        fotos: [await aDataUrl(`demo/${x.foto}.jpg`)], provincia: v.provincia, localidad: v.localidad, barrio: v.barrio || '', disponibilidad: 'disponible',
        demo: true,
      });
      // Fechas escalonadas para que "Lo más nuevo" tenga orden.
      i++;
    }
    await d.auth.salir();
    void p;
  }
  try { localStorage.setItem('feria.demo', '1'); } catch { /* nada */ }
  if (previo) await d.auth.usarPerfil(previo.uid);
  return i;
}
