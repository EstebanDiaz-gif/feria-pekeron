# Fase 4.3 en el navegador (modo prueba local, catálogo de Gestión de ejemplo): un comerciante con DOS tiendas de
# Gestión conectadas responde una solicitud con productos de su catálogo (sin cargar precio ni fotos) y también con
# una publicación propia; el comprador ve las ofertas, las no disponibles aparte y las coincidencias aparte.
# Revoca un vínculo, oculta un producto, cierra la solicitud mientras el vendedor envía. Celular y escritorio.
# Uso: python3 -m http.server 8080 (raíz del repo) y python3 test/e2e/ofertas_gestion_e2e.py
import asyncio, os, json, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import U, sembrar, cerrar_capas, jsclick, AQUI
CAP = os.path.join(AQUI, 'capturas'); os.makedirs(CAP, exist_ok=True)
res = []
def ok(c, m): res.append(bool(c)); print(('OK   ' if c else 'FALLA') + ' ' + m)

async def como(pg, uid):
    await pg.evaluate(f"(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{uid}')}})()")

async def vinculos(pg, uid, lista):
    v = [{'id': 'g_' + s, 'sid': s, 'slug': s.replace('prueba-', ''), 'estado': e, 'vence': 4102444800000, 'verificado': 1, 'motivo': '' if e == 'verificado' else 'vendedor'} for s, e in lista]
    await pg.evaluate("([k,v])=>localStorage.setItem(k, JSON.stringify({vinculos:v}))", ['feria.vinculo.' + uid, v])

async def ir(pg, h, ms=1400):
    await pg.goto(U + '#inicio'); await pg.goto(U + h); await pg.wait_for_timeout(ms); await cerrar_capas(pg)

async def elegir(pg, i, texto):
    v = await pg.evaluate("([i,t])=>[...document.querySelectorAll('#of-prod-'+i+' option')].find(o=>o.textContent.includes(t))?.value", [i, texto])
    await pg.select_option(f'#of-prod-{i}', v); await pg.wait_for_timeout(150)

