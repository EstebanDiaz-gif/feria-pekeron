// Firestore REST y Google Identity simulados para medir las funciones de Cloudflare en Node (sin red).
// Cuenta, por ejecución: subsolicitudes (cada fetch), lecturas por proyecto (documentos devueltos; una consulta o
// lectura vacía cuenta 1), escrituras, bytes de las respuestas y operaciones de la Cache API.
export function crear() {
  const db = new Map();                         // 'proyecto|ruta' -> datos
  const st = { sub: 0, lect: {}, escr: {}, bytes: 0, cache: 0, porTipo: {} };
  let fallar = () => false, demora = 0;
  const T = (x) => ({ timestampValue: new Date(x).toISOString() });
  function aValor(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (v && v.__ts) return T(v.__ts);
    if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } };
    const f = {}; for (const k of Object.keys(v)) f[k] = aValor(v[k]); return { mapValue: { fields: f } };
  }
  const campos = (o) => aValor(o).mapValue.fields;
  const leer = (p, n = 1) => { st.lect[p] = (st.lect[p] || 0) + n; };
  const resp = (d, s = 200) => { const b = JSON.stringify(d); st.bytes += b.length; return new Response(b, { status: s, headers: { 'content-type': 'application/json' } }); };
  const docJson = (p, ruta) => ({ name: `projects/${p}/databases/(default)/documents/${ruta}`, fields: campos(db.get(p + '|' + ruta)), updateTime: '2026-12-28T00:00:00Z' });
  // El trabajo del Firestore simulado (armar las respuestas) no es CPU de la función: se mide aparte y se descuenta.
  st.cpuFalso = 0;
  function fetchFalso(url, o = {}) {
    // fetchFalso0 no espera nada: corre entero acá mismo, así se mide solo su trabajo.
    const c0 = process.cpuUsage(); const p = fetchFalso0(url, o); const c = process.cpuUsage(c0);
    st.cpuFalso += (c.user + c.system) / 1000; return p;
  }
  async function fetchFalso0(url, o = {}) {
    url = String(url); st.sub++;
    const tipo = url.includes(':batchGet') ? 'batchGet' : url.includes(':runQuery') ? 'runQuery' : url.includes(':commit') ? 'commit' : url.includes('identitytoolkit') || url.includes('/idt') ? 'identidad' : url.includes('/jwk') ? 'jwks' : 'get';
    st.porTipo[tipo] = (st.porTipo[tipo] || 0) + 1;
    
    if (fallar(url)) return resp({ error: { status: 'UNAVAILABLE' } }, 503);
    const body = o.body ? JSON.parse(o.body) : {};
    if (tipo === 'identidad') {
      if (url.includes('signInWithPassword')) return resp({ idToken: tokenSinFirma('demo-feria', 'OFERTAS-PENDIENTE'), expiresIn: '3600' });
      return resp({ users: [{ localId: JSON.parse(Buffer.from(body.idToken.split('.')[1], 'base64url')).sub }] });
    }
    const m = url.match(/projects\/([^/]+)\/databases\/\(default\)\/documents(.*)$/);
    const p = m[1], resto = decodeURIComponent(m[2].split('?')[0]);
    if (tipo === 'batchGet') {
      const out = body.documents.map((n) => { const ruta = n.split('/documents/')[1]; leer(p); return db.has(p + '|' + ruta) ? { found: docJson(p, ruta) } : { missing: n }; });
      return resp(out);
    }
    if (tipo === 'runQuery') {
      const padre = resto.replace(/^\//, '').replace(/:runQuery$/, ''), q = body.structuredQuery, col = q.from[0].collectionId;
      const pref = p + '|' + (padre ? padre + '/' : '') + col + '/', prof = pref.split('|')[1].split('/').length;
      const f = q.where && q.where.fieldFilter, v = f && Object.values(f.value)[0];
      let l = [...db.keys()].filter((k) => k.startsWith(pref) && k.split('|')[1].split('/').length === prof)
        .filter((k) => !f || (f.op === 'GREATER_THAN' ? Number(db.get(k)[f.field.fieldPath]) > Number(v) : String(db.get(k)[f.field.fieldPath]) === String(v)));
      if (q.limit) l = l.slice(0, q.limit);
      leer(p, Math.max(1, l.length));
      return resp(l.map((k) => ({ document: docJson(p, k.split('|')[1]) })));
    }
    if (tipo === 'commit') { for (const w of body.writes) { st.escr[p] = (st.escr[p] || 0) + 1; } return resp({}); }
    const ruta = resto.replace(/^\//, '');
    if (db.has(p + '|' + ruta)) { leer(p); return resp(docJson(p, ruta)); }
    // listado de una colección (?pageSize)
    const pref = p + '|' + ruta + '/', prof = ruta.split('/').length + 1;
    const hijos = [...db.keys()].filter((k) => k.startsWith(pref) && k.split('|')[1].split('/').length === prof);
    if (hijos.length || url.includes('pageSize')) { leer(p, Math.max(1, hijos.length)); return resp({ documents: hijos.map((k) => docJson(p, k.split('|')[1])) }); }
    leer(p); return resp({ error: { status: 'NOT_FOUND' } }, 404);
  }
  // Cache API de Cloudflare (por ubicación): en memoria, contando operaciones.
  const almacen = new Map();
  // Respeta s-maxage / max-age como la caché de Cloudflare (vence según Date.now, que las pruebas adelantan).
  const caches = { default: { async match(r) { st.cache++; const x = almacen.get(typeof r === 'string' ? r : r.url); if (!x || Date.now() > x.vence) return undefined; return new Response(x.body, { headers: x.headers }); },
    async put(r, res) { st.cache++; const cc = res.headers.get('cache-control') || ''; const m = /s-maxage=(\d+)/.exec(cc) || /max-age=(\d+)/.exec(cc);
      almacen.set(typeof r === 'string' ? r : r.url, { body: await res.clone().arrayBuffer(), headers: Object.fromEntries(res.headers), vence: Date.now() + (m ? +m[1] * 1000 : 0) }); } } };
  return {
    db, st, fetch: fetchFalso, caches, almacen,
    poner: (p, ruta, d) => db.set(p + '|' + ruta, d),
    fallarSi: (f) => { fallar = f; }, conDemora: (ms) => { demora = ms; },
    reiniciar: () => { st.cpuFalso = 0; st.sub = 0; st.lect = {}; st.escr = {}; st.bytes = 0; st.cache = 0; st.porTipo = {}; },
  };
}
export function tokenSinFirma(proy, uid) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), t = Math.floor(Date.now() / 1000);
  return b({ alg: 'none' }) + '.' + b({ iss: 'https://securetoken.google.com/' + proy, aud: proy, sub: uid, iat: t - 5, exp: t + 3600, auth_time: t - 5 }) + '.';
}
