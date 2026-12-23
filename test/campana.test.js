import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const C = await import('../js/lib/campana.js');
const N = await import('../js/datos/notificaciones.js');

let ahora = 1_000_000;
const ctxDe = (uid) => ({ usuario: uid ? { uid } : null });
const vacio = () => ({ destacadas: [], compras: [], ventas: [], tiendas: [] });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test('una sola consulta a la vez y caché por TTL', async () => {
  C.limpiar(); let llamadas = 0;
  C.configurar({ ahora: () => ahora, armar: async () => { llamadas++; await espera(20); return vacio(); } });
  const ctx = ctxDe('a');
  const [x, y] = await Promise.all([C.obtener(ctx), C.obtener(ctx)]);
  assert.equal(llamadas, 1); assert.equal(x, y);
  await C.obtener(ctx); assert.equal(llamadas, 1, 'dentro del TTL no vuelve a leer');
  ahora += C.TTL + 1; await C.obtener(ctx); assert.equal(llamadas, 2, 'pasado el TTL lee de nuevo');
  C.invalidar(); await C.obtener(ctx); assert.equal(llamadas, 3, 'después de una acción propia lee de nuevo');
});

test('si cambia la cuenta en medio de una carga, la respuesta vieja se descarta', async () => {
  C.limpiar();
  const ctx = ctxDe('a');
  C.configurar({ armar: async (c) => { const uid = c.usuario.uid; await espera(30); return { ...vacio(), ventas: [{ id: uid, at: 1 }] }; } });
  const vieja = C.obtener(ctx);
  ctx.usuario = { uid: 'b' }; C.limpiar();          // como hace main.js al cambiar de sesión
  await assert.rejects(vieja, (e) => C.esObsoleto(e));
  const nueva = await C.obtener(ctx);
  assert.equal(nueva.ventas[0].id, 'b');
});

test('ante errores espera cada vez más (backoff) y usa lo guardado', async () => {
  C.limpiar(); let falla = false, llamadas = 0;
  C.configurar({ ahora: () => ahora, armar: async () => { llamadas++; if (falla) throw new Error('sin red'); return vacio(); } });
  const ctx = ctxDe('a');
  await C.obtener(ctx);
  ahora += C.TTL + 1; falla = true;
  await assert.rejects(C.obtener(ctx));
  const prox1 = C._estado().proximo - ahora;
  const guardado = await C.obtener(ctx);             // dentro del backoff: no consulta, devuelve lo anterior
  assert.ok(guardado); assert.equal(llamadas, 2);
  ahora += prox1 + 1; await assert.rejects(C.obtener(ctx));
  assert.ok(C._estado().proximo - ahora > prox1, 'el segundo error espera más');
  falla = false; await C.obtener(ctx, { forzar: true });
  assert.equal(C._estado().fallos, 0);
});

test('"ya lo vi" separado por cuenta, sin perder el valor viejo', () => {
  mem.clear();
  localStorage.setItem('feria.notif.visto', '500');   // como lo guardaba la versión anterior
  assert.equal(N.ultimaVista('a'), 500);
  N.marcarVistas('a', 900);
  assert.equal(N.ultimaVista('a'), 900);
  assert.equal(N.ultimaVista('b'), 500, 'otra cuenta no hereda lo leído por "a"');
  N.marcarVistas('b', 100);
  assert.equal(N.ultimaVista('a'), 900);
  assert.equal(N.ultimaVista('b'), 100);
});

test('ofertas enviadas: por cuenta y con tope', () => {
  mem.clear();
  for (let i = 0; i < 60; i++) N.registrarOfertaEnviada('v', 'ver' + i, 1000 + i, i);
  const m = N.ofertasEnviadas('v');
  assert.equal(Object.keys(m).length, 50);
  assert.ok(m.ver59 && !m.ver0, 'se quedan las más recientes');
  assert.deepEqual(N.ofertasEnviadas('otra'), {});
});

test('campanita del vendedor y del comprador con datos locales', async () => {
  mem.clear();
  const d = await import('../js/datos/local.js');
  await d.iniciar();
  const zona = { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán' };
  // vendedor con un producto compatible
  const v = await d.auth.registrar({ ...zona, nombre: 'Vende', tipo: 'particular', whatsapp: '3815123456' });
  const pid = await d.guardarPublicacion({ titulo: 'Zapatillas blancas', precio: 45000, categoria: 'ropa', subcategoria: 'Zapatillas',
    estado: 'nuevo', disponibilidad: 'disponible', stock: 1, fotos: [], variantes: { talles: ['39'], colores: [] }, ...zona });
  await d.auth.salir();
  // comprador pide; su propia solicitud no le genera "Nueva oportunidad"
  const c = await d.auth.registrar({ ...zona, nombre: 'Compra', tipo: 'particular', whatsapp: '3815550000' });
  const version = await d.nuevaSolicitud({ ...zona, titulo: 'zapatillas blancas', categoria: 'ropa', talle: '39', presupuesto: 50000, paraHoy: true });
  const datosCtx = (u) => ({ d: { ...d, consultasRecibidas: async () => ({}), favoritos: async () => [], consultados: async () => [] }, usuario: u });
  let r = await N.armar(datosCtx(d.auth.actual()));
  assert.equal(r.ventas.filter((x) => x.id.startsWith('sol-')).length, 0, 'no se avisa la solicitud propia');
  await d.auth.salir();
  // vendedor: ve la oportunidad; después de ofertar ve "Ya ofertaste" y no la repite como nueva
  await d.auth.usarPerfil(v.uid);
  r = await N.armar(datosCtx(d.auth.actual()));
  assert.equal(r.ventas.filter((x) => x.id === 'sol-' + version).length, 1);
  await d.enviarOferta(c.uid, version, { producto: pid, precio: 44000, mensaje: '' });
  N.registrarOfertaEnviada(v.uid, version, 44000);
  r = await N.armar(datosCtx(d.auth.actual()));
  assert.equal(r.ventas.filter((x) => x.id === 'sol-' + version).length, 0);
  assert.equal(r.ventas.filter((x) => x.id === 'ofd-' + version).length, 1);
  assert.equal(N.contarNuevas(r, 0) >= 0 && r.ventas.find((x) => x.id === 'ofd-' + version).propia, true, '"Ya ofertaste" no suma a la campanita');
  assert.equal(N.contarNuevas({ ventas: r.ventas.filter((x) => x.propia) }, 0), 0);
  await d.auth.salir();
  // comprador: recibe la oferta; al cerrarla ya no se avisa
  await d.auth.usarPerfil(c.uid);
  r = await N.armar(datosCtx(d.auth.actual()));
  const of = r.compras.filter((x) => x.id.startsWith('of-' + version));
  assert.equal(of.length, 1);
  await d.cerrarSolicitud(version);
  r = await N.armar(datosCtx(d.auth.actual()));
  assert.equal(r.compras.filter((x) => x.id.startsWith('of-')).length, 0, 'cerrada: sin avisos de ofertas');
  await d.auth.salir();
  // vendedor: la solicitud cerrada desaparece de oportunidades
  await d.auth.usarPerfil(v.uid);
  r = await N.armar(datosCtx(d.auth.actual()));
  assert.equal(r.ventas.filter((x) => x.id.includes(version)).length, 0);
});
