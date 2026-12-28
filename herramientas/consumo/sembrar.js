// Datos ficticios para el banco de medición (se ejecuta en la página antes de la app, con el stub de Firestore).
// modelo 'antes': las fotos completas van dentro de la publicación (como hasta la fase 4.3).
// modelo 'despues': la publicación lleva una miniatura y las fotos completas van en fotosPub/{id} (fase 4.4).
// Tamaños parecidos a los reales: foto comprimida ~110 KB codificada, miniatura ~14 KB.
(function () {
  const P = JSON.parse(localStorage.getItem('__SEMILLA') || '{}');
  const modelo = P.modelo || 'antes', N = P.comercios || 30, porComercio = P.porComercio || 20, FOTO = 110000, MINI = 9000;
  const img = (n, i) => 'data:image/jpeg;base64,' + String(i).padStart(6, '0') + 'A'.repeat(n);
  const db = new Map(), T = Date.now();
  const ts = (ms) => ({ ms, toMillis() { return this.ms; } });
  const zona = { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán' };
  const cats = ['ropa', 'tecnologia', 'hogar', 'almacen', 'deportes', 'belleza'];
  const palabras = (t) => [...new Set(t.toLowerCase().split(/\s+/).filter((w) => w.length >= 2))];
  let k = 0;
  for (let c = 0; c < N; c++) {
    const uid = 'vend' + c, slug = 'tienda-' + c, cat = cats[c % cats.length];
    db.set('usuarios/' + uid, { nombre: 'Comercio ' + c, tipo: 'comercio', whatsapp: '381500' + c, ...zona });
    db.set('tiendas/' + slug, { uid, nombre: 'Comercio ' + c, descripcion: 'Tienda de prueba', categoria: cat, ...zona, actualizado: T - c * 1000, creado: T - c * 1000 });
    if (c < 100) db.set('fundadores/' + uid, { n: c + 1, at: ts(T), pub: '' });
    for (let j = 0; j < porComercio; j++, k++) {
      const titulo = ['Zapatillas urbanas blancas', 'Remera algodón', 'Auriculares bluetooth', 'Lámpara de mesa', 'Yerba 1 kg', 'Pelota de fútbol', 'Crema facial'][k % 7] + ' ' + k;
      const nf = 1 + (k % 3), fotos = Array.from({ length: nf }, (_, i) => img(FOTO, k * 10 + i));
      const base = { uid, titulo, descripcion: 'Producto de prueba número ' + k, precio: 10000 + (k % 50) * 1000, categoria: cat, subcategoria: '', estado: 'nuevo',
        disponibilidad: 'disponible', destacada: k % 40 === 0, stock: 5, variantes: { talles: ['38', '39', '40'], colores: [] }, ...zona, barrio: '',
        vendedorNombre: 'Comercio ' + c, whatsapp: '381500' + c, tienda: slug, tiendaNombre: 'Comercio ' + c, palabras: palabras(titulo + ' ' + cat), creado: T - k * 60000, actualizado: T - k * 60000 };
      if (modelo === 'antes') db.set('publicaciones/p' + k, { ...base, fotos });
      else {
        const pre = []; for (const w of base.palabras) for (let n = 3; n <= Math.min(w.length, 10); n++) pre.push(w.slice(0, n));
        db.set('publicaciones/p' + k, { ...base, pre, fotos: [img(MINI, k * 10)], nfotos: nf }); db.set('fotosPub/p' + k, { uid, fotos });
      }
    }
  }
  db.set('contadores/fundadores', { n: Math.min(N, 100) });
  // Comprador con solicitud abierta, 35 ofertas, 12 favoritos y 10 consultados
  db.set('usuarios/comp', { nombre: 'Ana', tipo: 'particular', whatsapp: '3815000000', ...zona });
  const version = 'abcdefghijkl';
  db.set('solicitudes/comp', { titulo: 'zapatillas blancas', detalle: '', ...zona, categoria: 'ropa', talle: '40', presupuesto: 0, paraHoy: false,
    canal: 'tucuman|san miguel de tucuman|ropa', version, estado: 'abierta', creado: ts(T - 3600000) });
  for (let i = 0; i < 35; i++) db.set('solicitudes/comp/ofertas/vend' + i, { version, producto: 'p' + (i * porComercio), precio: 20000 + i, mensaje: 'Tengo', creado: ts(T - i * 1000) });
  for (let i = 0; i < 12; i++) db.set('usuarios/comp/favoritos/p' + (i * 7), { titulo: 'x', precio: 99999, at: T - i });
  for (let i = 0; i < 10; i++) db.set('usuarios/comp/consultados/p' + (i * 11), { titulo: 'x', precio: 1, at: T - i });
  // Vendedor vend0: 50 consultas recibidas
  for (let i = 0; i < 50; i++) db.set('consultas/c' + i, { pub: 'p' + (i % porComercio), vendedor: 'vend0', titulo: 'x', at: ts(T - i * 60000), uid: 'comp' });
  // Otras solicitudes abiertas en la zona (oportunidades)
  for (let i = 0; i < 20; i++) db.set('solicitudes/b' + i, { titulo: 'zapatillas', detalle: '', ...zona, categoria: cats[i % cats.length], talle: '', presupuesto: 0, paraHoy: false,
    canal: 'tucuman|san miguel de tucuman|' + cats[i % cats.length], version: 'v' + String(i).padStart(11, '0'), estado: 'abierta', creado: ts(T - i * 60000) });
  window.__FS = { db, st: null };
  window.__USER = localStorage.getItem('__USER') || null;
  try { localStorage.setItem('feria.anuncio', JSON.stringify({ dia: new Date().toDateString() })); } catch { /* nada */ }
})();
