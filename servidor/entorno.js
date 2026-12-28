// Qué proyectos de Firebase usa cada despliegue de las funciones de Cloudflare (fase 4.4).
//
//   produccion  el pedido llega a un dominio de producción (js/lib/entorno.js → dominiosReales): proyectos reales
//               feria-pekeron y controlcompraventa, con las claves web públicas de siempre.
//   pruebas     ENTORNO = 'pruebas' en las variables de Cloudflare (solo en el entorno "Preview" o en un proyecto
//               de Pages aparte) + PROYECTO_FERIA, CLAVE_FERIA, PROYECTO_GESTION, CLAVE_GESTION de proyectos de
//               PRUEBA. Si alguno falta o coincide con un proyecto real, no se habilita.
//   null        cualquier otro caso (vistas previas sin configurar, localhost): las funciones no leen ni escriben
//               nada (cierre seguro). Así un despliegue de prueba nunca toca comercios reales por error.
import { esOrigenReal } from '../js/lib/entorno.js';

export const REALES = Object.freeze({
  feria: { proyecto: 'feria-pekeron', key: 'AIzaSyCGKIzhyfgvUBz5NIiHpoU2v5yngwjPI_U' },
  gestion: { proyecto: 'controlcompraventa', key: 'AIzaSyDvPJSTst4xGQtzIegLkpftpi7sN6r78b4' },
});
const PROD = new Set([REALES.feria.proyecto, REALES.gestion.proyecto]);
const id = (s) => typeof s === 'string' && /^[a-z0-9-]{6,40}$/.test(s);
const clave = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{20,60}$/.test(s);

export function entorno(url, env = {}) {
  if (esOrigenReal(url)) {
    // En producción nunca se toman proyectos de las variables: si alguien pusiera ENTORNO=pruebas ahí, se ignora.
    return { tipo: 'produccion', feria: REALES.feria, gestion: REALES.gestion };
  }
  if (env.ENTORNO === 'pruebas') {
    const f = env.PROYECTO_FERIA, g = env.PROYECTO_GESTION;
    if (id(f) && id(g) && f !== g && !PROD.has(f) && !PROD.has(g) && clave(env.CLAVE_FERIA) && clave(env.CLAVE_GESTION)
      && env.CLAVE_FERIA !== REALES.feria.key && env.CLAVE_GESTION !== REALES.gestion.key) {
      return { tipo: 'pruebas', feria: { proyecto: f, key: env.CLAVE_FERIA }, gestion: { proyecto: g, key: env.CLAVE_GESTION } };
    }
  }
  return null;
}
