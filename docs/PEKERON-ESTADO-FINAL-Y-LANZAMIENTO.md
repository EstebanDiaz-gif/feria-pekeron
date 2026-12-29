# Pekeron · Estado final y lanzamiento

Fecha: 29/12/2026 (sesión autónoma nocturna). Marketplace: `EstebanDiaz-gif/feria-pekeron`. Gestión: `EstebanDiaz-gif/controlcompraventa`.

**Resumen en una línea:** el marketplace con la fase 4.5 ya está publicado en `main` (feria.pekeronapp.com) y funciona con la configuración actual. Para activar administración, denuncias y moderación falta publicar las reglas nuevas. Para conectar Gestión faltan las cuentas técnicas y los secretos. Los cambios de Gestión quedaron preparados en una rama, sin publicar.

---

## Lo que depende de vos (en orden)

| # | Tarea | Dónde | Tiempo |
|---|---|---|---|
| 1 | Publicar las reglas nuevas del marketplace | Firebase `feria-pekeron` → Firestore → Reglas (sección 10.A) | 3 min |
| 2 | Crear el índice nuevo (copia compartida) | Link directo (10.B) | 1 min |
| 3 | Darte permiso de administrador | Firestore → colección `admins` (10.C) | 2 min |
| 4 | Crear las 2 cuentas técnicas y pasarme sus UID | Authentication (10.D) | 5 min |
| 5 | Cargar los 5 secretos en Cloudflare | Pages `feria-pekeron` (11.A) | 5 min |
| 6 | Regla de caché para fotos (recomendada) | Cloudflare → pekeronapp.com → Cache Rules (11.B) | 3 min |
| 7 | Aprobar la publicación de Gestión (rama `fase-4-5-integracion`) | Decirme "publicá Gestión" | — |
| 8 | En tu Gestión: sumar la tienda a la Feria y tocar "Publicar ahora" | Ajustes → Feria Pekerón (sección 13) | 2 min |
| 9 | Comprar el dominio y conectarlo | Sección 12 | 20 min |
| 10 | Revisar los borradores legales y completar los datos entre [corchetes] | Cuenta → Ayuda y normas | — |
| 11 | Pruebas finales desde tus celulares | Sección 14 | 30 min |

Cuando tengas los UID (paso 4), el dominio (paso 9) o quieras que publique Gestión (paso 7), avisame. También puedo publicar las reglas y los índices yo mismo desde tu Chrome, como ayer, si está conectado.

---

## 1. Funcionalidades terminadas

**Comprador:**
- Exploración sin cuenta.
- Zona.
- Búsqueda sin tildes ni mayúsculas.
- Categorías y filtros.
- Detalle del producto con talles y colores.
- Consulta por WhatsApp con el talle elegido.
- Favoritos, consultados y vistos.
- Registro (particular o comercio) e ingreso con Google.
- "Lo que necesito": pedidos y ofertas recibidas, con ofertas de productos de Gestión.
- Actividad y notificaciones.
- Instalación como PWA.
- **Nuevo:** denunciar una publicación, compartir con QR y textos de "Comprar y vender seguro".

**Vendedor:**
- Publicar con fotos (miniatura liviana y fotos completas aparte), editar, pausar, marcar vendido y borrar.
- Tienda con logo y portada.
- "¿Ya lo vendiste?" a partir de las consultas.
- Oportunidades y ofertas.
- Vendedores Fundadores (100).
- Conexión con Gestión.
- **Nuevo:** compartir la tienda y los productos con QR descargable.

**Integración con Gestión:**
- Catálogo resumido sin costos ni datos privados.
- Vinculación segura con revocación.
- Varias tiendas y sucursales.
- Precios, disponibilidad y talles.
- Fotos.
- Categoría por tienda.
- Ofertas desde productos de Gestión, verificadas contra la fuente.
- Estado de ofertas en tres estados (disponible / no disponible / sin verificar).
- Historial de ofertas.
- **Nuevo:** diagnóstico público por tienda y botón "Publicar ahora" (preparado en Gestión).

**Administración (nuevo):**
- Panel `#admin`, protegido por reglas.
- Indicadores con conteos del servidor.
- Denuncias.
- Ocultar publicaciones.
- Suspender y reactivar cuentas.
- Destacadas manuales (sin cobro).
- Fundadores.
- Anuncios internos editables.
- Links y QR de campaña.

