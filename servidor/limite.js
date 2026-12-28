// Límites de pedidos en memoria (fase 4.4), ANTES de cualquier operación costosa (verificar tokens, leer o
// escribir Firestore). No gastan lecturas ni escrituras. Son por instancia de Cloudflare: frenan ráfagas y
// abusos simples; los controles de seguridad de verdad siguen en el servidor y en las reglas.
export function crearLimite({ max, minutos, tope = 5000 }) {
  const m = new Map();
  return {
    // true si todavía puede; false si superó `max` pedidos en `minutos`.
    tomar(clave, ahora = Date.now()) {
      if (!clave) return true;
      const e = m.get(clave), ventana = minutos * 60000;
      if (!e || e.desde <= ahora - ventana) { if (m.size >= tope) m.clear(); m.set(clave, { n: 1, desde: ahora }); return true; }
      if (e.n >= max) return false;
      e.n++; return true;
    },
    reiniciar() { m.clear(); },
  };
}
