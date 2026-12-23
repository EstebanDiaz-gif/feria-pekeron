import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
# Auditoría funcional de cierre 3B: comprador, vendedor y generales. Modo prueba local (sin Firebase real).
import asyncio, json, re, time
from playwright.async_api import async_playwright
U="http://localhost:8080/"
R=[]
def chk(area, c, t, det=''): R.append((area, bool(c), t, det)); print(('OK  ' if c else 'MAL ')+f'[{area}] {t}' + (f' — {det}' if det else ''))
D="(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();%s})()"
async def js(pg, code): return await pg.evaluate(D % code)
async def ir(pg, h, t=1000):
    await pg.goto(U+"#"+h); await pg.wait_for_timeout(t)
    for s in [".fund-cele .btn-link"]:
        if await pg.locator(s).count(): await pg.locator(s).first.evaluate("b=>b.click()"); await pg.wait_for_timeout(200)
async def clic(pg, sel): await pg.locator(sel).first.evaluate("b=>b.click()")
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        c=await b.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True); pg=await c.new_page()
        errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)))
        ext=set(); pg.on("request", lambda r: (r.url.startswith('http') and not r.url.startswith(U)) and ext.add(re.sub(r'^https?://([^/]+).*',r'\1',r.url)))
        await pg.goto(U+"#inicio"); await pg.wait_for_timeout(1000)
        await clic(pg,".aviso-btn"); await pg.wait_for_selector(".aviso-btn", state="detached", timeout=30000)
        ids=await js(pg,"""const l=await d.listar({});const perf=await d.auth.perfilesGuardados();
          return {zap:l.find(p=>p.titulo.startsWith('Zapatillas')).id, mate:l.find(p=>p.titulo.startsWith('Set')).id, rem:l.find(p=>p.titulo.startsWith('Remera')).id,
            norte:perf.find(p=>p.nombre==='Tienda Norte').uid, verde:perf.find(p=>p.nombre==='Casa Verde').uid}""")
        # ---------------- COMPRADOR ----------------
        A='Comprador'
        await ir(pg,"inicio",1400)
        chk(A, await pg.locator(".inicio .tarjeta").count()>=10, 'navega el inicio sin registro', f"{await pg.locator('.inicio .tarjeta').count()} tarjetas")
        tit=await pg.locator(".inicio .tarjeta .tarjeta-tit").all_inner_texts(); chk(A, len(tit)==len(set(tit)), 'inicio sin productos repetidos')
        for priv in ['panel','publicar','solicitar','mis-productos','oportunidades']:
            await ir(pg, priv, 700)
            if not await pg.locator(".bienvenida").count(): chk(A, False, f'#{priv} pide cuenta'); break
        else: chk(A, True, 'pantallas privadas piden cuenta (panel, publicar, solicitar, mis-productos, oportunidades)')
        await ir(pg,"categoria-ropa"); n=await pg.locator("[data-res] .tarjeta").count(); chk(A, n==4, 'categoría Ropa', f'{n} productos')
        await clic(pg,"[data-sub='Zapatillas']"); await pg.wait_for_timeout(900); n=await pg.locator("[data-res] .tarjeta").count(); chk(A, n==1, 'subcategoría Zapatillas', f'{n}')
        await ir(pg,"buscar"); await pg.fill(".buscador-campo input","MOCHILA"); await pg.press(".buscador-campo input","Enter"); await pg.wait_for_timeout(800)
        chk(A, await pg.locator("[data-res] .tarjeta").count()==1, 'búsqueda sin distinguir mayúsculas')
        await pg.fill(".buscador-campo input","lampara"); await pg.press(".buscador-campo input","Enter"); await pg.wait_for_timeout(800)
        chk(A, await pg.locator("[data-res] .tarjeta").count()==1, 'búsqueda sin tilde ("lampara" encuentra "Lámpara")')
        await pg.fill(".buscador-campo input",""); await pg.press(".buscador-campo input","Enter"); await pg.wait_for_timeout(600)
        await clic(pg,"[data-filtros]"); await pg.wait_for_timeout(300); await clic(pg,".hoja input[name=estado][value=usado]"); await clic(pg,".hoja button[type=submit]"); await pg.wait_for_timeout(800)
        tits=await pg.locator("[data-res] .tarjeta-tit").all_inner_texts(); chk(A, sorted(tits)==sorted(['Pelota de fútbol N°5','Lámpara de pie de madera torneada']), 'filtro Usado', str(tits))
        await clic(pg,"[data-quitar=estado]"); await pg.wait_for_timeout(700)
        await clic(pg,"[data-filtros]"); await pg.wait_for_timeout(300); await pg.fill("#fi-min","100000"); await clic(pg,".hoja button[type=submit]"); await pg.wait_for_timeout(800)
        chk(A, await pg.locator("[data-res] .tarjeta").count()==1, 'filtro precio mínimo $100.000 (solo el celular)')
        await clic(pg,"[data-quitar=precio]"); await pg.wait_for_timeout(600)
        # registro
        await ir(pg,"registro-particular"); await pg.fill("#r-nombre","Ana Compradora"); await pg.fill("#r-wa","381 555 0000"); await pg.fill("#u-loc","San Miguel de Tucumán")
        await clic(pg,"#app button[type=submit]"); await pg.wait_for_timeout(1200)
        ana=await js(pg,"return d.auth.actual()&&d.auth.actual().uid"); chk(A, bool(ana), 'registro de comprador')
        # favoritos y vistos
        await ir(pg,"producto-"+ids['mate']); await clic(pg,"[data-fav]"); await pg.wait_for_timeout(500)
        await ir(pg,"favoritos"); chk(A, 'Set matero' in await pg.locator("#app").inner_text(), 'favorito guardado y listado')
        await ir(pg,"vistos"); chk(A, 'Set matero' in await pg.locator("#app").inner_text(), 'producto visitado en Vistos')
        # whatsapp
        await ir(pg,"producto-"+ids['zap']); await clic(pg,".opcion input[value='40']")
        href=await pg.get_attribute("[data-consultar]","href")
        chk(A, href.startswith('https://wa.me/549') and 'talle%2040' in href.replace('+','%20'), 'Consultar abre WhatsApp con talle', href[:60]+'…')
        await pg.evaluate("document.querySelector('[data-consultar]').setAttribute('target','_self'); document.querySelector('[data-consultar]').addEventListener('click',e=>e.preventDefault())")
        await clic(pg,"[data-consultar]"); await pg.wait_for_timeout(500)
        await ir(pg,"consultados"); chk(A, 'Zapatillas' in await pg.locator("#app").inner_text(), 'consulta registrada en Consultados')
        # solicitud
        await ir(pg,"solicitar"); await pg.fill("#so-titulo","zapatillas blancas"); await pg.select_option("#so-cat","ropa"); await pg.fill("#so-talle","40"); await pg.fill("#so-pres","50000")
        await clic(pg,"[data-solicitud] button[type=submit]"); await pg.wait_for_timeout(1200)
        chk(A, await pg.locator(".sol-card").count()==1, 'publica una solicitud')
        await clic(pg,"[data-solicitud] button[type=submit]") if await pg.locator("[data-solicitud]").count() else None
        chk(A, await pg.locator("[data-solicitud]").count()==0, 'no permite una segunda solicitud activa')
        # ---------------- VENDEDOR ----------------
        V='Vendedor'
        await js(pg,f"await d.auth.usarPerfil('{ids['norte']}')")
        await ir(pg,"panel",1600); txt=await pg.locator(".negocio-stats").inner_text(); chk(V, '1\noportunidad nueva' in txt, 'Mi negocio muestra la oportunidad real', txt.replace('\n',' '))
        chk(V, 'consultó' in await pg.locator("#panel-consultas").inner_text(), '"Te consultaron" muestra la consulta de la compradora')
        await ir(pg,"oportunidades",1500); await clic(pg,"[data-abrir='0']"); await pg.fill("#of-precio-0","45000"); await pg.fill("#of-msg-0","Tengo talle 40.")
        await clic(pg,"[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(900)
        chk(V, '45.000' in await pg.locator("[data-ya='0']").inner_text(), 'envía oferta $45.000')
        await clic(pg,"[data-abrir='0']"); await pg.fill("#of-precio-0","60000"); await clic(pg,"[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(800)
        err=await pg.locator("[data-oferta='0'] [data-error]").inner_text() if await pg.locator("[data-oferta='0'] [data-error]").count() else ''
        val=await pg.evaluate("document.querySelector('#of-precio-0').validity.valid")
        chk(V, not val or err, 'no deja ofertar por encima del presupuesto', err or 'el campo lo marca inválido')
        await pg.fill("#of-precio-0","44000"); await clic(pg,"[data-oferta='0'] button[type=submit]"); await pg.wait_for_timeout(800)
        chk(V, '44.000' in await pg.locator("[data-ya='0']").inner_text(), 'actualiza la oferta a $44.000')
        # crear y editar con foto, talles, colores, stock
        await ir(pg,"publicar"); await pg.fill("#p-tit","Buzo canguro frisa"); await pg.select_option("#p-cat","ropa"); await pg.wait_for_timeout(100); await pg.select_option("#p-sub","Ropa de hombre")
        await pg.fill("#p-precio","27500"); await pg.fill("#p-stock","6"); v=await pg.input_value("#p-precio"); chk(V, v=='27.500', 'precio con separador de miles al escribir', v)
        await clic(pg,"[data-siguiente]"); await pg.wait_for_timeout(300)
        await pg.set_input_files("[data-archivo]", os.path.join(REPO, "demo", "remera.jpg")); await pg.wait_for_timeout(1300)
        chk(V, await pg.locator(".foto-mini").count()==1, 'carga y comprime la foto')
        await clic(pg,"[data-siguiente]"); await pg.wait_for_timeout(300)
        for t in ["M","L"]: await pg.fill('[data-nuevo="talles"]', t); await clic(pg,'[data-agregar="talles"]')
        await pg.fill('[data-nuevo="colores"]', "Gris"); await clic(pg,'[data-agregar="colores"]')
        await clic(pg,"[data-siguiente]"); await pg.wait_for_timeout(300); await clic(pg,"[data-siguiente]"); await pg.wait_for_timeout(1300)
        nuevo=await js(pg,"const l=await d.listar({uid:d.auth.actual().uid,incluirOcultas:true});const p=l.find(x=>x.titulo.startsWith('Buzo'));return p&&{id:p.id,precio:p.precio,talles:p.variantes.talles,colores:p.variantes.colores,stock:p.stock,fotos:p.fotos.length}")
        chk(V, nuevo and nuevo['precio']==27500 and nuevo['talles']==['M','L'] and nuevo['colores']==['Gris'] and nuevo['fotos']==1 and nuevo['stock']==6, 'publica con foto, talles, color, precio y stock', json.dumps(nuevo)[:120])
        await ir(pg,"editar-"+nuevo['id']); await pg.fill("#p-precio","25000")
        for _ in range(4): await clic(pg,"[data-siguiente]"); await pg.wait_for_timeout(350)
        await pg.wait_for_timeout(700)
        chk(V, await js(pg,f"return (await d.publicacion('{nuevo['id']}')).precio")==25000, 'edita el precio')
        await ir(pg,"producto-"+nuevo['id']); t=await pg.locator(".detalle").inner_text()
        chk(V, 'M' in t and 'Gris' in t and '25.000' in t, 'la ficha muestra talles, color y precio nuevo')
        # administración
        await ir(pg,"mis-productos"); await clic(pg,f"[data-acc=pausada][data-id='{nuevo['id']}']"); await pg.wait_for_timeout(700)
        await js(pg,"await d.auth.salir()"); await ir(pg,"producto-"+nuevo['id'])
        chk(V, 'no está disponible' in await pg.locator("#app").inner_text(), 'pausada: no la ve nadie más')
        await js(pg,f"await d.auth.usarPerfil('{ids['norte']}')"); await ir(pg,"mis-productos"); await clic(pg,"[data-tab=pausada]"); await pg.wait_for_timeout(500)
        await clic(pg,f"[data-acc=disponible][data-id='{nuevo['id']}']"); await pg.wait_for_timeout(700)
        await clic(pg,"[data-tab=disponible]"); await pg.wait_for_timeout(500)
        chk(V, await pg.locator(f"[data-acc=vendida][data-id='{nuevo['id']}']").count()==1, 'reactiva una publicación pausada')
        await clic(pg,f"[data-acc=vendida][data-id='{nuevo['id']}']"); await pg.wait_for_timeout(700)
        await ir(pg,"producto-"+nuevo['id']); t=await pg.locator("#app").inner_text()
        chk(V, 'ya se vendió' in t and not await pg.locator("[data-consultar]").count(), 'vendida: sin botón de consulta')
        await ir(pg,"mis-productos"); await clic(pg,"[data-tab=vendida]"); await pg.wait_for_timeout(400); await clic(pg,f"[data-borrar='{nuevo['id']}']"); await pg.wait_for_timeout(300); await clic(pg,".hoja [data-si]"); await pg.wait_for_timeout(700)
        chk(V, await js(pg,f"return !(await d.publicacion('{nuevo['id']}'))"), 'borra (con confirmación)')
        # tienda
        await ir(pg,"mi-tienda"); await pg.fill("#app textarea[name=descripcion]","Calzado y ropa urbana. Envíos en el día."); await clic(pg,"#app form button[type=submit]"); await pg.wait_for_timeout(900)
        await ir(pg,"tienda-tienda-norte"); chk(V, 'Envíos en el día' in await pg.locator(".tienda-desc").inner_text(), 'edita los datos de la tienda')
        # consultas: ya lo vendí
        await ir(pg,"panel",1500)
        if await pg.locator("[data-resp=no]").count(): await clic(pg,"[data-resp=no]"); await pg.wait_for_timeout(800)
        chk(V, await pg.locator("#panel-consultas .vendiste-item").count()==0, '"Todavía no" archiva la consulta')
        await ir(pg,"notificaciones",1300); await clic(pg,"[data-tab=ventas]"); await pg.wait_for_timeout(500)
        chk(V, 'Ya ofertaste' in await pg.locator("#app").inner_text(), 'Actividad del vendedor registra su oferta')
        # ---------------- COMPRADORA RECIBE Y VENCE ----------------
        await js(pg,f"await d.auth.usarPerfil('{ana}')"); await ir(pg,"solicitar",1300)
        t=await pg.locator(".oferta").first.inner_text(); chk(A, '44.000' in t and 'Tienda Norte' in t and 'talle 40' in t, 'recibe la oferta actualizada con mensaje')
        await ir(pg,"notificaciones",1300); chk(A, 'Recibiste una oferta' in await pg.locator("#app").inner_text(), 'aviso "Recibiste una oferta"')
        # vencimiento: 25 h después (era "para hoy"? no: 7 días). Se simula 8 días.
        await pg.evaluate("(()=>{const r=Date.now.bind(Date);const d=8*864e5;Date.now=()=>r()+d;})()")
        await ir(pg,"solicitar",1200); chk(A, 'Cerrada o vencida' in await pg.locator(".sol-card").inner_text(), 'la solicitud vence a los 7 días')
        chk(A, await pg.locator("[data-solicitud]").count()==1, 'vencida: puede pedir otra cosa')
        await js(pg,f"await d.auth.usarPerfil('{ids['norte']}')"); await ir(pg,"oportunidades",1300)
        chk(V, await pg.locator("[data-abrir]").count()==0, 'vencida: el vendedor ya no puede responder')
        await pg.reload(); await pg.wait_for_timeout(800)
        # ---------------- GENERALES ----------------
        G='General'
        r=await js(pg,f"""await d.auth.usarPerfil('{ids['verde']}'); try {{ await d.guardarPublicacion({{id:'{ids['zap']}',titulo:'hack',precio:1}}); return 'permitió'; }} catch(e) {{ return e.message; }}""")
        chk(G, 'no es tuya' in r, 'no se puede editar la publicación de otro comercio', r)
        r=await js(pg,f"""try {{ await d.cambiarDisponibilidad('{ids['zap']}','pausada'); const p=await d.publicacion('{ids['zap']}'); return p.disponibilidad; }} catch(e) {{ return 'bloqueado: '+e.message; }}""")
        chk(G, 'bloqueado' in r or r=='disponible', 'no se puede pausar lo de otro comercio (capa local)', r)
        favV=await js(pg,"return (await d.favoritos()).length"); chk(G, favV==0, 'los favoritos de una cuenta no aparecen en otra')
        sol=await js(pg,"return await d.miSolicitud()"); chk(G, sol is None, 'la solicitud de una cuenta no es de otra')
        claves=await pg.evaluate("Object.keys(localStorage).filter(k=>/notif.visto|ofertas.enviadas|consultados|favoritos/.test(k))")
        chk(G, all(re.search(r'local-[a-z0-9]+',k) for k in claves), 'claves de este navegador separadas por cuenta', ', '.join(claves)[:140])
        chk(G, not (ext - {'fonts.googleapis.com','fonts.gstatic.com'}), 'sin tráfico a Firebase ni a Gestión en modo prueba', str(sorted(ext)))
        chk(G, not errs, 'sin errores de JavaScript en todo el recorrido', str(errs[:2]))
        await c.close()
        # ---------------- RENDIMIENTO (celular lento simulado) ----------------
        c=await b.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True); pg=await c.new_page()
        cdp=await c.new_cdp_session(pg); await cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
        await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions",{"offline":False,"latency":150,"downloadThroughput":1.6*1024*1024/8,"uploadThroughput":750*1024/8})
        bytes_=[0]; pg.on("response", lambda r: None)
        t0=time.time(); await pg.goto(U+"#inicio", wait_until="load"); 
        await pg.wait_for_selector(".pedilo", timeout=20000); t1=time.time()
        fcp=await pg.evaluate("(performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||0")
        tam=await pg.evaluate("performance.getEntriesByType('resource').reduce((a,r)=>a+(r.transferSize||r.encodedBodySize||0),0)+ (performance.getEntriesByType('navigation')[0].transferSize||0)")
        nreq=await pg.evaluate("performance.getEntriesByType('resource').length")
        chk(G, (t1-t0)<5, 'inicio usable en celular lento (CPU x4, red 3G rápida)', f'{t1-t0:.1f} s hasta ver el inicio, FCP {fcp/1000:.1f} s, {nreq} pedidos, {tam/1024:.0f} KB')
        await c.close()
        # ---------------- PWA ----------------
        c=await b.new_context(viewport={"width":390,"height":844}); pg=await c.new_page()
        await pg.goto(U+"#inicio"); await pg.wait_for_timeout(800)
        man=await pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
        iconos_ok=await pg.evaluate("(async m=>{for(const i of m.icons){const r=await fetch(i.src);if(!r.ok)return i.src}return 'ok'})(%s)" % json.dumps(man))
        chk(G, man.get('display')=='standalone' and man.get('start_url') and iconos_ok=='ok', 'manifiesto válido (standalone, inicio, íconos existentes)', iconos_ok)
        sw=await pg.evaluate("""(async()=>{const r=await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;
          const ks=await caches.keys();const c=await caches.open(ks[0]);const n=(await c.keys()).length;return {ks,n}})()""")
        chk(G, sw['ks'] and sw['n']>20, 'service worker instala y guarda la app para usar sin conexión', f"{sw['ks']} · {sw['n']} archivos")
        await c.set_offline(True); await pg.reload(); await pg.wait_for_timeout(1200)
        chk(G, await pg.locator(".top").count()==1, 'la app abre sin conexión (desde la caché)')
        await c.close(); await b.close()
    ok=sum(1 for x in R if x[1]); print(f"\nTOTAL {ok}/{len(R)}")
    json.dump(R, open(os.path.join(AQUI, 'auditoria.json'),'w'), ensure_ascii=False, indent=1)
asyncio.run(main())
