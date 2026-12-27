# Fase 4.2 en el navegador (modo prueba local): conectar la tienda de Gestión desde Mi negocio, ver el código,
# confirmar (simulado en modo prueba), desconectar. Celular y escritorio, con capturas.
# Uso: python3 -m http.server 8080 (raíz del repo) y python3 test/e2e/vinculo_e2e.py
import asyncio, os, re, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import U, sembrar, cerrar_capas, AQUI
CAP = os.path.join(AQUI, 'capturas'); os.makedirs(CAP, exist_ok=True)
res = []
def ok(c, m): res.append(bool(c)); print(('OK   ' if c else 'FALLA') + ' ' + m)

async def correr(pw, ancho, alto, et):
    b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = await b.new_page(viewport={'width': ancho, 'height': alto})
    errores = []; pg.on('pageerror', lambda e: errores.append(str(e)))
    await pg.route(lambda u: not u.startswith('http://localhost'), lambda r: r.abort())
    ids = await sembrar(pg)
    await pg.evaluate(f"(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{ids['v1']}')}})()")
    await pg.goto(U + '#panel'); await pg.wait_for_timeout(1500); await cerrar_capas(pg)
    sec = pg.locator('#vinc')
    await sec.scroll_into_view_if_needed()
    t = await sec.inner_text()
    ok('Pekeron Gestión' in t and 'Conectar mi tienda' in t, f'{et}: Mi negocio ofrece conectar la tienda')
    await pg.screenshot(path=f'{CAP}/vinculo-{et}-1-panel.png', full_page=False)
    await pg.click('[data-conectar]'); await pg.wait_for_timeout(400)
    ok(await pg.locator('.hoja #vinc-slug').count() == 1, f'{et}: se abre la hoja con el paso 1')
    await pg.click('[data-pedir]'); await pg.wait_for_timeout(300)
    ok('Escribí la dirección' in await pg.locator('.hoja').inner_text(), f'{et}: valida la dirección vacía')
    await pg.fill('#vinc-slug', 'pekeronapp.com/Tienda-Norte'); await pg.click('[data-pedir]'); await pg.wait_for_timeout(500)
    cod = await pg.locator('[data-cod]').inner_text()
    ok(re.fullmatch(r'[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}', cod), f'{et}: muestra un código válido ({cod})')
    ok('Vence en' in await pg.locator('[data-reloj]').inner_text(), f'{et}: cuenta regresiva')
    ok('Ajustes → Feria Pekerón' in await pg.locator('.hoja').inner_text(), f'{et}: explica dónde confirmarlo en Gestión')
    await pg.screenshot(path=f'{CAP}/vinculo-{et}-2-codigo.png')
    # sin desbordes en la hoja
    desb = await pg.evaluate("(()=>{const h=document.querySelector('.hoja');return h.scrollWidth-h.clientWidth})()")
    ok(desb <= 1, f'{et}: la hoja no desborda ({desb}px)')
    await pg.click('[data-revisar]'); await pg.wait_for_timeout(400)
    ok('Todavía no lo confirmaron' in await pg.locator('#toast').inner_text(), f'{et}: "Ya lo confirmé" avisa si todavía no')
    await pg.click('[data-simular]'); await pg.wait_for_timeout(900)
    ok(await pg.locator('.hoja').count() == 0, f'{et}: al confirmarse se cierra la hoja')
    t = await sec.inner_text()
    ok('Conectada: tienda-norte' in t, f'{et}: Mi negocio muestra la tienda conectada')
    await sec.scroll_into_view_if_needed(); await pg.screenshot(path=f'{CAP}/vinculo-{et}-3-conectada.png')
    await pg.click('[data-desc]'); await pg.wait_for_timeout(300); await pg.click('.hoja [data-si]'); await pg.wait_for_timeout(800)
    t = await sec.inner_text()
    ok('Se cortó la conexión' in t and 'la desconectaste vos' in t and 'Conectar mi tienda' in t, f'{et}: al desconectar explica el motivo y ofrece volver a conectar')
    await sec.scroll_into_view_if_needed(); await pg.screenshot(path=f'{CAP}/vinculo-{et}-4-desconectada.png')
    # un particular sin vínculo no ve la sección
    await pg.evaluate(f"(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{ids['v3']}')}})()")
    await pg.goto(U + '#inicio'); await pg.goto(U + '#panel'); await pg.wait_for_timeout(1200)
    ok(await pg.locator('#vinc').count() == 0, f'{et}: a un vendedor particular no se le muestra')
    ok(not errores, f'{et}: sin errores de JavaScript {errores[:2]}')
    await b.close()

async def main():
    async with async_playwright() as pw:
        await correr(pw, 390, 844, 'movil')
        await correr(pw, 1280, 860, 'escritorio')
    print('%d/%d' % (sum(res), len(res))); sys.exit(0 if all(res) else 1)
asyncio.run(main())
