import os
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, '..', '..'))
# Al final de cada pantalla, ¿algo del contenido queda debajo de la barra inferior o del botón fijo?
import asyncio
from playwright.async_api import async_playwright
U="http://localhost:8080/"
RUTAS=['inicio','categoria-ropa','PROD','tienda-tienda-norte','solicitar','panel','oportunidades','notificaciones','cuenta','publicar','mis-productos','favoritos','tiendas','categorias']
JS="""() => {
  const malos=[...document.querySelectorAll('#app a, #app button, #app input, #app select, #app textarea, #app p, #app h2, #app h3, #app strong')]
    .filter(e=>!e.closest('.barra-accion')&&!e.closest('[hidden]')&&e.offsetParent)
    .filter(e=>{const r=e.getBoundingClientRect(); if(!(r.height>0&&r.top>=0&&r.bottom<=innerHeight)) return false;
      const x=r.left+r.width/2, y=r.top+r.height/2; const top=document.elementFromPoint(x,y);
      return top && (top.closest('#tabbar') || (top.closest('.barra-accion') && !e.closest('.barra-accion')));});
  return {malos:malos.slice(0,3).map(e=>e.tagName+'.'+e.className+' '+(e.textContent||'').trim().slice(0,25))};
}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        res=[]
        for w,h in [(360,740),(390,844)]:
            c=await b.new_context(viewport={"width":w,"height":h},is_mobile=True,has_touch=True); pg=await c.new_page()
            await pg.goto(U+"#inicio"); await pg.wait_for_timeout(1000)
            await pg.locator(".aviso-btn").evaluate("b=>b.click()"); await pg.wait_for_selector(".aviso-btn", state="detached", timeout=30000)
            ids=await pg.evaluate("""(async()=>{const d=await import('/js/datos/local.js');await d.iniciar();const l=await d.listar({});const perf=await d.auth.perfilesGuardados();
              await d.auth.usarPerfil(perf.find(p=>p.nombre==='Tienda Norte').uid);
              return {zap:l.find(p=>p.titulo.startsWith('Zapatillas')).id}})()""")
            for r in RUTAS:
                rr='producto-'+ids['zap'] if r=='PROD' else r
                await pg.goto(U+"#"+rr); await pg.reload(); await pg.wait_for_timeout(1200)
                for s in [".fund-cele .btn-link"]:
                    if await pg.locator(s).count(): await pg.locator(s).first.evaluate("b=>b.click()")
                await pg.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)"); await pg.wait_for_timeout(400)
                x=await pg.evaluate(JS)
                if x['malos']: res.append((w,r,x))
            await c.close()
        print("tapado al final:", res or 'nada'); await b.close()
asyncio.run(main())
