// Ofertas con productos de Pekeron Gestión (fase 4.3).
// Con datos reales: /api/ofertas/* con el token de la sesión. El navegador solo dice qué producto (sid + k) y el
// mensaje; el servidor verifica todo, calcula el precio y escribe la oferta (ver servidor/ofertas.js).
// En modo prueba local: se simula en este navegador con el catálogo de ejemplo (datos/demo-gestion.js).
import { normalizar } from '../lib/util.js';

async function api(base, accion, cuerpo = {}) {
  const token = await base.auth.token();
  if (!token) throw new Error('Tenés que ingresar primero.');
  let r;
  try {
    r = await fetch('/api/ofertas/' + accion, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(cuerpo) });
  } catch { throw new Error('Sin conexión. Probá de nuevo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'No se pudo completar. Probá de nuevo.'); e.codigo = d.codigo || ''; throw e; }
  return d;
}

function real(base) {
  return {
    enviar: (comprador, version, d) => api(base, 'enviar', { comprador, version, sid: d.sid, k: d.k, mensaje: d.mensaje || '' }),
    estado: (ids) => api(base, 'estado', Array.isArray(ids) ? { ids: ids.slice(0, 30) } : {}),
  };
}

// ---- Modo prueba: mismos controles que el servidor, con el catálogo de ejemplo y los vínculos simulados ----
const vinculos = (uid) => { try { return (JSON.parse(localStorage.getItem('feria.vinculo.' + uid) || '{}').vinculos) || []; } catch { return []; } };
const falla = (codigo, msj) => { const e = new Error(msj); e.codigo = codigo; throw e; };
function local(base, catalogo) {
  const buscar = async (sid, k) => (await catalogo()).publicaciones.find((p) => p.sid === sid && p.gk === k) || null;
  const vinculoOk = (uid, sid) => vinculos(uid).some((v) => v.sid === sid && v.estado === 'verificado' && v.vence > Date.now());
  return {
    async enviar(comprador, version, d) {
      const u = base.auth.actual(); if (!u) falla('sesion', 'Tenés que ingresar primero.');
      if (String(d.mensaje || '').length > 300) falla('datos', 'El mensaje admite hasta 300 caracteres.');
      if (!vinculoOk(u.uid, d.sid)) falla('vinculo', 'La conexión con esa tienda venció o se desconectó. Volvé a conectarla desde Mi negocio.');
      const s = await base.solicitudDe(comprador);
      if (!s) falla('solicitud', 'Esta solicitud ya se cerró o venció.');
      const p = await buscar(d.sid, d.k);
      if (!p) falla('producto', 'Ese producto ya no está disponible.');
      const canal = (x) => [x.provincia, x.localidad, x.categoria].map(normalizar).join('|');
      if (canal(p) !== canal(s)) falla('zona', 'Esa tienda no está en la zona o categoría que pidió el comprador.');
      if (s.talle && !p.variantes.talles.some((z) => normalizar(z) === normalizar(s.talle))) falla('talle', `No hay talle ${s.talle} publicado para ese producto.`);
      const oferta = { producto: p.id, precio: p.precio, mensaje: String(d.mensaje || '').trim(), sid: d.sid, k: d.k, slug: p.tienda, tienda: p.tiendaNombre,
        titulo: p.titulo, localidad: p.localidad, provincia: p.provincia, categoria: p.categoria, wa: p.whatsapp, talle: s.talle || '', recargo: 0 };
      if (s.presupuesto && p.precio > s.presupuesto) falla('presupuesto', 'El precio de tu catálogo supera el presupuesto del comprador.');
      await base.guardarOfertaGestion(comprador, version, oferta);
      return { ok: true, oferta: { id: 'g_' + d.sid, precio: p.precio, recargo: 0, tienda: p.tiendaNombre, titulo: p.titulo, producto: p.id } };
    },
    async estado(ids) {
      const s = await base.miSolicitud(); if (!s) return { ofertas: [] };
      let ofertas = [], despues = '';
      do { const l = await base.misOfertasRecibidas(s.version, despues); ofertas.push(...l); despues = l.mas ? l.ultimo : ''; } while (despues);
      ofertas = ofertas.filter((o) => o.origen === 'gestion' && (!ids || ids.includes(o.id))).slice(0, 30);
      // Simulación de error temporal para las pruebas: localStorage 'feria.demoGestion.caido' = '1'.
      let caido = false; try { caido = localStorage.getItem('feria.demoGestion.caido') === '1'; } catch { /* nada */ }
      return { ofertas: await Promise.all(ofertas.map(async (o) => {
        if (caido) return { id: o.id, estado: 'sin-verificar', disponible: false, motivo: 'verificacion' };
        if (!vinculoOk(o.vendedor, o.sid)) return { id: o.id, estado: 'no-disponible', disponible: false, motivo: 'vinculo' };
        const p = await buscar(o.sid, o.k);
        if (!p) return { id: o.id, estado: 'no-disponible', disponible: false, motivo: 'producto' };
        if (o.talle && !p.variantes.talles.some((z) => normalizar(z) === normalizar(o.talle))) return { id: o.id, estado: 'no-disponible', disponible: false, motivo: 'talle' };
        return { id: o.id, estado: 'disponible', disponible: true, motivo: '', producto: p.id };
      })) };
    },
  };
}

export const crearOfertasGestion = (base, catalogo) => (base.modo === 'firebase' ? real(base) : local(base, catalogo));
