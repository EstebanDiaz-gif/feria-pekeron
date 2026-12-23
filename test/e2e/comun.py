import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
import base64, asyncio
U="http://localhost:8080/"
FOTOS={n: 'data:image/jpeg;base64,'+base64.b64encode(open(os.path.join(REPO,'demo',a+'.jpg'),'rb').read()).decode() for n,a in [('remera','remera'),('celular','celular'),('pelota','pelota'),('casa','lampara')]}
async def sembrar(pg):
    await pg.goto(U+"#inicio"); await pg.wait_for_timeout(800)
    r = await pg.evaluate(open(os.path.join(AQUI, 'sembrar.js')).read(), FOTOS)
    await pg.evaluate("localStorage.setItem('feria.anuncio', JSON.stringify({dia:new Date().toDateString()}))")
    return r
async def jsclick(pg, sel): await pg.locator(sel).first.evaluate("b=>b.click()")
async def cerrar_capas(pg):
    for s in [".anuncio-cerrar", ".fund-cele .btn-link"]:
        if await pg.locator(s).count(): await jsclick(pg, s); await pg.wait_for_timeout(300)
