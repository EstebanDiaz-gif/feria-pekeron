import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
import asyncio
from playwright.async_api import async_playwright
U="http://localhost:8080/"
async def js_click(pg, sel): await pg.locator(sel).first.evaluate("b=>b.click()")
async def registrar(pg, tipo, nombre, wa):
    await pg.goto(U+"#registro-"+tipo); await pg.wait_for_selector("#r-nombre")
    await pg.fill("#r-nombre",nombre); await pg.fill("#r-wa",wa); await pg.fill("#u-loc","San Miguel de Tucumán")
    await js_click(pg,"#app button[type=submit]"); await pg.wait_for_timeout(900)
    if await pg.locator(".fund-cele .btn-link").count(): await js_click(pg,".fund-cele .btn-link")
async def salir(pg):
    await pg.goto(U+"#cuenta"); await pg.wait_for_selector("[data-salir]"); await js_click(pg,"[data-salir]"); await pg.wait_for_timeout(600)
async def entrar(pg, nombre):
    await pg.goto(U+"#ingresar"); await pg.wait_for_selector(".perfil-btn")
    await pg.locator(".perfil-btn", has_text=nombre).first.evaluate("b=>b.click()"); await pg.wait_for_timeout(1200)
async def campana(pg):
    await pg.wait_for_timeout(600)
    return await pg.eval_on_selector("[data-campana]","e=>e.hidden?0:Number(e.textContent)")
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        c=await b.new_context(viewport={"width":390,"height":844},is_mobile=True,device_scale_factor=2)
        pg=await c.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)))
        await pg.route("**/wa.me/**", lambda r: r.fulfill(status=200, body="wa"))
        # vendedor publica
        await registrar(pg,"particular","Vende Tito","381 512 3456")
        await pg.goto(U+"#publicar"); await pg.wait_for_selector("#p-tit")
        await pg.fill("#p-tit","Zapatillas blancas urbanas"); await pg.select_option("#p-cat","ropa"); await pg.select_option("#p-sub","Zapatillas"); await pg.fill("#p-precio","45000")
        await js_click(pg,"[data-siguiente]"); await pg.wait_for_timeout(200)
        await pg.set_input_files("[data-archivo]",["/tmp/zapa.jpg"]); await pg.wait_for_selector(".foto-mini")
        await js_click(pg,"[data-siguiente]"); await pg.wait_for_timeout(200)
        if await pg.locator("[data-rapido=talles][data-val='39']").count(): await js_click(pg,"[data-rapido=talles][data-val='39']")
        await js_click(pg,"[data-siguiente]"); await pg.wait_for_timeout(200); await js_click(pg,"[data-siguiente]")
        await pg.wait_for_selector(".detalle-precio", timeout=8000)
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await pg.wait_for_timeout(400)
        await salir(pg)
        # comprador pide
        await registrar(pg,"particular","Ana Compra","381 555 0000")
        await pg.goto(U+"#solicitar"); await pg.wait_for_selector("#so-titulo")
        await pg.fill("#so-titulo","zapatillas blancas"); await pg.select_option("#so-cat","ropa"); await pg.fill("#so-talle","39"); await pg.fill("#so-pres","50000")
        await js_click(pg,"[data-solicitud] button[type=submit]"); await pg.wait_for_timeout(1500)
        print("1) comprador · campana tras su propia solicitud:", await campana(pg))
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await pg.wait_for_timeout(400)
        print("   oportunidades propias en ventas:", await pg.evaluate("document.body.innerText.includes('Nueva oportunidad')"))
        await salir(pg)
        # vendedor entra: campana con la oportunidad
        await entrar(pg,"Vende Tito"); n=await campana(pg)
        print("2) vendedor · campana al entrar:", n)
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await js_click(pg,"[data-tab=ventas]"); await pg.wait_for_timeout(400)
        print("   ventas:", [t.split('\n')[0] for t in await pg.locator(".notif-txt").all_inner_texts()])
        await pg.goto(U+"#inicio"); print("   campana después de verlas:", await campana(pg))
        await pg.goto(U+"#oportunidades"); await pg.wait_for_timeout(1800)
        await js_click(pg,"[data-abrir]"); await pg.fill("[data-oferta] textarea","Las tengo, entrego en el centro"); await js_click(pg,"[data-oferta] button[type=submit]"); await pg.wait_for_timeout(1500)
        print("3) vendedor · campana tras ofertar:", await campana(pg))
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await js_click(pg,"[data-tab=ventas]"); await pg.wait_for_timeout(400)
        print("   ventas:", [t.split('\n')[0] for t in await pg.locator(".notif-txt").all_inner_texts()])
        await pg.screenshot(path="capturas/campana-vendedor.png")
        await salir(pg)
        # comprador: aviso de oferta; lo leído de la otra cuenta no se mezcla
        await entrar(pg,"Ana Compra"); n=await campana(pg)
        print("4) comprador · campana al entrar:", n)
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await js_click(pg,"[data-tab=compras]"); await pg.wait_for_timeout(400)
        print("   compras:", [t.replace('\n',' | ') for t in await pg.locator(".notif-txt").all_inner_texts()])
        await pg.screenshot(path="capturas/campana-comprador.png")
        await pg.goto(U+"#solicitar"); await pg.wait_for_timeout(1500); await js_click(pg,"[data-cerrar-sol]"); await pg.wait_for_timeout(1200)
        await pg.goto(U+"#notificaciones"); await pg.wait_for_selector(".seg-tabs"); await js_click(pg,"[data-tab=compras]"); await pg.wait_for_timeout(400)
        print("5) tras cerrar · ofertas en compras:", await pg.evaluate("document.body.innerText.includes('Recibiste una oferta')"))
        # contar lecturas: abrir notificaciones varias veces seguidas no vuelve a pedir
        calls = await pg.evaluate("""async () => { const C = await import('./js/lib/campana.js'); const t0 = C._estado().at;
            location.hash='#inicio'; await new Promise(r=>setTimeout(r,500)); location.hash='#notificaciones'; await new Promise(r=>setTimeout(r,800));
            return t0 === C._estado().at; }""")
        print("6) reabrir notificaciones usa lo guardado (sin leer de nuevo):", calls)
        # volver a la app (visibilitychange) dentro del TTL no lee
        same = await pg.evaluate("""async () => { const C = await import('./js/lib/campana.js'); const t0 = C._estado().at;
            document.dispatchEvent(new Event('visibilitychange')); await new Promise(r=>setTimeout(r,500)); return t0 === C._estado().at; }""")
        print("7) volver a la app dentro de 3 min no lee de nuevo:", same)
        keys = await pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('feria.notif.visto') || k.startsWith('feria.ofertas'))")
        print("8) claves por cuenta:", keys)
        print("errores:", errs); await b.close()
asyncio.run(main())