**Confianza (nuevo):**
- Borradores de términos, privacidad, normas de publicación y consejos de seguridad.
- Sistema de denuncias.

## 2. Cambios de esta sesión

1. **Diagnóstico de la tienda "pekeron" pendiente.** Se encontraron dos causas, confirmadas leyendo los documentos públicos:
   - (a) La tienda `kvku2jzkrf` **no está sumada a la Feria**: no existe `feria/kvku2jzkrf`. Ayer figuraba, así que el interruptor se apagó en algún momento; solo el administrador puede hacerlo desde Ajustes.
   - (b) **Nunca publicó su catálogo resumido**: no existe `public/cat`. La primera publicación esperaba 1 a 2 minutos con la app abierta, y una app instalada con la versión anterior en caché no publica nada.
   - Se corrigió en Gestión (rama): la primera revisión al abrir es a los 5 s, se publica al sumarse a la Feria y hay un recuadro de diagnóstico con el botón **Publicar ahora**. Solo escribe `public/cat*`: nunca toca el stock, las ventas ni los costos.
2. **Diagnóstico público** `https://feria.pekeronapp.com/api/gestion-diag?tienda=<link>`. Dice exactamente qué falta y no muestra el id interno ni datos privados. Ya publicado y probado con la tienda real (responde "no sumada a la Feria" y "falta el catálogo resumido").
3. **Copia compartida del catálogo** (`/api/catalogo`), **sin tercera cuenta técnica**:
   - Lee como un visitante anónimo.
   - Las bajas se informan con un documento público mínimo, `bajas/{id}`, que contiene solo la hora.
   - Incluye publicaciones disponibles (hasta 1.000), tiendas (logo por enlace, sin portada) y fundadores.
   - Refresco incremental cada 5 min, de 3 lecturas.
   - Lectura completa adaptativa, de 15 min a 6 h, como mucho unas 6.000 lecturas por día.
   - Quien acaba de publicar fuerza un refresco (máximo uno cada 30 s).
   - La app la usa para todas las listas públicas, tiendas, fundadores, favoritos y ofertas.
   - Si no está disponible, vuelve a Firestore como antes.
   - Las ofertas y los permisos **nunca** se autorizan con la copia.
4. **Miniaturas por enlace** (`/api/pfoto`): inmutables con caché de 1 año. Las pausadas dan 404.
5. **`/api/gfoto` de listas de almacén:** 2 subsolicitudes, antes hasta 64.
6. **Consultas recibidas incrementales** (solo las nuevas; relectura completa cada 24 h).
7. **Seguridad:**
   - Reglas de administradores (`admins/{uid}` solo desde la consola).
   - Denuncias: una por persona y publicación.
   - Ocultar = pausada + `oculta`; el dueño no puede volver a mostrarla.
   - Cuentas suspendidas: no publican, editan, consultan, piden ni ofertan, pero pueden pausar.
   - Destacadas solo por un administrador.
   - Anuncios editables.
   - Conteos solo para administradores.
   - `bajas` con dueño y hora verificados.
8. **Panel de administración**, moderación desde el producto y anuncios del panel en Actividad.
9. **Dominio centralizado:**
   - Un solo valor en `js/lib/entorno.js` (`DOMINIO_PRINCIPAL`).
   - Script `herramientas/cambiar-dominio.mjs`, con verificación previa y aplicación.
   - Metadatos SEO y Open Graph en `index.html`.
   - En Gestión, `FERIA_URL` queda como único lugar (rama).
10. **Compartir con QR:** tienda, producto y campaña, con un generador propio (MIT, el mismo de Gestión) y sin servicios externos.
11. **Gestión: las tres pruebas que fallaban, corregidas:**
    - `access` y `handlers` importaban `../lib/` (ruta vieja) y esperaban 14 días de prueba. Ahora usan la configuración vigente de `plans.js` (10 días + 3 de cortesía). **No se cambió la lógica de cobro.**
    - `catpub.sim`: el simulador entregaba cambios fuera de orden, cosa que Firestore no hace. Pasó de 8 fallas en 12 corridas a 0 en 15.

## 3. Ramas y commits

