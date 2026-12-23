// Coordina la campanita para gastar pocas lecturas y no mezclar cuentas.
// - Una sola consulta a la vez: si ya hay una en curso para la misma cuenta, se reusa.
// - Lo armado se guarda en memoria unos minutos por cuenta (TTL); abrir Notificaciones no vuelve a leer.
// - Cada consulta queda atada a la cuenta que la pidió: si en el medio cambia la sesión, el resultado se descarta.
// - Si falla (sin red, permisos), espera cada vez más antes de reintentar (backoff), salvo que se fuerce.
// - Refresco dirigido (al abrir, al volver a la app y tras acciones propias), no escucha en tiempo real:
//   un listener mantiene la conexión y cobra una lectura por cada cambio mientras la app está abierta.
// No hay avisos con la app cerrada: eso necesitaría FCM y un servidor confiable (etapa futura).
export const TTL = 3 * 60000;
const BACKOFF_MIN = 30000, BACKOFF_MAX = 30 * 60000;

class Obsoleto extends Error {}
export const esObsoleto = (e) => e instanceof Obsoleto;

let fuente = async (ctx) => (await import('../datos/notificaciones.js')).armar(ctx);
let reloj = () => Date.now();
let est = nuevoEstado(null);
let generacion = 0;
let enCurso = null;

function nuevoEstado(uid) { return { uid, at: 0, datos: null, fallos: 0, proximo: 0 }; }
const cuenta = (ctx) => (ctx.usuario && ctx.usuario.uid) || 'anon';

// Para pruebas: reemplazar de dónde salen los datos y el reloj.
export function configurar({ armar, ahora } = {}) { if (armar) fuente = armar; if (ahora) reloj = ahora; }

// Al cambiar de sesión: se olvida todo y cualquier respuesta pendiente queda descartada.
export function limpiar() { generacion++; enCurso = null; est = nuevoEstado(null); }
// Después de una acción propia (oferta, solicitud): lo próximo se vuelve a leer.
export function invalidar() { est.at = 0; est.fallos = 0; est.proximo = 0; }
export function cacheVigente(ctx) { return est.uid === cuenta(ctx) && !!est.datos && reloj() - est.at < TTL; }

export async function obtener(ctx, { forzar = false } = {}) {
  const uid = cuenta(ctx);
  if (est.uid !== uid) { limpiar(); est.uid = uid; }
  const t = reloj();
  if (!forzar && est.datos && t - est.at < TTL) return est.datos;
  if (!forzar && t < est.proximo) {
    if (est.datos) return est.datos;
    throw new Error('Sin conexión por ahora. Probá de nuevo en un rato.');
  }
  if (enCurso && enCurso.uid === uid && enCurso.gen === generacion) return enCurso.p;
  const gen = generacion;
  const p = (async () => {
    const datos = await fuente(ctx);
    if (gen !== generacion || cuenta(ctx) !== uid) throw new Obsoleto('Cambió la cuenta');
    est.at = reloj(); est.datos = datos; est.fallos = 0; est.proximo = 0;
    return datos;
  })().catch((e) => {
    if (!esObsoleto(e) && gen === generacion) {
      est.fallos++;
      est.proximo = reloj() + Math.min(BACKOFF_MAX, BACKOFF_MIN * 2 ** (est.fallos - 1));
    }
    throw e;
  }).finally(() => { if (enCurso && enCurso.p === p) enCurso = null; });
  enCurso = { uid, gen, p };
  return p;
}

// Estado interno, solo para pruebas.
export function _estado() { return { ...est, enCurso: !!enCurso, generacion }; }
