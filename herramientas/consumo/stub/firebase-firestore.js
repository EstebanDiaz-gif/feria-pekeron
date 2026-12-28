// Firestore en memoria que CUENTA lo que factura Firestore: cada documento devuelto por una lectura o consulta es
// 1 lectura (una consulta vacía cuenta 1), cada documento escrito o borrado es 1 escritura. También suma los bytes
// devueltos (JSON de los datos, aproximación de la transferencia) y las consultas hechas. No aplica reglas.
// Solo para el banco de medición (herramientas/consumo); la app real usa el SDK oficial.
const S = (window.__FS = window.__FS || { db: new Map(), st: null });
const nuevoSt = () => ({ lecturas: 0, escrituras: 0, consultas: 0, gets: 0, bytes: 0, porColeccion: {} });
S.st = S.st || nuevoSt();
S.reiniciar = () => { S.st = nuevoSt(); };
const tam = (o) => JSON.stringify(o, (k, v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v)).length;
function cuenta(ruta, data) {
  const c = ruta.split('/').filter((_, i) => i % 2 === 0).join('/');
  S.st.lecturas++; S.st.porColeccion[c] = (S.st.porColeccion[c] || 0) + 1;
  if (data) S.st.bytes += tam(data);
}
class Ts { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } toDate() { return new Date(this.ms); } }
export const Timestamp = { fromMillis: (m) => new Ts(m), now: () => new Ts(Date.now()) };
const SERVER = { __server: true };
export const serverTimestamp = () => SERVER;
const resolver = (d) => { const o = {}; for (const [k, v] of Object.entries(d)) o[k] = v === SERVER ? new Ts(Date.now()) : v; return o; };
export function getFirestore() { return { __db: true }; }
const unir = (base, segs) => [base, ...segs].filter(Boolean).join('/');
export function doc(p, ...segs) { const base = p && p.path ? p.path : ''; const path = unir(base, segs); return { type: 'doc', path, id: path.split('/').pop() }; }
export function collection(p, ...segs) { const base = p && p.path ? p.path : ''; return { type: 'col', path: unir(base, segs) }; }
export function where(f, op, v) { return { k: 'where', f, op, v }; }
export function orderBy(f, dir = 'asc') { return { k: 'order', f, dir }; }
export function limit(n) { return { k: 'limit', n }; }
export function startAfter(x) { return { k: 'after', x }; }
export function documentId() { return '__name__'; }
export function query(c, ...cs) { return { type: 'query', path: c.path, cs: [...(c.cs || []), ...cs] }; }
const val = (d, f, id) => (f === '__name__' ? id : f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d));
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v);
function cumple(d, id, w) {
  const x = ms(val(d, w.f, id)), v = ms(w.v);
  switch (w.op) {
    case '==': return x === v; case '!=': return x !== v && x !== undefined;
    case '<': return x < v; case '<=': return x <= v; case '>': return x > v; case '>=': return x >= v;
    case 'in': return v.includes(x); case 'array-contains': return Array.isArray(x) && x.includes(v);
    case 'array-contains-any': return Array.isArray(x) && x.some((y) => v.includes(y));
  } return false;
}
function snapDoc(path, data) {
  return { id: path.split('/').pop(), ref: { type: 'doc', path, id: path.split('/').pop() }, exists: () => data !== undefined, data: () => (data === undefined ? undefined : { ...data }), get: (f) => data && data[f] };
}
export async function getDoc(r) { S.st.gets++; const d = S.db.get(r.path); cuenta(r.path, d); return snapDoc(r.path, d); }
export async function getDocs(q) {
  S.st.consultas++;
  const cs = q.cs || [], pref = q.path + '/', prof = q.path.split('/').length + 1;
  let l = [...S.db.entries()].filter(([k]) => k.startsWith(pref) && k.split('/').length === prof).map(([k, d]) => ({ k, d, id: k.split('/').pop() }));
  for (const w of cs.filter((c) => c.k === 'where')) l = l.filter((x) => cumple(x.d, x.id, w));
  const ords = cs.filter((c) => c.k === 'order');
  if (ords.length) l.sort((a, b) => { for (const o of ords) { const x = ms(val(a.d, o.f, a.id)), y = ms(val(b.d, o.f, b.id)); if (x !== y) return (x < y ? -1 : 1) * (o.dir === 'desc' ? -1 : 1); } return a.id < b.id ? -1 : 1; });
  else l.sort((a, b) => (a.id < b.id ? -1 : 1));
  const af = cs.find((c) => c.k === 'after');
  if (af) {
    if (af.x && af.x.id) { const i = l.findIndex((x) => x.id === af.x.id); if (i >= 0) l = l.slice(i + 1); }
    else { const o = ords[0] || { f: '__name__', dir: 'asc' }; const c = ms(af.x);
      l = l.filter((x) => { const v = ms(val(x.d, o.f, x.id)); return o.dir === 'desc' ? v < c : v > c; }); }
  }
  const lim = cs.find((c) => c.k === 'limit'); if (lim) l = l.slice(0, lim.n);
  if (!l.length) { S.st.lecturas++; }
  for (const x of l) cuenta(x.k, x.d);
  const docs = l.map((x) => snapDoc(x.k, x.d));
  return { docs, empty: !docs.length, size: docs.length, forEach: (f) => docs.forEach(f) };
}
function escribir(path, data, merge) { S.st.escrituras++; const prev = S.db.get(path); S.db.set(path, merge && prev ? { ...prev, ...resolver(data) } : resolver(data)); }
export async function setDoc(r, d, o = {}) { escribir(r.path, d, o.merge); }
export async function updateDoc(r, d) { if (!S.db.has(r.path)) throw Object.assign(new Error('no existe'), { code: 'not-found' }); escribir(r.path, d, true); }
export async function deleteDoc(r) { S.st.escrituras++; S.db.delete(r.path); }
export async function addDoc(c, d) { const id = Math.random().toString(36).slice(2, 12); escribir(c.path + '/' + id, d); return doc({ path: c.path }, id); }
export function writeBatch() { const ops = []; return { set: (r, d, o = {}) => ops.push(() => escribir(r.path, d, o.merge)), update: (r, d) => ops.push(() => escribir(r.path, d, true)), delete: (r) => ops.push(() => { S.st.escrituras++; S.db.delete(r.path); }), commit: async () => ops.forEach((f) => f()) }; }
export async function runTransaction(db, fn) {
  const ops = [];
  const tx = { get: (r) => getDoc(r), set: (r, d, o = {}) => { ops.push(() => escribir(r.path, d, o.merge)); return tx; }, update: (r, d) => { ops.push(() => escribir(r.path, d, true)); return tx; }, delete: (r) => { ops.push(() => { S.st.escrituras++; S.db.delete(r.path); }); return tx; } };
  const r = await fn(tx); ops.forEach((f) => f()); return r;
}
export function onSnapshot() { throw new Error('onSnapshot no se usa en el marketplace'); }
