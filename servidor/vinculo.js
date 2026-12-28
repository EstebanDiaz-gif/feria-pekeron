// Vinculación segura entre cuentas del marketplace (proyecto feria-pekeron) y comercios de Pekeron Gestión
// (proyecto controlcompraventa). Fase 4.2. Lo usan functions/api/vinculo/[accion].js y functions/api/gestion.js.
//
// Flujo:
//   1. pedir      (vendedor, token del marketplace)   → código de 8 caracteres, un solo uso, vence a los 10 min.
//   2. ver        (administrador, token de Gestión)   → a qué cuenta se vincula (solo si es admin de esa tienda).
//   3. confirmar  (administrador, token de Gestión)   → Gestión ya guardó feria/{sid}.fu/.fg; se verifica todo de nuevo
//                                                       y una TRANSACCIÓN crea el vínculo y borra el código.
//   4. estado / revisar → renueva por 7 días solo si sigue autorizado; si no, lo da de baja. Nunca reactiva un
//                         vínculo revocado o vencido: eso exige un código y una confirmación nuevos.
//
// Seguridad:
//   - Tokens de los dos proyectos: firma RS256 con las claves públicas de Google, emisor, audiencia, vencimiento y
//     además accounts:lookup (cuenta existente, no deshabilitada, sesión no revocada: auth_time >= validSince).
//   - Permiso actual del administrador: se lee stores/{sid}/members/{uid} en Gestión CON EL TOKEN DEL ADMINISTRADOR
//     (lo autorizan las reglas de Gestión); el servidor no tiene credenciales de Gestión.
//   - En el marketplace escribe un "usuario verificador" cuyas reglas solo le permiten tocar vinculos/,
//     vinculoPedidos/ y vinculoLimites/ (y le prohíben cualquier operación de cuenta normal).
//   - El código se guarda solo como hash (SHA-256 con pimienta secreta) y hay límites de intentos.
//
// Estructura pensada para crecer (tiendas y sucursales de Gestión): un documento por comercio de Gestión
// vinculos/{id}, con id = 'g_' + sid. Cada sucursal de Gestión es su propia tienda (sid), así que se vincula
// por separado; un vendedor puede tener varios vínculos (se buscan por uid). Los campos `origen` y `v` permiten
// sumar otros tipos de vínculo o una versión nueva sin rehacer lo existente.

export const VERSION = 1;
export const MIN_CODIGO = 10 * 60 * 1000;          // vida del código
export const DIAS_VINCULO = 7;                      // vida del vínculo sin renovar
export const DIAS_RENOVAR = 3;                      // se renueva cuando faltan menos de esto
export const LIMITES = { adminHora: 10, ipHora: 30, pedidosHora: 5 };
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos: sin I, O, 0 ni 1 (no se confunden)

import { REALES } from './entorno.js';
export const PROYECTOS = REALES;

export class ErrorVinculo extends Error {
  constructor(estado, codigo, mensaje) { super(mensaje); this.estado = estado; this.codigo = codigo; }
}
const falla = (estado, codigo, mensaje) => { throw new ErrorVinculo(estado, codigo, mensaje); };

