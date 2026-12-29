# Banco de medición del CLIENTE del marketplace (lo que gasta cada pantalla en Firestore y en /api).
# Corre la app real en Chrome con el dominio de producción simulado (feria-pekeron.pages.dev servido desde una
# carpeta local) y el SDK de Firebase reemplazado por un stub que cuenta lecturas, escrituras y bytes
# (herramientas/consumo/stub). Nada sale a Internet: no toca Firebase ni Cloudflare reales.
# Uso: python3 herramientas/consumo/cliente.py <carpeta_app> <antes|despues> <gestion.json> <salida.json>
import asyncio, json, os, sys, mimetypes
from playwright.async_api import async_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
APP, MODELO, GJSON, SALIDA = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
# Fase 4.5: modelo 'catalogo' = datos de la 4.4 + copia compartida (/api/catalogo armada con los mismos datos sembrados).
SEMILLA = 'despues' if MODELO == 'catalogo' else MODELO
JS_CATALOGO = '''(()=>{const l=[];for(const [k,x] of window.__FS.db){const m=/^publicaciones\\/([^/]+)$/.exec(k);if(!m||x.disponibilidad!=='disponible')continue;
const {fotos,pre,...r}=x;const c=x.creado&&x.creado.toMillis?x.creado.toMillis():x.creado;l.push({id:m[1],...r,creado:c,fotos:(x.nfotos||(fotos&&fotos.length))?['/api/pfoto?id='+m[1]+'&v='+(x.actualizado||c||0)]:[]});}
l.sort((a,b)=>(b.creado||0)-(a.creado||0));const ti=[],fu=[];for(const [k,x] of window.__FS.db){let m=/^tiendas\\/([^/]+)$/.exec(k);if(m){const {logo,portada,...r}=x;ti.push({slug:m[1],...r});}m=/^fundadores\\/([^/]+)$/.exec(k);if(m)fu.push([m[1],x.n]);}
return JSON.stringify({v:1,actualizado:Date.now(),completo:l.length<1000,total:l.length,fundadores:fu,tiendas:ti.slice(0,300),publicaciones:l.slice(0,1000)});})()'''
ORIGEN = 'https://feria-pekeron.pages.dev'
STUB = 'https://www.gstatic.com/firebasejs/10.12.2/'

