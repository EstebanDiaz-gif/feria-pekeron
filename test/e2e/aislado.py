import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
import asyncio, os, mimetypes
from playwright.async_api import async_playwright
# REPO se calcula arriba
PREVIEW="https://ronda-development.feria-pekeron.pages.dev"
async def servir(route):
    path=route.request.url.split('pages.dev',1)[1].split('?')[0].split('#')[0]
    if path in ('','/'): path='/index.html'
    f=REPO+path
    if os.path.isfile(f):
        await route.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/javascript')
    else:
        await route.fulfill(status=404, body='no')
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        for base in ["http://localhost:8080", PREVIEW]:
            c=await b.new_context(viewport={"width":390,"height":844},is_mobile=True,device_scale_factor=2)
            if base==PREVIEW: await c.route(PREVIEW+"/**", servir)
            pg=await c.new_page(); errs=[]; red=[]
            pg.on("pageerror",lambda e: errs.append(str(e)))
            pg.on("request",lambda r: red.append(r.url) if any(k in r.url for k in ('firestore','googleapis','firebase','/api/gestion','identitytoolkit')) else None)
            if base==PREVIEW: await pg.add_init_script("try{localStorage.setItem('feria.modo','firebase')}catch(e){}")
            await pg.goto(base+"/#inicio"); await pg.wait_for_timeout(2500)
            modo=await pg.locator("#aviso-modo").count() and await pg.inner_text("#aviso-modo")
            for r in ["buscar","tiendas","solicitar"]:
                await pg.goto(base+"/#"+r); await pg.wait_for_timeout(1200)
            print(base.split('//')[1], "| aviso:", (modo or '-')[:40].replace('\n',' '), "| tráfico real:", red[:3], "| errores:", errs[:2])
            if base==PREVIEW: await pg.goto(base+"/#inicio"); await pg.wait_for_timeout(1500); await pg.screenshot(path="capturas/preview-aislado.png")
            await c.close()
        await b.close()
asyncio.run(main())