**Marketplace:** `main` = `ronda-development` = `2d769d8`, publicado. Commits de la sesión:
- `e57a410` diagnóstico.
- `921eee5` reglas de administración.
- `df0ec88` panel, denuncias y textos legales.
- `f4ac079` copia compartida.
- `d386e52` tiendas, fundadores y consultas incrementales.
- `9b7131e` índice faltante y refresco inmediato.
- `c4a9a87` gfoto de listas.
- `2d769d8` dominio, QR y campaña.

**Gestión:**
- `main` = `2ea2fd0`, sin cambios esta noche.
- Rama preparada `fase-4-5-integracion`: `6234f19` y `4f46fb2`. **Sin publicar.**
- El arreglo del recargo nocturno sigue aparte en `fix-recargo-nocturno-mp`.

**Puntos de restauración:** rama `restauracion-2026-12-28` en los dos repositorios (lo que había antes de ayer).

## 4. Resultados de las pruebas (ejecutadas)

| Prueba | Resultado |
|---|---|
| Marketplace: unitarias y servidor (`test/`) | **90/90** |
| Marketplace: emulador de reglas (CI, `2d769d8`) | **46/46**, incluye 8 nuevas de administración y bajas |
| Navegador: administración, denuncias, QR, campaña y legales (celular 390 px y escritorio 1280 px) | **56/56** |
| Navegador: recorrido 3B / auditoría / ofertas con Gestión / vinculación / campanita | 29/29 · 49/49 · 58/58 · 26/26 · sin errores |
| Revisión visual a 360 px (panel, términos, compartir) | sin cortes ni desbordes |
| Producción (feria.pekeronapp.com): `/api/catalogo`, `/api/gestion-diag`, inicio en celular | responde bien (3 lecturas) |
| Gestión: unitarias | **118/118**, antes 2 archivos fallaban y la simulación era inestable |
| Gestión: worker de cobros | 56/56 |

**No ejecutadas** (faltan credenciales o el entorno no lo permite):
- Pruebas con Firebase y Cloudflare reales de la vinculación, las ofertas y el panel con las reglas nuevas: dependen de los pasos 1 a 5.
- Pruebas en celulares físicos.
- Mercado Pago.
- Prueba de carga contra producción: no se hace, por regla.

## 5. Errores corregidos

- Tienda de Gestión que no publicaba su resumen por la espera inicial de 60 a 120 s (rama de Gestión).
- Guardar anuncios fallaba porque el formulario traía un link a pekeronapp.com que no se aceptaba. Lo encontró la prueba de navegador.
- Con el índice faltante, la copia compartida habría hecho una lectura completa cada 5 minutos. Ahora espera su intervalo.
- `/api/gfoto` de listas recorría bloque por bloque.
- Pruebas de Gestión desactualizadas o inestables (punto 2.11).

## 6. Consumo: medido y estimado

**Medido** en el banco (`herramientas/consumo`): app real con el SDK simulado, 600 publicaciones y 30 tiendas de Gestión.

| Pantalla | 4.3 (antes) | 4.4 | 4.5 (copia compartida) |
|---|---|---|---|
| Inicio (primera carga) | ~107 lecturas, 13 MB | 64 lecturas, 495 KB | **1 lectura, 0 KB** |
| Buscar | 404 lecturas, 82 MB | 48, 461 KB | **0–1** |
| Tienda | — | 21 | **1** |
| Inicio del vendedor | — | 66 | **3** |
| "Lo que necesito" (35 ofertas) | 361 | 74 | **6** |
| Actividad del comprador | 191 | 75 | 56 (privado: favoritos, consultados, ofertas) |
| Mi negocio | 254 | 79 | 80 la primera vez; después solo las consultas nuevas |

**Estimado** por día (`node herramientas/consumo/escenarios.mjs`; los supuestos de uso están al principio del archivo):

| Activos por día | Lecturas del marketplace | % del gratis (50.000) | Pedidos Cloudflare (sin / con regla de caché) | Transferencia Firestore/mes |
|---|---|---|---|---|
| 30 comercios / 100 compradores | ~15.000 | **30%** | 8.000 / 1.900 | 1,7 GB (17%) |
| 100 / 300 | ~34.000 | **68%** | 24.000 / 6.200 | 5,1 GB (51%) |
| 300 / 1.000 | ~93.000 | 187% ⚠ | 80.000 / 19.000 | 16,8 GB ⚠ |