// ---------- Configuración ----------
export function configDesdeEnv(env = {}, extra = {}) {
  let cfg;
  const fsBase = env.FS_BASE || 'https://firestore.googleapis.com/v1';
  const idtBase = env.IDT_BASE || 'https://identitytoolkit.googleapis.com/v1';
  const local = (u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u);
  cfg = Object.assign({
    fsBase, idtBase,
    jwks: 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    verifEmail: env.VERIF_EMAIL || '', verifPass: env.VERIF_PASS || '', pimienta: env.VINCULO_PIMIENTA || '',
    // Fase 4.3: cuenta técnica que solo escribe ofertas con productos de Gestión (otra cuenta, otros permisos).
    ofertEmail: env.OFERTAS_EMAIL || '', ofertPass: env.OFERTAS_PASS || '',
    // Solo con los emuladores locales (tokens sin firma). Nunca se activa si alguna URL apunta a Google.
    emulador: env.EMULADOR === '1' && local(fsBase) && local(idtBase),
    F: PROYECTOS.feria.proyecto, G: PROYECTOS.gestion.proyecto, claves: { feria: PROYECTOS.feria.key, gestion: PROYECTOS.gestion.key },
    fetch: (...a) => fetch(...a), ahora: () => Date.now(),
  }, extra, env.EMULADOR === '1' && local(fsBase) && local(idtBase) && env.PROYECTO_FERIA ? { F: env.PROYECTO_FERIA, G: env.PROYECTO_GESTION } : {});
  // Fase 4.4: entorno de pruebas (ver servidor/entorno.js): proyectos y claves de PRUEBA, nunca los reales.
  const e = extra.entorno;
  if (e && e.tipo === 'pruebas') Object.assign(cfg, { F: e.feria.proyecto, G: e.gestion.proyecto, claves: { feria: e.feria.key, gestion: e.gestion.key } });
  return cfg;
}
export const habilitado = (cfg) => !!(cfg.verifEmail && cfg.verifPass && (cfg.pimienta || cfg.emulador));

// ---------- Utilidades ----------
const b64u = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const json = (u8) => JSON.parse(new TextDecoder().decode(u8));
async function sha256(t) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function nuevoCodigo(azar = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const b = azar(8); let s = '';
  for (let i = 0; i < 8; i++) s += ALFABETO[b[i] & 31];   // 256 es múltiplo de 32: sin sesgo
  return s;
}
export const mostrarCodigo = (c) => c.slice(0, 4) + '-' + c.slice(4);
export function normalizarCodigo(c) {
  const s = String(c || '').toUpperCase().replace(/[\s-]/g, '');
  return s.length === 8 && [...s].every((x) => ALFABETO.includes(x)) ? s : '';
}
export const hashCodigo = (codigo, pimienta) => sha256('pekeron-vinculo|' + pimienta + '|' + codigo);
export const nonce = () => nuevoCodigo() + nuevoCodigo();
export function enmascarar(email) {
  const [u, d] = String(email || '').split('@'); if (!u || !d) return '';
  return u.slice(0, Math.min(2, u.length)) + '•••@' + d;
}

// ---------- Tokens ----------
let JWKS = null;
async function claves(cfg) {
  if (JWKS && JWKS.exp > cfg.ahora()) return JWKS.keys;
  const r = await cfg.fetch(cfg.jwks); if (!r.ok) falla(503, 'jwks', 'No se pudo verificar la sesión. Probá de nuevo.');
  const d = await r.json(); JWKS = { keys: d.keys || [], exp: cfg.ahora() + 3600000 }; return JWKS.keys;
}
export function _reiniciarCaches() { JWKS = null; CUENTAS.clear(); }

