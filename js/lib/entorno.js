// Compartido entre la app y la función de Cloudflare.
// No admitir subdominios, previews de ramas, HTTP ni puertos alternativos.
export const dominiosReales = Object.freeze(['feria.pekeronapp.com', 'feria-pekeron.pages.dev']);

export function esOrigenReal(url) {
  try {
    const u = new URL(url);
    return !u.username && !u.password && dominiosReales.some((d) => u.origin === 'https://' + d);
  } catch { return false; }
}

export function usarDatosReales(url, preferencia) {
  // Se permite probar localmente en producción, pero nunca forzar datos reales fuera de producción.
  return preferencia !== 'local' && esOrigenReal(url);
}

// Fase 4.4: entorno de PRUEBAS aislado. Vistas previas de ramas de Cloudflare Pages del marketplace
// (https://<rama>.feria-pekeron.pages.dev) o el proyecto de pruebas aparte. Ahí la app usa el proyecto de Firebase
// de PRUEBA (config.js → firebasePruebas), nunca el real. Si ese proyecto todavía no está cargado, modo local.
export const dominiosPrueba = Object.freeze(['pekeron-mkt-pruebas.pages.dev']);
export function esOrigenPrueba(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    return dominiosPrueba.includes(u.hostname) || dominiosPrueba.some((d) => u.hostname.endsWith('.' + d))
      || /^[a-z0-9-]+\.feria-pekeron\.pages\.dev$/.test(u.hostname);
  } catch { return false; }
}
// 'real' (producción), 'pruebas' (proyecto de prueba) o 'local' (todo en el navegador).
export function modoDatos(url, preferencia) {
  if (preferencia === 'local') return 'local';
  if (esOrigenReal(url)) return 'real';
  if (esOrigenPrueba(url)) return 'pruebas';
  return 'local';
}
