// Simulación de crecimiento (fase 4.4): combina el costo MEDIDO de cada pantalla y de cada función (banco de
// medición: resultados/*.json) con un modelo de USO (supuestos, abajo). Los totales diarios son ESTIMACIONES.
// Uso: node herramientas/consumo/escenarios.mjs  → imprime tablas en Markdown y guarda resultados/escenarios.json
import { readFileSync, writeFileSync } from 'node:fs';
const R = (n) => JSON.parse(readFileSync(new URL('./resultados/' + n, import.meta.url)));
const C = { antes: R('cliente-antes.json'), despues: R('cliente-despues.json'), catalogo: R('cliente-catalogo.json') };
const paso = (v, persona, nombre) => C[v][persona].find((x) => x.paso.startsWith(nombre));

// ---------- Supuestos de uso por día (editables) ----------
const USO = {
  comprador: { 'inicio (primera carga': 1, 'recargar la app': 1, 'buscar "zapatillas"': 1.5, 'buscar "remera"': 1.5, 'categoría ropa': 1, producto: 4, tienda: 1, 'volver al inicio': 2 },
  conCuenta: 0.3,        // compradores con sesión: + actividad 1, favoritos 0,5
  conSolicitud: 0.2,     // con una solicitud abierta: + "lo que necesito" 1
  comercio: { 'inicio (con sesión': 2, 'mi negocio': 2, oportunidades: 1 },
  publicacionesPorComercio: 1,   // altas o cambios por día
  consultasPorComprador: 0.5,    // toques en "Consultar" con sesión (2 escrituras cada uno)
  gestionFraccion: 1 / 3,        // comercios que usan Pekeron Gestión
  cambiosGestionPorTienda: 8,    // publicaciones de catálogo por día (ventas, compras, precios)
  horasActivas: 16, ubicaciones: 1,   // ubicaciones de Cloudflare que atienden (Tucumán → 1 o 2)
  fotosGestionPorComprador: 15,  // fotos de Gestión nuevas que ve un comprador por día
  productosPorTienda: 80,
  // Fase 4.5 (copia compartida): sesiones por comprador, miniaturas distintas que ve un comprador por día y publicaciones
  // por comercio (para la lectura completa de la copia). Con la regla de caché de Cloudflare, una miniatura se pide a la
  // Function solo la primera vez en cada ubicación.
  sesionesPorComprador: 2, fotosCatalogoPorComprador: 60, publicacionesPorComercioTotal: 20,
};
const ESC = [[5, 10], [30, 100], [100, 300], [300, 1000]];