// Devuelve { uid, email, nombre } o lanza ErrorVinculo(401). cual = 'feria' | 'gestion'.
export async function verificarToken(cfg, token, cual) {
  const P = { proyecto: cual === 'feria' ? cfg.F : cfg.G, key: cfg.claves[cual] }; const sinSesion = () => falla(401, 'sesion', 'Tu sesión venció. Volvé a ingresar.');
  const partes = String(token || '').split('.'); if (partes.length !== 3) sinSesion();
  let hd, pl; try { hd = json(b64u(partes[0])); pl = json(b64u(partes[1])); } catch { sinSesion(); }
  const now = Math.floor(cfg.ahora() / 1000);
  if (pl.aud !== P.proyecto || pl.iss !== 'https://securetoken.google.com/' + P.proyecto) sinSesion();
  if (!(pl.exp > now) || !(pl.iat <= now + 300) || !(pl.auth_time <= now + 300) || !pl.sub || typeof pl.sub !== 'string') sinSesion();
  if (!cfg.emulador) {
    if (hd.alg !== 'RS256' || !hd.kid) sinSesion();
    const jwk = (await claves(cfg)).find((k) => k.kid === hd.kid); if (!jwk) sinSesion();
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(partes[2]), new TextEncoder().encode(partes[0] + '.' + partes[1]));
    if (!ok) sinSesion();
  }
  // Cuenta viva y sesión no revocada (lo mismo que hace verifyIdToken(token, true) del Admin SDK).
  const r = await cfg.fetch(`${cfg.idtBase}/accounts:lookup?key=${P.key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok) sinSesion();
  const u = ((await r.json()).users || [])[0];
  if (!u || u.localId !== pl.sub || u.disabled) sinSesion();
  if (u.validSince && Number(u.validSince) > Number(pl.auth_time)) sinSesion();
  return { uid: pl.sub, email: pl.email || u.email || '', nombre: pl.name || u.displayName || '' };
}

// ---------- Firestore REST ----------
function aValor(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } };
  const f = {}; for (const k of Object.keys(v)) f[k] = aValor(v[k]); return { mapValue: { fields: f } };
}
function deValor(x) {
  if (!x) return null;
  if ('stringValue' in x) return x.stringValue;
  if ('integerValue' in x) return Number(x.integerValue);
  if ('doubleValue' in x) return x.doubleValue;
  if ('booleanValue' in x) return x.booleanValue;
  if ('nullValue' in x) return null;
  if ('timestampValue' in x) return Date.parse(x.timestampValue);
  if ('arrayValue' in x) return (x.arrayValue.values || []).map(deValor);
  if ('mapValue' in x) return deCampos(x.mapValue.fields);
  return null;
}
export const deCampos = (f) => { const o = {}; for (const k of Object.keys(f || {})) o[k] = deValor(f[k]); return o; };
const aCampos = (o) => aValor(o).mapValue.fields;
const raiz = (cfg, p) => `${cfg.fsBase}/projects/${p}/databases/(default)/documents`;
const nombre = (cfg, p, ruta) => `projects/${p}/databases/(default)/documents/${ruta}`;
const cab = (token) => Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {});

// Un 404 en una lectura es "no existe"; en un commit es un error (por ejemplo, una precondición sobre un documento
// que ya no está) y nunca puede tomarse como éxito.
async function fs(cfg, metodo, url, token, cuerpo) {
  const r = await cfg.fetch(url, { method: metodo, headers: cab(token), body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const lectura = metodo === 'GET';
  if (r.status === 404 && lectura) return null;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('firestore ' + r.status + ' ' + ((d.error && d.error.status) || '') + ' ' + ((d.error && d.error.message) || '').slice(0, 200)); e.status = r.status; e.fs = d.error && d.error.status; throw e; }
  return d;
}
export async function leerDoc(cfg, p, ruta, token, tx) {
  const d = await fs(cfg, 'GET', `${raiz(cfg, p)}/${ruta.split('/').map(encodeURIComponent).join('/')}${tx ? '?transaction=' + encodeURIComponent(tx) : ''}`, token);
  return d && d.fields ? deCampos(d.fields) : d ? {} : null;
}
// Lee un documento con su versión (updateTime) para escribir después con precondición.
async function leerConVersion(cfg, p, ruta, token) {
  const d = await fs(cfg, 'GET', `${raiz(cfg, p)}/${ruta.split('/').map(encodeURIComponent).join('/')}`, token);
  return d ? { datos: d.fields ? deCampos(d.fields) : {}, ut: d.updateTime } : null;
}
export async function consulta(cfg, p, coleccion, campo, valor, token, limite = 50) {
  const d = await fs(cfg, 'POST', `${raiz(cfg, p)}:runQuery`, token, { structuredQuery: {
    from: [{ collectionId: coleccion }], where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: aValor(valor) } }, limit: limite } });
  return (d || []).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...deCampos(x.document.fields) }));
}
export async function commit(cfg, p, token, writes, tx) {
  return fs(cfg, 'POST', `${raiz(cfg, p)}:commit`, token, Object.assign({ writes }, tx ? { transaction: tx } : {}));
}
export const escribir = (cfg, p, ruta, datos, pre) => Object.assign({ update: { name: nombre(cfg, p, ruta), fields: aCampos(datos) } }, pre ? { currentDocument: pre } : {});
const borrar = (cfg, p, ruta) => ({ delete: nombre(cfg, p, ruta) });
// Escritura con la hora del servidor en un campo (las reglas lo comparan con request.time).
export const escribirConHora = (cfg, p, ruta, datos, campoHora) => ({ update: { name: nombre(cfg, p, ruta), fields: aCampos(datos) },
  updateTransforms: [{ fieldPath: campoHora, setToServerValue: 'REQUEST_TIME' }] });
// Fase 4.4: varias lecturas en UNA subsolicitud (documents:batchGet). Firestore cobra igual una lectura por
// documento, pero Cloudflare cuenta una sola subsolicitud por cada tanda de hasta `tanda` documentos.
// Devuelve un Map ruta -> datos (null si no existe). Un error de permisos o de red hace fallar la tanda entera.
export async function leerVarios(cfg, p, rutas, token, tanda = 100) {
  const out = new Map(), unicas = [...new Set(rutas)];
  for (let i = 0; i < unicas.length; i += tanda) {
    const parte = unicas.slice(i, i + tanda);
    const d = await fs(cfg, 'POST', `${raiz(cfg, p)}:batchGet`, token, { documents: parte.map((r) => nombre(cfg, p, r)) });
    for (const x of d || []) {
      if (x.found) out.set(x.found.name.split('/documents/')[1], x.found.fields ? deCampos(x.found.fields) : {});
      else if (x.missing) out.set(x.missing.split('/documents/')[1], null);
    }
  }
  for (const r of unicas) if (!out.has(r)) out.set(r, null);
  return out;
}
// Consulta en una subcolección (padre = ruta del documento padre).
export async function consultaEn(cfg, p, padre, coleccion, campo, valor, token, limite = 30) {
  const d = await fs(cfg, 'POST', `${raiz(cfg, p)}/${padre}:runQuery`, token, { structuredQuery: {
    from: [{ collectionId: coleccion }], where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: aValor(valor) } }, limit: limite } });
  return (d || []).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...deCampos(x.document.fields) }));
}

// ---------- Cuentas técnicas del marketplace (verificador; fase 4.3: cuenta de ofertas) ----------
// Cada cuenta tiene su propio lugar en la caché; un token se reutiliza hasta 5 minutos antes de vencer.
const CUENTAS = new Map();
export async function tokenCuenta(cfg, email, pass, cual, mensaje) {
  const c = CUENTAS.get(cual);
  if (c && c.exp > cfg.ahora() + 300000 && c.email === email) return c.token;
  const r = await cfg.fetch(`${cfg.idtBase}/accounts:signInWithPassword?key=${cfg.claves.feria}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: pass, returnSecureToken: true }) });
  if (!r.ok) falla(503, cual, mensaje);
  const d = await r.json();
  CUENTAS.set(cual, { token: d.idToken, exp: cfg.ahora() + Number(d.expiresIn || 3600) * 1000, email });
  return d.idToken;
}
const tokenVerificador = (cfg) => tokenCuenta(cfg, cfg.verifEmail, cfg.verifPass, 'verificador', 'La conexión con Pekeron Gestión no está disponible en este momento.');

