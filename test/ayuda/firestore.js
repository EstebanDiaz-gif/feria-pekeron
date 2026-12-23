// Convierte valores de JS al formato REST de Firestore (para simular respuestas en las pruebas).
export function fv(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return { mapValue: { fields: campos(v) } };
}
export function campos(o) { const f = {}; for (const k of Object.keys(o)) f[k] = fv(o[k]); return f; }