El piloto (30/100) y el escenario 100/300 quedan **por debajo del 80%** de las cuotas gratuitas. Para 300/1.000 todavía no alcanza (sección 7). Las escrituras quedan siempre por debajo del 10%. Todo esto son estimaciones: confirmalas con el panel de Uso de Firebase durante el piloto.

## 7. Limitaciones pendientes

1. **300 comercios / 1.000 compradores:** pasa las lecturas (pantallas privadas: Actividad y Mi negocio) y la transferencia (fotos completas del producto, ~117 KB por vista). Próximo paso: fotos completas por enlace con caché y Actividad incremental.
2. **Miniaturas sin regla de caché:** cada miniatura nueva de un comprador es una invocación de Cloudflare. Con la regla del paso 6 baja unas 4 veces. Hay que confirmar que funciona, con la cabecera `cf-cache-status: HIT`.
3. **JSON de Gestión:** trae todos los productos de todas las tiendas (~700 KB con 30 tiendas × 80 productos). Con más de 100 tiendas conectadas conviene paginarlo.
4. **CPU de `/api/gestion`:** medida en Node, hasta 35 ms al armar 300 productos (el plan gratis permite 10 ms con tolerancia). Falta verificarla en Cloudflare con datos reales.
5. **Gestión, movimientos históricos:** el administrador del rubro ropa escucha **toda** la colección `movs`. La caché local evita releerla si se vuelve a abrir antes de unos 30 minutos; si no, se lee entera. **No se cambió** para no arriesgar la exactitud de stock, balances y reportes. Plan: totales mensuales cerrados más escucha de los últimos 2 meses, con el historial a pedido. Lleva una fase propia, con pruebas de exactitud contable.
6. **Bajas:** solo las escriben los clientes nuevos y con las reglas publicadas. Hasta entonces, algo pausado o vendido puede seguir en las listas hasta la próxima lectura completa (15 min con pocas publicaciones). La página del producto siempre lee el estado real.
7. **Copia compartida:** máximo 1.000 publicaciones; si hay más, la app vuelve a Firestore. Una publicación nueva tarda hasta 5 minutos en verse para otros (para su autor, al instante).
8. **Panel:**
   - El motivo de suspensión se pide con un cuadro simple del navegador.
   - Las denuncias no cubren productos de Gestión (esos se moderan desde Gestión).
   - El anuncio emergente del inicio sigue saliendo de `js/config.js`; los del panel aparecen en Actividad.
9. **Frenos de abuso:** son por instancia de Cloudflare. Las reglas no limitan la cantidad de consultas por persona (una cuenta podría generar muchas); hoy se modera con suspensión.
10. **Textos legales:** son **borradores**. Faltan nombre, CUIT, correo y fecha (entre [corchetes]) y conviene una revisión profesional.
11. **Gestión:** las mejoras de esta noche siguen sin publicar (rama).

## 8. Publicado y preparado

**Publicado** en `main` del marketplace, compatible con las reglas activas:
- Copia compartida, diagnóstico y miniaturas.
- Panel y denuncias: sin las reglas nuevas, el panel dice "solo para el equipo" y la denuncia avisa que todavía no está habilitada.
- QR y dominio centralizado.
- gfoto de listas.
- Textos legales.

**Preparado, sin activar:**
- Reglas nuevas del marketplace (`firestore.rules` del repositorio).
- Índice `disponibilidad + actualizado`.
- Rama de Gestión `fase-4-5-integracion`.
- Script de cambio de dominio.
- Cuentas técnicas y secretos (de ayer).

## 9. Restauración

- **Código del marketplace:** pedime "volvé el marketplace a `<commit>`". Por ejemplo, `fd7a424` es el estado de ayer a la noche y la rama `restauracion-2026-12-28` el de antes de ayer. Cloudflare publica `main` solo.
- **Reglas:** Firebase → Firestore → Reglas → historial a la izquierda → elegir la versión anterior → Publicar. Las de ayer siguen ahí.
- **Copia compartida:** se apaga sin tocar código con la variable `CATALOGO_COMPARTIDO=0` en Cloudflare (Pages `feria-pekeron` → Configuración → Variables). La app vuelve sola a Firestore.
- **Gestión:** `main` no cambió. Si se publica la rama y hay problemas: volver `main` a `2ea2fd0`.