function cliente(v, B, Cm) {
  let lect = 0, escr = 0, kb = 0, api = 0, kbApi = 0;
  const sumar = (persona, nombre, veces) => { const x = paso(v, persona, nombre); if (!x) return; lect += x.lecturas * veces; escr += x.escrituras * veces; kb += x.kb_firestore * veces; api += x.api_llamadas * veces; kbApi += x.kb_api * veces; };
  for (const [n, k] of Object.entries(USO.comprador)) sumar('anonimo', n, k * B);
  sumar('comprador', 'actividad', B * USO.conCuenta); sumar('comprador', 'favoritos', B * USO.conCuenta * 0.5);
  sumar('comprador', 'lo que necesito', B * USO.conSolicitud);
  for (const [n, k] of Object.entries(USO.comercio)) sumar('vendedor', n, k * Cm);
  escr += Cm * USO.publicacionesPorComercio * (v === 'antes' ? 1 : 2) + B * USO.consultasPorComprador * 2;
  return { lect, escr, kb, api, kbApi };
}
function gestion(v, G) {
  const ref = 64 * (USO.horasActivas / 16) * USO.ubicaciones;            // refrescos de 15 min por día
  if (v === 'antes') {
    // Antes: cada refresco relee lista + cabeceras + info (medido: 2 por tienda + 1); los bloques cambiados aparte.
    const lect = ref * (2 * G + 1) + G * USO.cambiosGestionPorTienda * 2;
    const subMax = 1 + G * 3 + Math.ceil(G * 2);                             // medido: 30 tiendas → 92-212 subsolicitudes
    return { lect, subMax };
  }
  // Después: consulta incremental (1) + respaldo (1) por refresco; lista completa cada hora; por cambio: lista + cabecera + info + bloque.
  const lect = ref * 2 + USO.horasActivas * USO.ubicaciones * G + G * USO.cambiosGestionPorTienda * 4 + G * 2;
  return { lect, subMax: 5 };
}
const out = [];
for (const [Cm, B] of ESC) {
  const G = Math.max(1, Math.round(Cm * USO.gestionFraccion));
  const fila = { comercios: Cm, compradores: B, tiendasGestion: G };
  for (const v of ['antes', 'despues', 'catalogo', 'catalogo+regla']) {
    const base = v.startsWith('catalogo') ? 'catalogo' : v;
    const c = cliente(base, B, Cm), g = gestion(base, G);
    let reqCF = c.api + (v === 'despues' ? B * USO.fotosGestionPorComprador : 0) + B * USO.conSolicitud + Cm * 3;
    if (base === 'catalogo') {
      // El banco no usa la caché del navegador: en vez de sus llamadas a /api se cuentan por sesión (catálogo + Gestión)
      // y las miniaturas distintas por día (supuesto). Lecturas del servidor: refrescos de 5 min (2) + lectura completa
      // adaptativa (≤ 6.000/día) + 1 por miniatura nueva o cambiada por ubicación.
      const N = Cm * USO.publicacionesPorComercioTotal;
      const fotos = v === 'catalogo+regla' ? Math.min(B * USO.fotosCatalogoPorComprador, N * USO.ubicaciones) : B * USO.fotosCatalogoPorComprador;
      reqCF = B * USO.sesionesPorComprador * 2 + fotos + (v === 'catalogo+regla' ? Math.min(B * USO.fotosGestionPorComprador, G * USO.productosPorTienda) : B * USO.fotosGestionPorComprador)
        + B * USO.conSolicitud + Cm * 3;
      c.lect += (USO.horasActivas * 12 * 2 + Math.min(6000, N * 96) + Cm * USO.publicacionesPorComercio) * USO.ubicaciones;
      c.kbApi = B * USO.sesionesPorComprador * (N * 0.6 + G * USO.productosPorTienda * 0.3) + B * USO.fotosCatalogoPorComprador * 6;   // KB: copia ~0,6 KB por publicación, Gestión ~0,3 KB por producto, miniatura ~6 KB
    }
    fila[v] = {
      marketplace_lecturas: Math.round(c.lect), marketplace_escrituras: Math.round(c.escr),
      gestion_lecturas: Math.round(g.lect), cloudflare_pedidos: Math.round(reqCF), subsolicitudes_max: g.subMax,
      transferencia_mb_dia: Math.round((c.kb + c.kbApi) / 1024), egress_firestore_gb_mes: +((c.kb * 30) / 1024 / 1024).toFixed(1),
    };
  }
  out.push(fila);
}
writeFileSync(new URL('./resultados/escenarios.json', import.meta.url), JSON.stringify({ USO, out }, null, 1));
const LIM = { marketplace_lecturas: 50000, marketplace_escrituras: 20000, gestion_lecturas: 50000, cloudflare_pedidos: 100000, subsolicitudes_max: 50, egress_firestore_gb_mes: 10 };
const marca = (k, x) => (LIM[k] && x > LIM[k] ? ` ⚠` : '');
console.log('| Escenario | | Lecturas marketplace/día | Escrituras marketplace/día | Lecturas Gestión (desde el marketplace)/día | Pedidos Cloudflare/día | Subsolicitudes máx. | Transferencia MB/día | Egress Firestore GB/mes |');
console.log('|---|---|---|---|---|---|---|---|---|');
const NOMBRE = { antes: 'Antes (4.3)', despues: 'Fase 4.4', catalogo: '4.5 copia compartida', 'catalogo+regla': '4.5 + regla de caché' };
for (const f of out) for (const v of ['antes', 'despues', 'catalogo', 'catalogo+regla']) {
  const x = f[v];
  console.log(`| ${f.comercios} comercios / ${f.compradores} compradores (${f.tiendasGestion} con Gestión) | ${NOMBRE[v]} | ${x.marketplace_lecturas.toLocaleString('es-AR')}${marca('marketplace_lecturas', x.marketplace_lecturas)} | ${x.marketplace_escrituras.toLocaleString('es-AR')}${marca('marketplace_escrituras', x.marketplace_escrituras)} | ${x.gestion_lecturas.toLocaleString('es-AR')}${marca('gestion_lecturas', x.gestion_lecturas)} | ${x.cloudflare_pedidos.toLocaleString('es-AR')}${marca('cloudflare_pedidos', x.cloudflare_pedidos)} | ${x.subsolicitudes_max}${marca('subsolicitudes_max', x.subsolicitudes_max)} | ${x.transferencia_mb_dia.toLocaleString('es-AR')} | ${x.egress_firestore_gb_mes}${marca('egress_firestore_gb_mes', x.egress_firestore_gb_mes)} |`);
}
