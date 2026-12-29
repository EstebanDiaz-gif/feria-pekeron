// Cambia el dominio principal del marketplace en todos los archivos que lo necesitan (un solo paso, repetible).
// Uso:  node herramientas/cambiar-dominio.mjs <dominio-nuevo> [--aplicar]
//   Sin --aplicar solo muestra qué cambiaría (modo verificación). El dominio anterior queda en DOMINIOS_ANTERIORES,
//   así los links, QR e instalaciones viejas siguen funcionando. No toca feria-pekeron.pages.dev.
// Después: subir la versión del service worker (lo hace este script), probar, y seguir docs/PEKERON-ESTADO-FINAL-Y-LANZAMIENTO.md.
import { readFileSync, writeFileSync } from 'node:fs';
const [nuevo, flag] = process.argv.slice(2);
if (!nuevo || !/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(nuevo)) {
  console.error('Uso: node herramientas/cambiar-dominio.mjs <dominio-nuevo> [--aplicar]   (ej: pekeron.com.ar)'); process.exit(1);
}
const aplicar = flag === '--aplicar';
const raiz = new URL('..', import.meta.url);
const leer = (f) => readFileSync(new URL(f, raiz), 'utf8');
const ent = leer('js/lib/entorno.js');
const actual = /export const DOMINIO_PRINCIPAL = '([^']+)';/.exec(ent)[1];
if (actual === nuevo) { console.log('Ya es el dominio principal:', nuevo); process.exit(0); }
const anteriores = JSON.parse((/export const DOMINIOS_ANTERIORES = Object\.freeze\((\[[^\]]*\])\);/.exec(ent)[1]).replace(/'/g, '"'));
const cambios = [];
function cambiar(f, fn) { const a = leer(f), b = fn(a); if (a !== b) cambios.push([f, b]); }
cambiar('js/lib/entorno.js', (s) => s.replace(`export const DOMINIO_PRINCIPAL = '${actual}';`, `export const DOMINIO_PRINCIPAL = '${nuevo}';`)
  .replace(/export const DOMINIOS_ANTERIORES = Object\.freeze\(\[[^\]]*\]\);/, `export const DOMINIOS_ANTERIORES = Object.freeze(${JSON.stringify([...new Set([actual, ...anteriores])]).replace(/"/g, "'").replace(/,/g, ', ')});`));
cambiar('index.html', (s) => s.replace(/<!-- dominio:inicio[\s\S]*?<!-- dominio:fin -->/, (b) => b.split('https://' + actual + '/').join('https://' + nuevo + '/')));
cambiar('manifest.webmanifest', (s) => s.split('https://' + actual + '/').join('https://' + nuevo + '/'));
cambiar('sw.js', (s) => s.replace(/const C = 'feria-v(\d+)';/, (_, n) => `const C = 'feria-v${Number(n) + 1}';`));
console.log(`${aplicar ? 'Aplicando' : 'Verificación (sin cambios)'}: ${actual} → ${nuevo}`);
for (const [f] of cambios) console.log('  ' + f);
if (aplicar) for (const [f, b] of cambios) writeFileSync(new URL(f, raiz), b);
else console.log('Para aplicar: node herramientas/cambiar-dominio.mjs ' + nuevo + ' --aplicar');