// ---------- Límites de intentos ----------
async function limite(cfg, vt, clave, max) {
  const id = (await sha256('lim|' + clave)).slice(0, 40), ruta = 'vinculoLimites/' + id, ahora = cfg.ahora();
  const d = await leerDoc(cfg, cfg.F, ruta, vt);
  const vigente = d && d.desde > ahora - 3600000;
  return { superado: vigente && d.n >= max, sumar: () => commit(cfg, cfg.F, vt, [escribir(cfg, cfg.F, ruta, { n: vigente ? d.n + 1 : 1, desde: vigente ? d.desde : ahora })]) };
}
const muchosIntentos = () => falla(429, 'intentos', 'Demasiados intentos. Esperá una hora y probá de nuevo.');

// ---------- Gestión (solo lectura pública o con el token del administrador) ----------
async function tiendaGestion(cfg, slug) {
  const s = String(slug || '').trim().toLowerCase().replace(/^.*pekeronapp\.com\//, '').replace(/[^a-z0-9-]/g, '');
  if (!s) falla(400, 'slug', 'Escribí la dirección de tu tienda (la de tu catálogo de Pekeron).');
  const r = await leerDoc(cfg, cfg.G, 'slugs/' + s);
  if (!r || !r.sid) falla(404, 'slug', 'No encontramos una tienda de Pekeron Gestión con esa dirección.');
  return { sid: String(r.sid), slug: s };
}
export async function estadoGestion(cfg, sid) {
  const [fe, info] = await Promise.all([leerDoc(cfg, cfg.G, 'feria/' + sid), leerDoc(cfg, cfg.G, `stores/${sid}/public/info`)]);
  return { feria: fe, activa: !!(info && info.enabled && !info.susp), nombre: (info && info.name) || '' };
}
async function esAdminGestion(cfg, sid, admin, tokenGestion) {
  let m;
  try { m = await leerDoc(cfg, cfg.G, `stores/${sid}/members/${admin.uid}`, tokenGestion); }
  catch (e) { if (e.status === 403) return false; throw e; }
  return !!(m && m.role === 'admin');
}

// ---------- Acciones ----------
export const idVinculo = (sid) => 'g_' + sid;
export const vigenteV = (v, ahora) => !!(v && v.estado === 'verificado' && v.vence > ahora);
const publico = (v) => v && ({ id: v.id, sid: v.sid, slug: v.slug, estado: v.estado, vence: v.vence, verificado: v.verificado, motivo: v.motivo || '' });

export async function pedir(cfg, { token, slug, ip }) {
  const u = await verificarToken(cfg, token, 'feria');
  const vt = await tokenVerificador(cfg);
  const lu = await limite(cfg, vt, 'pedir|' + u.uid, LIMITES.pedidosHora); if (lu.superado) muchosIntentos();
  const perfil = await leerDoc(cfg, cfg.F, 'usuarios/' + u.uid, token);
  if (!perfil || !perfil.nombre) falla(400, 'perfil', 'Completá tu perfil antes de conectar tu tienda.');
  const t = await tiendaGestion(cfg, slug);
  const g = await estadoGestion(cfg, t.sid);
  if (!g.feria) falla(409, 'inscripta', 'Primero activá "Mostrar mis productos" en Pekeron Gestión (sección Marketplace).');
  if (!g.activa) falla(409, 'inactiva', 'El catálogo de esa tienda está apagado en Pekeron Gestión.');
  const v = await leerDoc(cfg, cfg.F, 'vinculos/' + idVinculo(t.sid), vt);
  const ahora = cfg.ahora();
  if (vigenteV(v, ahora) && v.uid !== u.uid) falla(409, 'ocupada', 'Esa tienda ya está conectada a otra cuenta. Un administrador puede desconectarla desde Pekeron Gestión.');
  if (vigenteV(v, ahora) && v.uid === u.uid) return { yaVinculado: true, vinculo: publico({ id: idVinculo(t.sid), ...v }) };
  await lu.sumar();
  // Un solo pedido activo por vendedor: se borran los anteriores.
  const viejos = await consulta(cfg, cfg.F, 'vinculoPedidos', 'uid', u.uid, vt, 20);
  const codigo = nuevoCodigo(), h = await hashCodigo(codigo, cfg.pimienta);
  const writes = viejos.map((x) => borrar(cfg, cfg.F, 'vinculoPedidos/' + x.id));
  writes.push(escribir(cfg, cfg.F, 'vinculoPedidos/' + h, { v: VERSION, uid: u.uid, sid: t.sid, slug: t.slug, nombre: String(perfil.nombre).slice(0, 60),
    email: enmascarar(u.email), n: nonce(), creado: ahora, vence: ahora + MIN_CODIGO }, { exists: false }));
  await commit(cfg, cfg.F, vt, writes);
  return { codigo: mostrarCodigo(codigo), vence: ahora + MIN_CODIGO, tienda: g.nombre || t.slug, slug: t.slug };
}

// Común a ver y confirmar: token de Gestión, límites, código vigente y administrador actual de ESA tienda.
async function revisarAdmin(cfg, { token, codigo, ip }) {
  const a = await verificarToken(cfg, token, 'gestion');
  const vt = await tokenVerificador(cfg);
  const la = await limite(cfg, vt, 'admin|' + a.uid, LIMITES.adminHora); if (la.superado) muchosIntentos();
  const li = await limite(cfg, vt, 'ip|' + (ip || '?'), LIMITES.ipHora); if (li.superado) muchosIntentos();
  const fallo = async (estado, cod, msg) => { await Promise.all([la.sumar(), li.sumar()]); falla(estado, cod, msg); };
  const c = normalizarCodigo(codigo);
  if (!c) await fallo(400, 'codigo', 'El código tiene 8 letras y números. Revisalo y probá de nuevo.');
  const h = await hashCodigo(c, cfg.pimienta);
  const p = await leerDoc(cfg, cfg.F, 'vinculoPedidos/' + h, vt);
  if (!p || !(p.vence > cfg.ahora())) await fallo(404, 'codigo', 'El código no es válido o ya venció. Pedile uno nuevo al vendedor.');
  if (!(await esAdminGestion(cfg, p.sid, a, token))) await fallo(403, 'admin', 'Solo un administrador de esta tienda puede conectar la cuenta.');
  return { a, vt, h, p };
}

export async function ver(cfg, x) {
  const { p } = await revisarAdmin(cfg, x);
  return { sid: p.sid, slug: p.slug, vendedor: { nombre: p.nombre, email: p.email }, uid: p.uid, fg: p.n, vence: p.vence };
}

export async function confirmar(cfg, x) {
  const { a, vt, h, p } = await revisarAdmin(cfg, x);
  const g = await estadoGestion(cfg, p.sid);
  if (!g.activa || !g.feria) falla(409, 'inactiva', 'El catálogo de la tienda está apagado o no está en el marketplace.');
  // Gestión tiene que haber guardado, con permiso de administrador, este mismo vendedor y este mismo pedido.
  if (g.feria.fu !== p.uid || g.feria.fg !== p.n) falla(409, 'gestion', 'No se pudo guardar la autorización en Pekeron Gestión. Probá de nuevo.');
  // Confirmación atómica con precondiciones (concurrencia optimista, sin bloqueos): un solo commit borra el pedido
  // exigiendo que siga igual que cuando se leyó y escribe el vínculo exigiendo que el anterior no haya cambiado.
  // Si dos confirmaciones llegan a la vez, solo una puede borrar el pedido; las demás fallan enteras y no escriben nada.
  const lp = await leerConVersion(cfg, cfg.F, 'vinculoPedidos/' + h, vt);
  if (!lp || lp.datos.n !== p.n) falla(409, 'usado', 'Ese código ya se usó.');
  const lv = await leerConVersion(cfg, cfg.F, 'vinculos/' + idVinculo(p.sid), vt);
  const prev = lv && lv.datos;
  const ahora = cfg.ahora();
  if (vigenteV(prev, ahora) && prev.uid !== p.uid) falla(409, 'ocupada', 'La tienda ya está conectada a otra cuenta. Desconectala primero.');
  const v = { v: VERSION, origen: 'gestion', sid: p.sid, slug: p.slug, uid: p.uid, estado: 'verificado', gen: ((prev && prev.gen) || 0) + 1, fg: p.n,
    por: (await sha256('admin|' + a.uid)).slice(0, 24), creado: (prev && prev.creado) || ahora, verificado: ahora, vence: ahora + DIAS_VINCULO * 864e5, cambio: ahora, motivo: '' };
  try {
    await commit(cfg, cfg.F, vt, [
      escribir(cfg, cfg.F, 'vinculos/' + idVinculo(p.sid), v, lv ? { updateTime: lv.ut } : { exists: false }),
      Object.assign(borrar(cfg, cfg.F, 'vinculoPedidos/' + h), { currentDocument: { updateTime: lp.ut } }),
    ]);
  } catch (e) {
    if (e.status === 409 || e.status === 404 || e.status === 400 || e.fs === 'ABORTED' || e.fs === 'FAILED_PRECONDITION' || e.fs === 'ALREADY_EXISTS' || e.fs === 'NOT_FOUND') falla(409, 'concurrente', 'Otra confirmación se hizo al mismo tiempo. Revisá el estado e intentá de nuevo si hace falta.');
    throw e;
  }
  return { ok: true, vinculo: publico({ id: idVinculo(p.sid), ...v }) };
}

// Decide qué hacer con un vínculo según Gestión. Nunca vuelve a 'verificado' algo que no lo está.
export function decidir(v, g, ahora) {
  if (!v || v.estado !== 'verificado') return { accion: 'nada' };
  if (!(v.vence > ahora)) return { accion: 'baja', estado: 'vencido', motivo: 'vencido' };
  if (!g.feria) return { accion: 'baja', estado: 'revocado', motivo: 'tienda-fuera' };
  if (g.feria.fu !== v.uid || g.feria.fg !== v.fg) return { accion: 'baja', estado: 'revocado', motivo: 'gestion' };
  if (!g.activa) return { accion: 'baja', estado: 'revocado', motivo: 'catalogo-apagado' };
  if (v.vence - ahora < DIAS_RENOVAR * 864e5) return { accion: 'renovar', vence: ahora + DIAS_VINCULO * 864e5 };
  return { accion: 'nada' };
}
function nuevoEstado(v, d, ahora) {
  const n = d.accion === 'renovar' ? { ...v, vence: d.vence, cambio: ahora } : { ...v, estado: d.estado, motivo: d.motivo, cambio: ahora };
  return n;
}
async function guardarVarios(cfg, vt, lista) {
  for (let i = 0; i < lista.length; i += 400) {
    await commit(cfg, cfg.F, vt, lista.slice(i, i + 400).map((w) => { const { id, ...n } = w; return escribir(cfg, cfg.F, 'vinculos/' + id, n, { exists: true }); }));
  }
}
// feria/{sid} + public/info de varias tiendas, en una tanda.
export async function estadosGestion(cfg, sids) {
  const u = [...new Set(sids)];
  const m = await leerVarios(cfg, cfg.G, u.flatMap((sid) => ['feria/' + sid, `stores/${sid}/public/info`]));
  return new Map(u.map((sid) => { const info = m.get(`stores/${sid}/public/info`);
    return [sid, { feria: m.get('feria/' + sid), activa: !!(info && info.enabled && !info.susp), nombre: (info && info.name) || '' }]; }));
}
async function aplicar(cfg, vt, id, v, d, ahora) {
  if (d.accion === 'nada') return v;
  const n = d.accion === 'renovar' ? { ...v, vence: d.vence, cambio: ahora } : { ...v, estado: d.estado, motivo: d.motivo, cambio: ahora };
  delete n.id;
  // La precondición updateTime no está disponible fácil por REST sin leer metadatos: se exige que siga existiendo
  // y las reglas impiden pasar de no-verificado a verificado sin generación nueva.
  await commit(cfg, cfg.F, vt, [escribir(cfg, cfg.F, 'vinculos/' + id, n, { exists: true })]);
  return { id, ...n };
}

export async function estado(cfg, { token }) {
  const u = await verificarToken(cfg, token, 'feria');
  const lista = await consulta(cfg, cfg.F, 'vinculos', 'uid', u.uid, token, 20);
  // Fase 4.4: Gestión se lee en una sola tanda (feria + info de todas las tiendas) y los cambios van en un solo
  // commit: el costo en subsolicitudes ya no crece con la cantidad de tiendas conectadas.
  const verif = lista.filter((v) => v.estado === 'verificado');
  const g = verif.length ? await estadosGestion(cfg, verif.map((v) => v.sid)) : new Map();
  const ahora = cfg.ahora(), out = [], cambios = [];
  for (const v of lista) {
    let w = v;
    if (v.estado === 'verificado') { const d = decidir(v, g.get(v.sid), ahora); if (d.accion !== 'nada') { w = nuevoEstado(v, d, ahora); cambios.push(w); } }
    out.push(publico(w));
  }
  if (cambios.length) await guardarVarios(cfg, await tokenVerificador(cfg), cambios);
  return { vinculos: out };
}

export async function desvincularVendedor(cfg, { token, sid }) {
  const u = await verificarToken(cfg, token, 'feria');
  const vt = await tokenVerificador(cfg), id = idVinculo(String(sid || ''));
  const v = await leerDoc(cfg, cfg.F, 'vinculos/' + id, vt);
  if (!v || v.uid !== u.uid) falla(404, 'vinculo', 'No encontramos esa conexión.');
  const w = await aplicar(cfg, vt, id, v, v.estado === 'verificado' ? { accion: 'baja', estado: 'revocado', motivo: 'vendedor' } : { accion: 'nada' }, cfg.ahora());
  return { ok: true, vinculo: publico(w) };
}

export async function desvincularGestion(cfg, { token, sid }) {
  const a = await verificarToken(cfg, token, 'gestion');
  sid = String(sid || '');
  if (!sid || !(await esAdminGestion(cfg, sid, a, token))) falla(403, 'admin', 'Solo un administrador de esta tienda puede desconectarla.');
  const vt = await tokenVerificador(cfg), id = idVinculo(sid);
  const v = await leerDoc(cfg, cfg.F, 'vinculos/' + id, vt);
  if (!v || v.estado !== 'verificado') return { ok: true };
  await aplicar(cfg, vt, id, v, { accion: 'baja', estado: 'revocado', motivo: 'gestion' }, cfg.ahora());
  return { ok: true };
}

// En el refresco del catálogo (/api/gestion): revisa todos los vínculos verificados. feriaPorSid = docs feria/{sid}
// ya leídos en ese refresco; activas = Set de sid con catálogo encendido.
export async function revisarTodos(cfg, { feriaPorSid, activas }) {
  if (!habilitado(cfg)) return { revisados: 0 };
  const vt = await tokenVerificador(cfg);
  const lista = await consulta(cfg, cfg.F, 'vinculos', 'estado', 'verificado', vt, 500);
  const ahora = cfg.ahora(), cambios = [];
  for (const v of lista) {
    const d = decidir(v, { feria: feriaPorSid[v.sid] || null, activa: activas.has(v.sid) }, ahora);
    if (d.accion !== 'nada') cambios.push(nuevoEstado(v, d, ahora));
  }
  if (cambios.length) await guardarVarios(cfg, vt, cambios);       // fase 4.4: un commit, no uno por vínculo
  return { revisados: lista.length, cambios: cambios.length };
}

// Para la fase 4.3: comprobación EN VIVO (sin caché) antes de aceptar una oferta con un producto de Gestión.
export async function vinculoVigente(cfg, uid, sid) {
  const vt = await tokenVerificador(cfg);
  const v = await leerDoc(cfg, cfg.F, 'vinculos/' + idVinculo(sid), vt);
  if (!v || v.uid !== uid) return false;
  return decidir(v, await estadoGestion(cfg, sid), cfg.ahora()).accion !== 'baja' && vigenteV(v, cfg.ahora());
}
