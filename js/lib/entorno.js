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