## 10. Instrucciones exactas de Firebase (proyecto `feria-pekeron`, NO `controlcompraventa`)

**A. Reglas:**
1. Abrí `firestore.rules` en GitHub (rama `main` de feria-pekeron), tocá "Raw" y copiá todo.
2. Pegalo en Firebase → Firestore Database → **Reglas**, reemplazando todo.
3. Tocá **Publicar**.

**B. Índice nuevo:** abrí este link y tocá **Crear**:
https://console.firebase.google.com/v1/r/project/feria-pekeron/firestore/indexes?create_composite=ClNwcm9qZWN0cy9mZXJpYS1wZWtlcm9uL2RhdGFiYXNlcy8oZGVmYXVsdCkvY29sbGVjdGlvbkdyb3Vwcy9wdWJsaWNhY2lvbmVzL2luZGV4ZXMvXxABGhIKDmRpc3BvbmliaWxpZGFkEAEaDwoLYWN0dWFsaXphZG8QAQ%3D%3D

**C. Ser administrador:**
1. Authentication → Usuarios → copiá tu **UID de usuario** del marketplace.
2. Firestore → Datos → **Iniciar colección** → ID `admins`.
3. ID de documento = tu UID, campo `at` (number) = `1` → Guardar.
4. Abrí la app → Cuenta → **Administración**.
5. Para otro administrador, mismo procedimiento con su UID.

**D. Cuentas técnicas** (para conectar Gestión y ofertar con sus productos):
1. Authentication → Usuarios → Agregar usuario → `verificador@feria.pekeronapp.com`, con una contraseña larga que guardás vos.
2. Repetí con `ofertas@feria.pekeronapp.com`.
3. Pasame **solo los dos UID**. Los pongo en las reglas (reemplazan `VERIFICADOR-PENDIENTE` y `OFERTAS-PENDIENTE`) y las publicamos.

**E. Dominio nuevo:** Authentication → Configuración → Dominios autorizados → Agregar dominio → el dominio nuevo.

No hace falta Blaze en ningún paso.

## 11. Instrucciones exactas de Cloudflare

**A. Secretos:**
1. Workers y Pages → **feria-pekeron** → Configuración → Variables y secretos → **Producción** → Agregar.
2. Elegí tipo **Secreto** en cada uno:
   - `VERIF_EMAIL` y `VERIF_PASS`: verificador@feria.pekeronapp.com y su contraseña.
   - `OFERTAS_EMAIL` y `OFERTAS_PASS`: ofertas@feria.pekeronapp.com y su contraseña.
   - `VINCULO_PIMIENTA`: un texto al azar de 40 caracteres o más.
3. Después de las reglas con los UID, publico una versión y los toma.

**B. Regla de caché para fotos** (recomendada, gratis):
1. Elegí la zona **pekeronapp.com** → Caching → **Cache Rules** → Create rule.
2. Nombre: `Pekeron fotos`.
3. Expresión: `(http.host eq "feria.pekeronapp.com" and (starts_with(http.request.uri.path, "/api/pfoto") or starts_with(http.request.uri.path, "/api/gfoto")))` (agregá el dominio nuevo cuando lo tengas).
4. Cache eligibility: **Eligible for cache**. Edge TTL: **Use cache-control header if present**. Deploy.
5. Verificación: abrí dos veces una miniatura (`/api/pfoto?...`). La segunda tiene que decir `cf-cache-status: HIT`. Si no, la regla no aplica a Functions en tu plan: no rompe nada y lo vemos.

**C. Opcional:** `CATALOGO_COMPARTIDO=0` apaga la copia compartida (sección 9).

No crear KV ni servicios pagos.

## 12. Vincular el dominio nuevo

1. **Comprá el dominio** y agregalo a Cloudflare (Add a site → plan Free → cambiá los nameservers donde lo compraste). Si es un subdominio de pekeronapp.com, no hace falta este paso.
2. Workers y Pages → **feria-pekeron** → **Custom domains** → Set up a custom domain → el dominio → Activate (Cloudflare crea el DNS). Esperá a que diga *Active*.
3. Avisame el dominio. Corro `node herramientas/cambiar-dominio.mjs <dominio> --aplicar`, que hace lo siguiente, y lo publico:
   - Cambia el dominio principal y deja feria.pekeronapp.com como anterior.
   - Actualiza los metadatos y el manifest.
   - Sube la versión del service worker.