async def correr(pw, persona, pasos):
    b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = await b.new_context(viewport={'width': 390, 'height': 844})
    api = {'llamadas': 0, 'bytes': 0, 'detalle': {}}
    ref = []
    async def ruta(r):
        u = r.request.url
        if u.startswith(STUB):
            n = u[len(STUB):]
            return await r.fulfill(path=os.path.join(AQUI, 'stub', n), content_type='text/javascript')
        if u.startswith(ORIGEN + '/api/'):
            nombre = u[len(ORIGEN):].split('?')[0]
            if nombre == '/api/gestion': cuerpo = open(GJSON, 'rb').read()
            elif nombre == '/api/catalogo' and MODELO == 'catalogo': cuerpo = (await ref[0].evaluate(JS_CATALOGO)).encode()
            elif nombre == '/api/catalogo': return await r.fulfill(status=404, body='')
            elif nombre == '/api/pfoto': cuerpo = b'\xff' * 6000
            elif nombre.startswith('/api/gestion/foto'): cuerpo = b'\xff' * 9000
            elif nombre == '/api/vinculo/estado': cuerpo = b'{"vinculos":[]}'
            elif nombre == '/api/ofertas/estado': cuerpo = b'{"ofertas":[]}'
            else: cuerpo = b'{}'
            api['llamadas'] += 1; api['bytes'] += len(cuerpo); api['detalle'][nombre] = api['detalle'].get(nombre, 0) + 1
            return await r.fulfill(body=cuerpo, content_type='application/json' if 'foto' not in nombre else 'image/webp', headers={'cache-control': 'public, max-age=31536000, immutable'} if 'foto' in nombre else {})
        if u.startswith(ORIGEN):
            p = u[len(ORIGEN):].split('?')[0].split('#')[0]
            if p in ('', '/'): p = '/index.html'
            f = os.path.join(APP, p.lstrip('/'))
            if os.path.isfile(f):
                return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
            return await r.fulfill(status=404, body='')
        return await r.abort()
    await ctx.route('**/*', ruta)
    await ctx.add_init_script(path=os.path.join(AQUI, 'sembrar.js'))
    pg = await ctx.new_page(); ref.append(pg)
    errores = []; pg.on('pageerror', lambda e: errores.append(str(e)))
    await pg.goto(ORIGEN + '/'); await pg.evaluate(f"localStorage.setItem('__SEMILLA', JSON.stringify({{modelo:'{SEMILLA}'}})); localStorage.setItem('__USER', {json.dumps(persona or '')}); localStorage.setItem('feria.modo','firebase')")
    out = []
    primero = True
    for nombre, accion in pasos:
        a0 = dict(api)
        if primero: await pg.goto(ORIGEN + '/#inicio'); await pg.reload(); primero = False
        await pg.evaluate("window.__FS && window.__FS.reiniciar && window.__FS.reiniciar()")
        api0 = (api['llamadas'], api['bytes'])
        await accion(pg)
        await pg.wait_for_timeout(2500)
        st = await pg.evaluate("window.__FS.st")
        out.append({'paso': nombre, 'lecturas': st['lecturas'], 'escrituras': st['escrituras'], 'consultas': st['consultas'] + st['gets'],
                    'kb_firestore': round(st['bytes'] / 1024), 'api_llamadas': api['llamadas'] - api0[0], 'kb_api': round((api['bytes'] - api0[1]) / 1024),
                    'por_coleccion': st['porColeccion']})
    out.append({'paso': '_errores', 'errores': errores[:3]})
    await b.close()
    return out

async def nada(pg): pass
def ir(h):
    async def f(pg): await pg.evaluate(f"location.hash='{h}'")
    return f
def buscar(q):
    async def f(pg):
        await pg.evaluate("location.hash='#inicio'"); await pg.wait_for_timeout(400)
        await pg.fill('#top [data-top-buscar] input', q); await pg.press('#top [data-top-buscar] input', 'Enter')
    return f
async def recargar(pg): await pg.reload()

async def main():
    async with async_playwright() as pw:
        r = {}
        r['anonimo'] = await correr(pw, None, [
            ('inicio (primera carga, incluye arranque)', nada), ('buscar "zapatillas"', buscar('zapatillas')), ('buscar "remera"', buscar('remera')),
            ('categoría ropa', ir('#categoria-ropa')), ('producto', ir('#producto-p3')), ('tienda', ir('#tienda-tienda-0')),
            ('volver al inicio', ir('#inicio')), ('recargar la app', recargar)])
        r['comprador'] = await correr(pw, 'comp', [
            ('inicio (con sesión: campanita)', nada), ('actividad', ir('#notificaciones')), ('lo que necesito (35 ofertas)', ir('#solicitar')),
            ('favoritos', ir('#favoritos')), ('volver al inicio', ir('#inicio'))])
        r['vendedor'] = await correr(pw, 'vend0', [
            ('inicio (con sesión: campanita)', nada), ('mi negocio', ir('#panel')), ('oportunidades', ir('#oportunidades'))])
        json.dump(r, open(SALIDA, 'w'), ensure_ascii=False, indent=1)
        for p, l in r.items():
            print('==', p)
            for x in l:
                if x['paso'] == '_errores': print('   errores:', x['errores']); continue
                print(f"   {x['paso']:<42} lect {x['lecturas']:>5}  escr {x['escrituras']:>3}  cons {x['consultas']:>3}  firestore {x['kb_firestore']:>7} KB  api {x['api_llamadas']} ({x['kb_api']} KB)")
asyncio.run(main())
