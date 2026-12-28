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

// fetch simulado de la API REST de Firestore (GET de documentos, listado de feria/ y documents:batchGet).
// `docs` = { ruta: campos }, `feria` = documentos de feria/, `pedidas` recibe una ruta por documento leído.
export function fetchFirestore(docs, feria, pedidas = []) {
  return async (url, o = {}) => {
    if (String(url).includes(':batchGet')) {
      const out = [];
      for (const n of JSON.parse(o.body).documents) {
        const ruta = decodeURIComponent(n.split('/documents/')[1]); pedidas.push(ruta);
        out.push(docs[ruta] ? { found: { name: n, fields: docs[ruta] } } : { missing: n });
      }
      return new Response(JSON.stringify(out));
    }
    if (String(url).includes(':runQuery')) {   // consulta incremental de feria/ por ca
      const q = JSON.parse(o.body).structuredQuery, desde = Number(Object.values(q.where.fieldFilter.value)[0]);
      const l = (typeof feria === 'function' ? feria() : feria || []).filter((d) => d.fields && d.fields.ca && Number(Object.values(d.fields.ca)[0]) > desde);
      for (let i = 0; i < Math.max(1, l.length); i++) pedidas.push('feria?ca');
      return new Response(JSON.stringify(l.length ? l.map((d) => ({ document: d })) : [{ readTime: 'x' }]));
    }
    const ruta = decodeURIComponent(String(url).split('/documents/')[1].split('?')[0]);
    if (ruta === 'feria') { const l = typeof feria === 'function' ? feria() : feria || []; for (let i = 0; i < Math.max(1, l.length); i++) pedidas.push('feria'); return new Response(JSON.stringify({ documents: l })); }
    pedidas.push(ruta);
    if (docs[ruta]) return new Response(JSON.stringify({ fields: docs[ruta] }));
    return new Response('{}', { status: 404 });
  };
}
