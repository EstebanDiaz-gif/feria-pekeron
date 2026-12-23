import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
import asyncio
from playwright.async_api import async_playwright
from comun import *
RUTAS=['inicio','buscar','categorias','tiendas','PROD','tienda-tienda-norte','solicitar','panel','oportunidades','notificaciones','cuenta','publicar','mis-productos','favoritos']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        res=[]
        for w in [320,360,390,430,768,1024,1280]:
            c=await b.new_context(viewport={"width":w,"height":800 if w<700 else 900},device_scale_factor=1)
            pg=await c.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)))
            ids=await sembrar(pg)
            await pg.evaluate(f"(async()=>{{const d=await import('/js/datos/local.js');await d.iniciar();await d.auth.usarPerfil('{ids['v1']}')}})()")
            pid=await pg.evaluate("(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();return (await d.listar({})).find(p=>p.titulo.startsWith('Zapatillas')).id})()")
            for r in RUTAS:
                rr='producto-'+pid if r=='PROD' else r
                await pg.goto(U+"#"+rr); await pg.reload(); await pg.wait_for_timeout(900); await cerrar_capas(pg)
                ov=await pg.evaluate("document.documentElement.scrollWidth - innerWidth")
                if ov>0:
                    culp=await pg.evaluate("[...document.querySelectorAll('#app *, #top *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1 && !e.closest('.chips,.cats-fila,.tiendas-fila,.seg-tabs,.galeria-pista,.tabs')).slice(0,3).map(e=>e.className+':'+Math.round(e.getBoundingClientRect().right))")
                    res.append((w,r,ov,culp))
                if w in (320,1280) and r in ('inicio','PROD','buscar','panel','solicitar','notificaciones'):
                    await pg.screenshot(path=f"capturas/w{w}-{r}.png")
            if errs: res.append((w,'errores',errs[:3]))
            await c.close()
        print("desbordes/errores:", res or 'ninguno'); await b.close()
asyncio.run(main())
