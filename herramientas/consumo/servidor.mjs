// Banco de medición de las funciones de Cloudflare del marketplace, en Node y sin red.
// Mide por ejecución: subsolicitudes (límite del plan gratis: 50), lecturas por proyecto, bytes que entran,
// tamaño de la respuesta, CPU (process.cpuUsage, aproximación del límite de 10 ms de CPU) y operaciones de caché.
// Uso: node herramientas/consumo/servidor.mjs <carpeta_repo> <salida.json>
import { crear, tokenSinFirma } from './falso-firestore.mjs';
import { sembrar, tienda } from './datos-gestion.mjs';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';

const REPO = process.argv[2], SALIDA = process.argv[3];
let ronda = 0;
const importar = (rel) => import(pathToFileURL(REPO + '/' + rel).href + '?r=' + (++ronda));
const URL_G = 'https://feria-pekeron.pages.dev/api/gestion';

async function medir(f, fn) {
  f.reiniciar();
  const c0 = process.cpuUsage(), t0 = performance.now();
  let res, error = '';
  try { res = await fn(); } catch (e) { error = e.message; }
  const c = process.cpuUsage(c0);
  let tam = 0, cuerpo = null;
  if (res instanceof Response) { const t = await res.text(); tam = t.length; try { cuerpo = JSON.parse(t); } catch { /* nada */ } }
  return { subsolicitudes: f.st.sub, lecturas: { ...f.st.lect }, escrituras: { ...f.st.escr }, kb_entrada: Math.round(f.st.bytes / 1024),
    kb_respuesta: Math.round(tam / 1024), cpu_ms: Math.round((c.user + c.system) / 1000 - f.st.cpuFalso), ms: Math.round(performance.now() - t0), cache_ops: f.st.cache,
    errores: cuerpo && cuerpo.errores ? cuerpo.errores.length : 0, error, productos: cuerpo && cuerpo.publicaciones ? cuerpo.publicaciones.length : 0,
    excede_50: f.st.sub > 50, porTipo: { ...f.st.porTipo }, parcial: !!(cuerpo && cuerpo.parcial) };
}

async function gestion(n, opciones = {}) {
  const f = crear(); sembrar(f, n, opciones);
  globalThis.fetch = f.fetch; globalThis.caches = f.caches;
  const M = await importar('functions/api/gestion.js');
  const pend = []; const waitUntil = (p) => pend.push(p);
  // Incluye lo que sigue en segundo plano (waitUntil): también es CPU y subsolicitudes de esa ejecución.
  const llamar = async () => { const r = await M.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil }); await Promise.all(pend.splice(0)); return r; };
  const r = {};
  // Reloj simulado: cada escenario avanza desde el anterior.
  const real = Date.now, base = real(); let reloj = 0; Date.now = () => base + reloj;
  const avanzar = (ms) => { reloj += ms; };
  r.fria = await medir(f, llamar); await Promise.all(pend.splice(0));
  // Construcción completa desde cero: pedidos sucesivos (cada uno 61 s después) hasta que no quede nada parcial.
  { let k = 1, max = r.fria.cpu_ms, lect = Object.values(r.fria.lecturas).reduce((a, b) => a + b, 0), maxSub = r.fria.subsolicitudes, ult = r.fria;
    while (ult.parcial && k < 300) { avanzar(61000); ult = await medir(f, llamar); k++; max = Math.max(max, ult.cpu_ms); maxSub = Math.max(maxSub, ult.subsolicitudes); lect += Object.values(ult.lecturas).reduce((a, b) => a + b, 0); }
    r.construccion_completa = { pedidos: k, cpu_max_ms: max, subsolicitudes_max: maxSub, lecturas_total: lect, productos: ult.productos, kb_respuesta_final: ult.kb_respuesta }; }
  r.caliente = await medir(f, llamar); await Promise.all(pend.splice(0));
  // 16 minutos después, sin cambios (vence la copia de 15 min): en la misma instancia y en una instancia nueva.
  avanzar(16 * 60000);
  r.refresco_sin_cambios = await medir(f, llamar); await Promise.all(pend.splice(0));
  avanzar(16 * 60000);
  r.refresco_instancia_nueva = await medir(f, async () => { const M2 = await importar('functions/api/gestion.js'); const x = await M2.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil }); await Promise.all(pend.splice(0)); return x; });
  // 10 % de las tiendas cambian un producto
  avanzar(16 * 60000);
  for (let i = 0; i < Math.max(1, Math.round(n / 10)); i++) tienda(f, 's' + i, 't' + i, { ...opciones, cambio: 1 });
  r.refresco_10pct_cambia = await medir(f, llamar); await Promise.all(pend.splice(0));
  Date.now = real;
  return { f, r };
}

