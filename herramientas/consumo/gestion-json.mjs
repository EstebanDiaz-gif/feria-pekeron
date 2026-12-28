// Genera la respuesta de /api/gestion de una versión del repo (para el banco del cliente): N tiendas × P productos.
// Uso: node herramientas/consumo/gestion-json.mjs <carpeta_repo> <tiendas> <productos> <salida.json>
import { crear } from './falso-firestore.mjs';
import { sembrar } from './datos-gestion.mjs';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const [REPO, N, P, SALIDA] = process.argv.slice(2);
const f = crear(); sembrar(f, +N, { productos: +P }); globalThis.fetch = f.fetch; globalThis.caches = f.caches;
const M = await import(pathToFileURL(REPO + '/functions/api/gestion.js').href);
const pend = []; let cuerpo = '';
for (let i = 0; i < 400; i++) {     // hasta tener todo (la versión nueva arma de a partes)
  const r = await M.onRequestGet({ request: new Request('https://feria-pekeron.pages.dev/api/gestion'), env: {}, waitUntil: (p) => pend.push(p) });
  await Promise.all(pend.splice(0)); cuerpo = await r.text();
  if (!JSON.parse(cuerpo).parcial) break;
  const t = Date.now(); Date.now = () => t + 61000;
}
writeFileSync(SALIDA, cuerpo); console.log(SALIDA, Math.round(cuerpo.length / 1024), 'KB');