4. Firebase: dominio autorizado (10.E).
5. Gestión: cambio `FERIA_URL` (una línea, `feria.js`) junto con la publicación de la rama.
6. Cloudflare: agregá el dominio nuevo a la regla de caché (11.B).
7. **feria.pekeronapp.com sigue funcionando** (links, QR impresos y apps instaladas). Cuando quieras, una *Redirect Rule* gratis la manda al dominio nuevo.
8. Los QR de campaña del panel se generan solos con el dominio principal: volvé a descargarlos después del cambio.

## 13. Orden de activación

1. Reglas (10.A) e índice (10.B).
2. Administrador (10.C) y prueba del panel.
3. Cuentas técnicas (10.D) y secretos (11.A). Yo pongo los UID en las reglas y las publico.
4. Publicación de Gestión (`fase-4-5-integracion` → `main`), con tu OK.
5. En tu Gestión (cuenta de administrador, con la versión nueva):
   - Ajustes → **Feria Pekerón** → marcá *Mostrar mis productos en la Feria*, elegí zona y categoría → **Guardar**.
   - Esperá a que el recuadro diga "N productos publicados en la Feria"; si no, tocá **Publicar ahora**.
   - Comprobá en `https://feria.pekeronapp.com/api/gestion-diag?tienda=pekeron`: tiene que decir `"listo":true`.
6. Conectá tu cuenta del marketplace desde Ajustes → Feria Pekerón (código de vinculación).
7. Regla de caché (11.B).
8. Dominio (12).
9. Paso B de la fase 4.1 (cerrar el acceso público al stock en Gestión), recién cuando los resúmenes estén verificados en todas las tiendas.

## 14. Pruebas finales que tenés que hacer vos

Con tu celular (Android), el de otra persona (idealmente iPhone) y la compu:
- Abrir el marketplace sin cuenta, buscar, filtrar y abrir un producto.
- Crear cuenta de comprador con Google.
- Publicar un producto como comercio, con 3 fotos. Verlo en el inicio desde otro celular: tarda hasta 5 minutos para los demás.
- Pausar y marcar vendido: tiene que desaparecer de las listas de los demás en minutos.
- Comprador: publicar "Lo que necesito". Vendedor: verlo en Oportunidades y ofertar.
- Ofertar con un producto de Gestión desde la tienda conectada, y desconectar la tienda (revocación).
- Denunciar una publicación con otra cuenta. En el panel: ocultarla, descartar la denuncia, destacar otra y suspender y reactivar una cuenta de prueba.
- Compartir la tienda con QR, imprimirlo y escanearlo con otro celular.
- Instalar la app (Android: "Instalar"; iPhone: Compartir → "Agregar a inicio").
- Probar con datos móviles lentos y en modo avión: mensajes de error claros.
- Revisar el panel de **Uso** de Firebase al final del día y compararlo con la sección 6.

## 15. Checklist previo al lanzamiento

- [ ] Reglas e índices publicados; tu cuenta es administradora.
- [ ] Cuentas técnicas, UID en reglas y secretos cargados.
- [ ] Gestión publicada con la fase 4.5; tu tienda `pekeron` con `"listo":true` en el diagnóstico.
- [ ] Al menos 10 productos reales en tu tienda y fotos propias.
- [ ] Textos legales completos y revisados (nombre, CUIT, correo y fecha).
- [ ] Dominio conectado, script aplicado y dominio autorizado en Firebase.
- [ ] Regla de caché funcionando (`HIT`).
- [ ] QR de campaña descargados con el dominio definitivo.
- [ ] Pruebas de la sección 14 completas en 2 celulares.
- [ ] Alerta de presupuesto en Google Cloud (Facturación → Presupuestos: $0 con aviso por correo), aunque Spark no cobra.
- [ ] Recargo nocturno de Mercado Pago: decidir si se publica (rama aparte).

---

*Documentos relacionados:* `docs/FASE-4-4-INFORME.md` (consumo y entorno), `docs/ETAPA-5-PROPUESTA.md`, `docs/FASE-4-3-INFORME.md`, `docs/FASE-4-2-INFORME.md`. Herramientas: `herramientas/consumo/` (banco y escenarios) y `herramientas/cambiar-dominio.mjs`.
