// Compartir una tienda, un producto o un link de campaña (fase 4.5): compartir del celular, WhatsApp, copiar el link y
// un código QR para imprimir o mandar como imagen. El QR se arma en el celular (js/lib/qr.js): sin servicios externos.
import { esc } from './util.js';
import { hoja, toast } from './dom.js';
import { qrCanvas } from './qr.js';

export function compartir({ titulo, texto = '', url, archivo = 'pekeron-qr' }) {
  const { el } = hoja(`<div class="compartir">
      <div class="compartir-qr" data-qr aria-label="Código QR de ${esc(titulo)}"></div>
      <p class="txt-sec compartir-url">${esc(url)}</p>
      <div class="compartir-btns">
        ${navigator.share ? '<button class="btn btn-pri" data-c="share">Compartir</button>' : ''}
        <a class="btn btn-wa" data-c="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent((texto ? texto + ' ' : '') + url)}">WhatsApp</a>
        <button class="btn btn-sec" data-c="copiar">Copiar link</button>
        <button class="btn btn-sec" data-c="qr">Descargar QR</button>
      </div>
      <p class="txt-sec compartir-ayuda">Imprimí el QR y pegalo en tu local o en tus bolsas: al escanearlo, abren directo en Pekeron.</p>
    </div>`, { titulo });
  let cv = null;
  try { cv = qrCanvas(url, 640, 3, '#0B1F5C'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Código QR'); el.querySelector('[data-qr]').append(cv); } catch { /* sin canvas */ }
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', async (e) => {
    const c = b.dataset.c;
    if (c === 'share') { e.preventDefault(); try { await navigator.share({ title: titulo, text: texto, url }); } catch { /* cancelado */ } }
    else if (c === 'copiar') { try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { toast('No se pudo copiar el link en este navegador.', 'error'); } }
    else if (c === 'qr' && cv) { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = archivo.replace(/[^a-z0-9-]+/gi, '-').toLowerCase() + '.png'; a.click(); }
  }));
}
