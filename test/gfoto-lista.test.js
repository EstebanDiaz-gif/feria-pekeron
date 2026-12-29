// Fase 4.5: fotos de la lista de precios de un almacén (/api/gfoto?L=1) en 2 subsolicitudes, no una por bloque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { campos, fetchFirestore } from './ayuda/firestore.js';
import { onRequestGet } from '../functions/api/gfoto.js';

test('lista con 20 bloques de fotos: la foto del último bloque se obtiene con 2 subsolicitudes', async () => {
  const docs = { 'stores/s1/public/lista': campos({ ni: 20 }) };
  for (let b = 0; b < 20; b++) docs[`stores/s1/public/lista_i${b}`] = campos({ f: [{ i: 'x' + b, f: 'data:image/webp;base64,UklGRg==' }] });
  const pedidas = []; let llamadas = 0;
  const base = fetchFirestore(docs, [], pedidas);
  const f = globalThis.fetch; globalThis.fetch = async (...a) => { llamadas++; return base(...a); };
  try {
    const r = await onRequestGet({ request: new Request('https://feria.pekeronapp.com/api/gfoto?s=s1&L=1&h=abc&k=x19'), env: {} });
    assert.equal(r.status, 200);
    assert.equal(llamadas, 2, 'cabecera + una tanda con todos los bloques');
    assert.equal(pedidas.filter((x) => x.includes('lista_i')).length, 20);
  } finally { globalThis.fetch = f; }
});