async def correr(pw, ancho, alto, et):
    b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = await b.new_page(viewport={'width': ancho, 'height': alto})
    errores = []; pg.on('pageerror', lambda e: errores.append(str(e)))
    await pg.route(lambda u: not u.startswith('http://localhost'), lambda r: r.abort())
    sh = lambda n: pg.screenshot(path=f'{CAP}/ofertas-gestion-{et}-{n}.png')
    ids = await sembrar(pg)
    await pg.evaluate("localStorage.setItem('feria.demoGestion','1')")
    vend = ids['v1']                                   # Tienda Norte: publicaciones propias + 2 tiendas de Gestión
    await vinculos(pg, vend, [('prueba-urbana', 'verificado'), ('prueba-urbana-centro', 'verificado')])
    # Comprador con una solicitud: zapatillas blancas, talle 40, hasta $80.000
    comp = await pg.evaluate("""(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();
      const u=await d.auth.registrar({provincia:'Tucumán',localidad:'San Miguel de Tucumán',nombre:'Ana',tipo:'particular',whatsapp:'3815000000'});
      await d.nuevaSolicitud({titulo:'zapatillas blancas',categoria:'ropa',talle:'40',presupuesto:80000,provincia:'Tucumán',localidad:'San Miguel de Tucumán',paraHoy:false});
      return u.uid})()""")

    # ---------- Comercio que vende SOLO con Gestión (sin publicaciones propias): aviso de oportunidad ----------
    solo = await pg.evaluate("""(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();
      const u=await d.auth.registrar({provincia:'Tucumán',localidad:'San Miguel de Tucumán',nombre:'Solo Gestión',tipo:'comercio',whatsapp:'3815222222'});return u.uid})()""")
    await vinculos(pg, solo, [('prueba-urbana-centro', 'verificado')])
    await pg.goto(U + '#notificaciones'); await pg.reload(); await pg.wait_for_timeout(2500); await cerrar_capas(pg)   # app recién abierta
    ok('Nueva oportunidad de venta' in await pg.locator('#app').inner_text(), f'{et}: Actividad avisa oportunidades a un comercio que vende solo con Gestión')
    await ir(pg, '#oportunidades')
    ok(await pg.locator('.sol-card').count() == 1 and await pg.locator('.vacio').count() == 0, f'{et}: y puede responderlas desde Oportunidades')

    # ---------- Vendedor ----------
    await como(pg, vend); await ir(pg, '#oportunidades')
    t = await pg.locator('[data-tiendas-gestion]').inner_text()
    ok('Urbana Calzados' in t and 'Urbana Centro (sucursal)' in t, f'{et}: Oportunidades nombra las dos tiendas de Gestión conectadas')
    ok(await pg.locator('.sol-card').count() == 1, f'{et}: aparece la solicitud compatible')
    await jsclick(pg, "[data-abrir='0']"); await pg.wait_for_timeout(200)
    grupos = await pg.evaluate("[...document.querySelectorAll('#of-prod-0 optgroup')].map(g=>g.label)")
    ok(grupos == ['Tus publicaciones', 'Urbana Calzados · Pekeron Gestión', 'Urbana Centro (sucursal) · Pekeron Gestión'], f'{et}: productos agrupados por tienda o sucursal {grupos}')
    opciones = await pg.evaluate("[...document.querySelectorAll('#of-prod-0 option')].map(o=>o.textContent)")
    ok(not any('Nike' in o for o in opciones) and not any('Remera' in o for o in opciones), f'{et}: no ofrece lo que supera el presupuesto ni lo que no tiene talle 40')
    ok('1 producto de tu tienda supera el presupuesto' in await pg.locator("[data-oferta='0']").inner_text(), f'{et}: avisa cuántos productos superan el presupuesto')
    await elegir(pg, 0, 'Adidas')
    ok(await pg.locator("[data-oferta='0'] [data-precio-libre]").is_hidden() and '70.000' in await pg.locator("[data-oferta='0'] [data-precio-txt]").inner_text(), f'{et}: con Gestión el precio es el del catálogo y no se edita')
    ok('Urbana Calzados' in await pg.locator("[data-oferta='0'] [data-desde]").inner_text(), f'{et}: muestra qué tienda ofrece')
    await pg.fill('#of-msg-0', 'Tengo el 40, retiro en el local.')
    await sh('1-formulario')
    await jsclick(pg, "[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(900)
    ok('Oferta enviada desde Urbana Calzados' in await pg.locator('#toast').inner_text(), f'{et}: oferta enviada desde Urbana Calzados')
    ok('70.000' in await pg.locator("[data-ya='0']").inner_text(), f'{et}: "Ya ofertaste $70.000"')
    # segunda tienda (sucursal): no pisa la oferta de la primera
    await jsclick(pg, "[data-abrir='0']"); await elegir(pg, 0, 'Puma')
    await jsclick(pg, "[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(900)
    ya = await pg.locator("[data-ya='0']").inner_text()
    ok('Urbana Calzados' in ya and 'Urbana Centro' in ya, f'{et}: ofertó desde las dos tiendas ({ya.strip()})')
    # publicación propia (vendedor independiente, precio libre)
    await jsclick(pg, "[data-abrir='0']"); await elegir(pg, 0, 'Zapatillas urbanas')
    ok(await pg.locator("[data-oferta='0'] [data-precio-libre]").is_visible(), f'{et}: con una publicación propia el precio sigue siendo libre')
    await pg.fill('#of-precio-0', '45000'); await jsclick(pg, "[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(900)
    ok('Oferta enviada.' in await pg.locator('#toast').inner_text(), f'{et}: oferta con publicación propia sigue funcionando')
    n = await pg.evaluate(f"(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{comp}');const s=await d.miSolicitud();const o=await d.misOfertasRecibidas(s.version);await d.auth.usarPerfil('{vend}');return o.map(x=>x.id)}})()")
    ok(len(n) == 3 and len(set(n)) == 3, f'{et}: tres ofertas distintas, ninguna pisada ({len(n)})')
    await pg.locator('.sol-card').first.screenshot(path=f'{CAP}/ofertas-gestion-{et}-2-enviadas.png')
    # Gestión deja de publicar la Puma (se vendió u ocultó)
    await pg.evaluate("localStorage.setItem('feria.demoGestion.ocultos', JSON.stringify(['g-urbana-centro-zapa-puma-blanca']))")

    # ---------- Comprador ----------
    await como(pg, comp); await ir(pg, '#solicitar', 1800)
    rec = pg.locator('[data-ofertas-recibidas]')
    t = await rec.inner_text()
    ok('Ofertas recibidas (2)' in t, f'{et}: dos ofertas disponibles')
    ok('Comercio verificado' in t and 'Urbana Calzados' in t and '70.000' in t and 'Talle 40' in t and 'San Miguel de Tucumán' in t, f'{et}: oferta de Gestión con comercio, precio, talle y ubicación')
    wa = await pg.get_attribute("[data-oferta-id$=':g_prueba-urbana'] .btn-wa", 'href')
    ok(wa and '5493815550101' in wa, f'{et}: acceso directo para consultar a la tienda por WhatsApp')
    caidas = await pg.locator('[data-ofertas-caidas]').inner_text()
    ok('Ya no disponible' in caidas and 'Urbana Centro (sucursal)' in caidas and 'ya no lo tiene publicado' in caidas, f'{et}: la oferta del producto que se dejó de publicar queda aparte, con su historial')
    ok(await pg.locator('[data-ofertas-caidas] .btn-wa').count() == 0, f'{et}: sin botón de consulta en las no disponibles')
    ok('No son ofertas' in await pg.locator('#app').inner_text(), f'{et}: las coincidencias se distinguen de las ofertas')
    await rec.screenshot(path=f'{CAP}/ofertas-gestion-{et}-3-comprador.png')
    await pg.goto(U + '#notificaciones'); await pg.reload(); await pg.wait_for_timeout(2500); await cerrar_capas(pg)
    t = await pg.locator('#app').inner_text()
    ok(t.count('Recibiste una oferta') >= 3, f'{et}: Actividad avisa cada oferta recibida ({t.count("Recibiste una oferta")})')

    # ---------- Se revoca el vínculo de Urbana Calzados ----------
    await vinculos(pg, vend, [('prueba-urbana', 'revocado'), ('prueba-urbana-centro', 'verificado')])
    await ir(pg, '#solicitar', 1800)
    caidas = await pg.locator('[data-ofertas-caidas]').inner_text()
    ok('Urbana Calzados' in caidas and 'dejó de estar conectada' in caidas, f'{et}: vínculo revocado → la oferta pasa a no disponible')
    ok('Ofertas recibidas (1)' in await pg.locator('[data-ofertas-recibidas]').inner_text(), f'{et}: queda solo la oferta independiente')
    await pg.locator('[data-ofertas-recibidas]').screenshot(path=f'{CAP}/ofertas-gestion-{et}-4-revocado.png')

    # ---------- Vendedor: ya no puede ofertar con la tienda revocada; solicitud cerrada en medio del envío ----------
    await pg.evaluate("localStorage.setItem('feria.demoGestion.ocultos','[]')")   # la Puma vuelve a publicarse
    await como(pg, vend); await ir(pg, '#oportunidades')
    t = await pg.locator('[data-tiendas-gestion]').inner_text()
    ok('Urbana Centro' in t and 'Urbana Calzados' not in t, f'{et}: la tienda revocada ya no aparece para ofertar')
    await jsclick(pg, "[data-abrir='0']")
    grupos = await pg.evaluate("[...document.querySelectorAll('#of-prod-0 optgroup')].map(g=>g.label)")
    ok(not any('Urbana Calzados' in g for g in grupos), f'{et}: sin productos de la tienda revocada')
    await pg.evaluate(f"""(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{comp}');
      const s=await d.miSolicitud();await d.cerrarSolicitud(s.version);await d.auth.usarPerfil('{vend}')}})()""")
    await elegir(pg, 0, 'Puma'); await jsclick(pg, "[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(900)
    ok('ya se cerró' in await pg.locator("[data-oferta='0'] [data-error]").inner_text(), f'{et}: solicitud cerrada mientras enviaba → rechazada con aviso claro')
    desb = await pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    ok(desb <= 1, f'{et}: sin desborde horizontal ({desb}px)')
    await sh('5-cerrada')
    ok(not errores, f'{et}: sin errores de JavaScript {errores[:2]}')
    await b.close()

async def main():
    async with async_playwright() as pw:
        await correr(pw, 390, 844, 'movil')
        await correr(pw, 1280, 860, 'escritorio')
    print('%d/%d' % (sum(res), len(res))); sys.exit(0 if all(res) else 1)
asyncio.run(main())
