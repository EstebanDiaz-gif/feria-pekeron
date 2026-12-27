// Conexión de la cuenta con una tienda de Pekeron Gestión (fase 4.2).
// Con datos reales: /api/vinculo/* con el token de la sesión (el servidor verifica todo, ver servidor/vinculo.js).
// En modo prueba local: se simula en este navegador (nunca toca Gestión ni el servidor).

async function api(base, accion, cuerpo = {}) {
  const token = await base.auth.token();
  if (!token) throw new Error('Tenés que ingresar primero.');
  let r;
  try {
    r = await fetch('/api/vinculo/' + accion, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(cuerpo) });
  } catch { throw new Error('Sin conexión. Probá de nuevo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'No se pudo completar. Probá de nuevo.'); e.codigo = d.codigo || ''; throw e; }
  return d;
}

function real(base) {
  return {
    simulado: false,
    estado: () => api(base, 'estado'),
    pedir: (slug) => api(base, 'pedir', { slug }),
    desvincular: (sid) => api(base, 'desvincular', { sid }),
  };
}

// ---- Modo prueba ----
const clave = (base) => 'feria.vinculo.' + ((base.auth.actual() || {}).uid || 'anon');
const leer = (base) => { try { return JSON.parse(localStorage.getItem(clave(base)) || '{}'); } catch { return {}; } };
const guardar = (base, d) => { try { localStorage.setItem(clave(base), JSON.stringify(d)); } catch { /* nada */ } };
const ALF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function local(base) {
  const yo = () => { if (!base.auth.actual()) throw new Error('Tenés que ingresar primero.'); };
  return {
    simulado: true,
    async estado() {
      yo(); const d = leer(base), ahora = Date.now();
      for (const v of d.vinculos || []) if (v.estado === 'verificado' && v.vence <= ahora) Object.assign(v, { estado: 'vencido', motivo: 'vencido' });
      if (d.pedido && d.pedido.vence <= ahora) delete d.pedido;
      guardar(base, d);
      return { vinculos: d.vinculos || [], pedido: d.pedido || null };
    },
    async pedir(slug) {
      yo(); const s = String(slug || '').trim().toLowerCase().replace(/^.*pekeronapp\.com\//, '').replace(/[^a-z0-9-]/g, '');
      if (!s) throw new Error('Escribí la dirección de tu tienda (la de tu catálogo de Pekeron).');
      const d = leer(base);
      if ((d.vinculos || []).some((v) => v.slug === s && v.estado === 'verificado')) return { yaVinculado: true };
      const b = crypto.getRandomValues(new Uint8Array(8)); let c = ''; for (const x of b) c += ALF[x & 31];
      d.pedido = { codigo: c.slice(0, 4) + '-' + c.slice(4), slug: s, tienda: s, vence: Date.now() + 10 * 60000 };
      guardar(base, d);
      return d.pedido;
    },
    async desvincular(sid) {
      yo(); const d = leer(base);
      for (const v of d.vinculos || []) if (v.sid === sid && v.estado === 'verificado') Object.assign(v, { estado: 'revocado', motivo: 'vendedor' });
      guardar(base, d); return { ok: true };
    },
    // Solo en modo prueba: hace de cuenta que un administrador confirmó el código en Pekeron Gestión.
    async simularConfirmacion() {
      const d = leer(base); if (!d.pedido) throw new Error('No hay ningún código pendiente.');
      const sid = 'prueba-' + d.pedido.slug;
      d.vinculos = (d.vinculos || []).filter((v) => v.sid !== sid);
      d.vinculos.push({ id: 'g_' + sid, sid, slug: d.pedido.slug, estado: 'verificado', vence: Date.now() + 7 * 864e5, verificado: Date.now(), motivo: '' });
      delete d.pedido; guardar(base, d); return { ok: true };
    },
  };
}

export const crearVinculo = (base) => (base.modo === 'firebase' ? real(base) : local(base));