async function main() {
  const out = { gestion: {}, concurrencia: {}, errores: {}, tamanos: {}, ofertas: {} };
  const TOPE = process.argv[4] ? +process.argv[4] : 300;
  for (const n of [5, 30, 100, 300].filter((x) => x <= TOPE)) {
    const { r } = await gestion(n);
    out.gestion[n] = r;
    console.log(`gestion ${String(n).padStart(3)} tiendas · fría: ${r.fria.subsolicitudes} subsol, ${JSON.stringify(r.fria.lecturas)}, resp ${r.fria.kb_respuesta} KB, CPU ${r.fria.cpu_ms} ms${r.fria.error ? ' ERROR ' + r.fria.error : ''}${r.construccion_completa ? ` · completa en ${r.construccion_completa.pedidos} pedidos (CPU máx ${r.construccion_completa.cpu_max_ms} ms, subsol máx ${r.construccion_completa.subsolicitudes_max}, ${r.construccion_completa.lecturas_total} lecturas, ${r.construccion_completa.productos} productos, respuesta final ${r.construccion_completa.kb_respuesta_final} KB)` : ''} · caliente: ${r.caliente.subsolicitudes} subsol · 16 min después: ${r.refresco_sin_cambios.subsolicitudes} subsol, ${JSON.stringify(r.refresco_sin_cambios.lecturas)}, CPU ${r.refresco_sin_cambios.cpu_ms} ms · instancia nueva: ${r.refresco_instancia_nueva.subsolicitudes} subsol, CPU ${r.refresco_instancia_nueva.cpu_ms} ms · 10% cambia: ${r.refresco_10pct_cambia.subsolicitudes} subsol, ${JSON.stringify(r.refresco_10pct_cambia.lecturas)}`);
  }
  for (const p of [20, 300].filter((x) => x <= (process.argv[5] ? +process.argv[5] : 300))) {
    const { r } = await gestion(30, { productos: p });
    out.tamanos[p] = r;
    console.log(`gestion 30 tiendas × ${p} productos · fría: ${r.fria.subsolicitudes} subsol, ${JSON.stringify(r.fria.lecturas)}, resp ${r.fria.kb_respuesta} KB, CPU ${r.fria.cpu_ms} ms`);
  }
  // 10 visitantes a la vez con la caché fría (misma instancia)
  {
    const f = crear(); sembrar(f, 30, { productos: 20 }); globalThis.fetch = f.fetch; globalThis.caches = f.caches;
    const M = await importar('functions/api/gestion.js'); const pend = [];
    const r = await medir(f, async () => { await Promise.all(Array.from({ length: 10 }, () => M.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil: (p) => pend.push(p) }))); return null; });
    await Promise.all(pend); out.concurrencia = r;
    console.log(`gestion 30 tiendas × 20 productos, 10 pedidos simultáneos en frío: ${r.subsolicitudes} subsol, ${JSON.stringify(r.lecturas)}`);
  }
  // Errores de conexión: 20 % de las tiendas no responden
  {
    const f = crear(); sembrar(f, 30, { productos: 20 }); globalThis.fetch = f.fetch; globalThis.caches = f.caches;
    f.fallarSi((u) => /stores\/s(\d+)\//.test(u) && +u.match(/stores\/s(\d+)\//)[1] % 5 === 0);
    const M = await importar('functions/api/gestion.js'); const pend = [];
    const r1 = await medir(f, () => M.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil: (p) => pend.push(p) }));
    const r2 = await medir(f, () => M.onRequestGet({ request: new Request(URL_G), env: {}, waitUntil: (p) => pend.push(p) }));
    await Promise.all(pend); out.errores = { primera: r1, segunda: r2 };
    console.log(`gestion 30 tiendas × 20 productos con 20 % caídas: 1ª ${r1.subsolicitudes} subsol (${r1.errores} errores, ${r1.productos} productos) · 2ª ${r2.subsolicitudes} subsol`);
  }
  writeFileSync(SALIDA, JSON.stringify(out, null, 1));
}
main();
