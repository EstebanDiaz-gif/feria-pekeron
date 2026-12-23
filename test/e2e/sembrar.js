// Se ejecuta dentro de la página (modo local). Datos de prueba, solo en este navegador.
async (fotos) => {
  const d = await import('/js/datos/local.js'); await d.iniciar();
  const zona = { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán' };
  const pub = (x) => d.guardarPublicacion({ estado: 'nuevo', disponibilidad: 'disponible', stock: 1, fotos: [], descripcion: '', variantes: { talles: [], colores: [] }, ...zona, ...x });
  const v1 = await d.auth.registrar({ ...zona, nombre: 'Tienda Norte', tipo: 'comercio', whatsapp: '3815123456' });
  await d.guardarTienda({ nombre: 'Tienda Norte', descripcion: 'Calzado y ropa urbana.', whatsapp: '3815123456', categoria: 'ropa', ...zona });
  await pub({ titulo: 'Zapatillas urbanas blancas', precio: 45000, categoria: 'ropa', subcategoria: 'Zapatillas', stock: 5, fotos: [fotos.remera], variantes: { talles: ['38','39','40','41'], colores: ['Blanco'] }, descripcion: 'Zapatillas urbanas, livianas y cómodas para todos los días.' });
  await pub({ titulo: 'Remera algodón premium', precio: 12000, categoria: 'ropa', subcategoria: 'Remeras', stock: 8, fotos: [fotos.remera], variantes: { talles: ['S','M','L'], colores: [] } });
  await d.auth.salir();
  const v2 = await d.auth.registrar({ ...zona, nombre: 'TecnoCenter', tipo: 'comercio', whatsapp: '3815999999' });
  await d.guardarTienda({ nombre: 'TecnoCenter', descripcion: 'Celulares y accesorios.', whatsapp: '3815999999', categoria: 'tecnologia', ...zona });
  await pub({ titulo: 'Auriculares inalámbricos', precio: 28000, categoria: 'tecnologia', subcategoria: 'Audio', stock: 8, fotos: [fotos.celular] });
  await pub({ titulo: 'Celular Android 128 GB', precio: 210000, categoria: 'tecnologia', subcategoria: 'Celulares', estado: 'usado', fotos: [fotos.celular] });
  await d.auth.salir();
  const v3 = await d.auth.registrar({ ...zona, localidad: 'Yerba Buena', nombre: 'Lucía', tipo: 'particular', whatsapp: '3815111111' });
  await pub({ titulo: 'Pelota de fútbol N°5', precio: 18000, categoria: 'deportes', localidad: 'Yerba Buena', fotos: [fotos.pelota] });
  await pub({ titulo: 'Lámpara de mesa', precio: 15500, categoria: 'hogar', localidad: 'Yerba Buena', estado: 'usado', fotos: [fotos.casa] });
  await d.auth.salir();
  return { v1: v1.uid, v2: v2.uid, v3: v3.uid };
}
