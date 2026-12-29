import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
# Fase 4.5: denuncias, panel de administración, moderación y textos legales (modo prueba local, celular y escritorio).
import asyncio, re
from playwright.async_api import async_playwright
U = "http://localhost:8080/"
R = []
def chk(c, t, det=''): R.append(bool(c)); print(('OK  ' if c else 'MAL ') + t + (f' — {det}' if det else ''))
D = "(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();%s})()"
async def js(pg, code): return await pg.evaluate(D % code)
async def ir(pg, h, t=1000):
    await pg.goto(U + "#" + h); await pg.wait_for_timeout(t)
    if await pg.locator(".fund-cele .btn-link").count(): await pg.locator(".fund-cele .btn-link").first.evaluate("b=>b.click()"); await pg.wait_for_timeout(200)
async def clic(pg, sel): await pg.locator(sel).first.evaluate("b=>b.click()")
async def recorrido(b, ancho, alto, movil):
    c = await b.new_context(viewport={"width": ancho, "height": alto}, is_mobile=movil, has_touch=movil); pg = await c.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept("Estafas reiteradas")))
    tam = f'{ancho}px'
    await pg.goto(U + "#inicio"); await pg.wait_for_timeout(1000)
    if await pg.locator(".aviso-btn").count(): await clic(pg, ".aviso-btn"); await pg.wait_for_selector(".aviso-btn", state="detached", timeout=30000)
    zap = await js(pg, "const l=await d.listar({});return l.find(p=>p.titulo.startsWith('Zapatillas')).id")
    # Sin cuenta: denunciar pide ingresar
    await ir(pg, "producto-" + zap); await clic(pg, "[data-denunciar]"); await pg.wait_for_timeout(500)
    chk('ingresar' in pg.url, f'[{tam}] denunciar sin cuenta lleva a ingresar')
    # Registro de comprador y denuncia
    await ir(pg, "registro-particular"); await pg.fill("#r-nombre", "Ana Denunciante"); await pg.fill("#r-wa", "381 555 0001"); await pg.fill("#u-loc", "San Miguel de Tucumán")
    await clic(pg, "#app button[type=submit]"); await pg.wait_for_timeout(1200)
    await ir(pg, "producto-" + zap); await clic(pg, "[data-denunciar]"); await pg.wait_for_timeout(400)
    chk(await pg.locator(".hoja input[name=motivo]").count() == 6, f'[{tam}] hoja de denuncia con 6 motivos')
    await clic(pg, ".hoja input[value=estafa]"); await pg.fill("#den-det", "Pide seña por adelantado"); await clic(pg, ".hoja [data-enviar]"); await pg.wait_for_timeout(700)
    chk('Recibimos tu denuncia' in await pg.locator("#toast").inner_text(), f'[{tam}] denuncia enviada')
    await clic(pg, "[data-denunciar]"); await pg.wait_for_timeout(300); await clic(pg, ".hoja input[value=otro]"); await clic(pg, ".hoja [data-enviar]"); await pg.wait_for_timeout(600)
    chk('Ya denunciaste' in await pg.locator("#toast").inner_text(), f'[{tam}] no se puede denunciar dos veces')
    # Sin permiso: el panel no se muestra
    await ir(pg, "admin"); chk('solo para el equipo' in (await pg.locator("#app").inner_text()).lower(), f'[{tam}] #admin sin permiso muestra aviso')
    await ir(pg, "cuenta"); chk(await pg.locator("a[href='#admin']").count() == 0, f'[{tam}] Cuenta no muestra Administración a quien no es admin')
    # Con permiso (modo local): indicadores, denuncias, ocultar y suspender
    await pg.evaluate("localStorage.setItem('feria.demoAdmin','1')")
    await ir(pg, "inicio", 600); await ir(pg, "cuenta", 1500); chk(await pg.locator("a[href='#admin']").count() == 1, f'[{tam}] Cuenta muestra Administración al admin')
    await ir(pg, "admin", 1300); txt = await pg.locator("#app").inner_text()
    chk('Usuarios registrados' in txt and 'Denuncias pendientes' in txt, f'[{tam}] resumen con indicadores')
    m = re.search(r'(\d+)\s*Denuncias pendientes', txt); chk(m and m.group(1) == '1', f'[{tam}] cuenta 1 denuncia', m.group(0) if m else txt[:80])
    await clic(pg, "[data-tab=denuncias]"); await pg.wait_for_timeout(900)
    chk('Posible estafa' in await pg.locator("#app").inner_text(), f'[{tam}] lista de denuncias con motivo')
    await clic(pg, "[data-acc=ocultar]"); await pg.wait_for_timeout(400); await clic(pg, ".hoja [data-si]"); await pg.wait_for_timeout(800)
    oc = await js(pg, f"const p=await d.publicacion('{zap}');return [p.oculta,p.disponibilidad]")
    chk(oc == [True, 'pausada'], f'[{tam}] ocultar: pausada + oculta', str(oc))
    await clic(pg, "[data-acc=suspender]"); await pg.wait_for_timeout(800)
    await clic(pg, "[data-tab=suspendidos]"); await pg.wait_for_timeout(800)
    chk('Estafas reiteradas' in await pg.locator("#app").inner_text(), f'[{tam}] cuenta suspendida listada con motivo')
    await clic(pg, "[data-reactivar]"); await pg.wait_for_timeout(600)
    chk(await pg.locator("[data-reactivar]").count() == 0, f'[{tam}] reactivar cuenta')
    await clic(pg, "[data-tab=denuncias]"); await pg.wait_for_timeout(700); await clic(pg, "[data-acc=descartar]"); await pg.wait_for_timeout(600)
    chk('No hay denuncias pendientes' in await pg.locator("#app").inner_text(), f'[{tam}] descartar denuncia')
    # Moderación desde el producto: destacar y volver a mostrar
    await ir(pg, "producto-" + zap, 1300)
    chk(await pg.locator("[data-adm=dest]").count() == 1, f'[{tam}] el admin ve la barra de moderación en el producto (aunque esté oculto)')
    await clic(pg, "[data-adm=ocul]"); await pg.wait_for_timeout(600); await clic(pg, "[data-adm=dest]"); await pg.wait_for_timeout(600)
    est = await js(pg, f"const p=await d.publicacion('{zap}');return [p.oculta,p.disponibilidad,p.destacada]")
    chk(est == [False, 'disponible', True], f'[{tam}] volver a mostrar y destacar', str(est))
    await ir(pg, "admin"); await clic(pg, "[data-tab=destacadas]"); await pg.wait_for_timeout(800)
    chk('Zapatillas' in await pg.locator("#app").inner_text(), f'[{tam}] destacada listada')
    # Anuncios del panel aparecen en Actividad
    await clic(pg, "[data-tab=anuncios]"); await pg.wait_for_timeout(600)
    await pg.fill("[name=t0]", "Feria de verano"); await pg.fill("[name=x0]", "Publicá tus ofertas de temporada"); await pg.fill("[name=l0]", "#publicar")
    await clic(pg, "[data-g]"); await pg.wait_for_timeout(600)
    chk('Feria de verano' in (await pg.evaluate("localStorage.getItem('feria.demo.anuncios')") or ''), f'[{tam}] anuncios guardados', await pg.locator("#toast").inner_text())
    await ir(pg, "notificaciones", 1500); await clic(pg, "[data-tab=destacadas]"); await pg.wait_for_timeout(700); chk('Feria de verano' in await pg.locator("#app").inner_text(), f'[{tam}] el anuncio del panel aparece en Actividad')
    # Campaña: links y QR con el dominio principal
    await ir(pg, "admin"); await clic(pg, "[data-tab=campana]"); await pg.wait_for_timeout(600)
    chk('feria.pekeronapp.com/#registro-comercio' in await pg.locator("#app").inner_text(), f'[{tam}] campaña: link de registro de vendedores')
    await clic(pg, "[data-qr=registro-comercio]"); await pg.wait_for_timeout(500)
    chk(await pg.locator(".hoja .compartir-qr canvas").count() == 1, f'[{tam}] campaña: QR dibujado')
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
    await ir(pg, "producto-" + zap, 1000); await clic(pg, "[data-compartir]"); await pg.wait_for_timeout(500)
    chk(await pg.locator(".hoja .compartir-qr canvas").count() == 1 and await pg.locator(".hoja [data-c=copiar]").count() == 1, f'[{tam}] compartir producto con QR y copiar link')
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
    # Textos legales
    for pag, t in [('terminos', 'no procesa pagos'), ('privacidad', '25.326'), ('normas', 'prohibido'), ('seguro', 'No mandes señas')]:
        await ir(pg, "legal-" + pag, 600); chk(t.lower() in (await pg.locator("#app").inner_text()).lower(), f'[{tam}] legal: {pag}')
    over = await pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
    chk(not over, f'[{tam}] sin desborde horizontal')
    chk(not errs, f'[{tam}] sin errores de JavaScript', '; '.join(errs)[:200])
    await c.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        await recorrido(b, 390, 844, True)
        await recorrido(b, 1280, 860, False)
        await b.close()
    print(f"\n{sum(R)}/{len(R)} OK"); raise SystemExit(0 if all(R) else 1)
asyncio.run(main())
