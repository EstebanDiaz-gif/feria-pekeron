# Fase 4.4: optimización profunda de consumo + preparación de pruebas integrales aisladas. Informe

Fecha: 28/12/2026 · Ramas: marketplace `ronda-development` (commits `8481929`, `99412bf`, `dee3e46`), Gestión `fase-4-4-consumo` (`c50d59e`, `2ea2fd0`).
`main`, producción, reglas reales, dominios y secretos: **sin tocar**. No se activó Blaze ni ningún servicio pago.
Las fases 4.1, 4.2 y 4.3 siguen funcionando (todas sus pruebas pasan).

## 1. Cómo se midió

Nada se midió contra producción. Hay dos bancos de medición en `herramientas/consumo/`:

- **Navegador** (`cliente.py`): la app real en Chromium con un Firestore **simulado que cuenta** lecturas, escrituras y bytes (`stub/`), 600 publicaciones con fotos reales de tamaño típico (~110 KB por publicación antes), 30 tiendas y 35 ofertas en una solicitud. Resultados en `resultados/cliente-antes.json` y `cliente-despues.json`.
- **Servidor** (`servidor.mjs`): las Functions reales de Cloudflare en Node, con un Firestore REST simulado que cuenta subsolicitudes, lecturas **por proyecto**, bytes y CPU (descontando el trabajo del simulador), y una Cache API simulada con vencimiento. Resultados en `resultados/servidor-antes.json` y `servidor-despues.json`.
- **Escenarios** (`escenarios.mjs`): combina el costo **medido** de cada pantalla con un modelo de uso **supuesto** (editable al principio del archivo). Los totales diarios son **estimaciones**.

Límites de los planes gratis verificados hoy en las páginas oficiales:

| Servicio | Límite gratis |
|---|---|
| Firestore (Spark), por proyecto | 50.000 lecturas, 20.000 escrituras y 20.000 borrados por día; 1 GiB guardado; 10 GiB de transferencia por mes |
| Cloudflare Workers / Pages Functions | 100.000 pedidos por día; 10 ms de CPU por pedido; 128 MB de memoria; 50 subsolicitudes externas por pedido |
| Cloudflare KV | 100.000 lecturas y 1.000 escrituras por día (**no se usa** KV nuevo en esta fase) |
| Cache API de Cloudflare | Sin costo; no cuenta como subsolicitud externa; es por ubicación |

## 2. Consumo antes y después (medido)

### 2.1 Servidor: `/api/gestion` (catálogos de Gestión en el marketplace)

| Caso | Antes | Después |
|---|---|---|
| 5 tiendas, primer pedido | 37 subsolicitudes, respuesta 12,6 MB | 5 subsolicitudes, 70 KB |
| 30 tiendas × 80 productos | **212 subsolicitudes (falla: pasa de 50)**, 241 lecturas, 76 MB, ~1.000 ms CPU | 5 subsolicitudes por pedido; se completa en 11 pedidos; respuesta final 698 KB |
| 30 tiendas × 300 productos | **1.052 subsolicitudes**, 283 MB | 5 subsolicitudes, 87 KB el primer pedido |
| 300 tiendas | no se pudo medir (sin memoria) | 5 subsolicitudes máx.; se completa en 101 pedidos; CPU máx. 35 ms en Node |
| Refresco cada 15 min sin cambios | se rearmaba todo | **2 subsolicitudes y 2 lecturas** |
| 10 % de las tiendas cambian | se rearmaba todo | 5 subsolicitudes |
| 10 pedidos simultáneos en frío | **1.220 subsolicitudes** | 5 a 6 (un solo refresco a la vez) |
| 20 % de Gestión con errores | 104 subsolicitudes y no se guardaba en caché (cada visita repetía) | responde con lo que tiene y reintenta a los 60 s |

Las fotos de Gestión ya no viajan dentro del JSON: van por `/api/gfoto`, con caché inmutable de 1 año (≤2 subsolicitudes por bloque).

### 2.2 Servidor: estado de ofertas (`/api/ofertas/estado`)

- Con 30 ofertas: **≤3 subsolicitudes a Gestión** (lecturas agrupadas con `batchGet`), antes una por oferta.
- Más de 30: se piden en tandas de 30.

### 2.3 Navegador (marketplace)

| Pantalla | Lecturas antes → después | Transferencia antes → después |
|---|---|---|
| Inicio completo (primera carga) | ~107 → 64 | ~13,4 MB → 495 KB |
| Buscar "zapatillas" | 404 → 48 | 82 MB → 461 KB |
| Categoría | 100 → 0 (reutiliza lo ya leído) | 20 MB → 0 |
| Producto | 9 → 10 | 1,5 MB → 183 KB |
| Volver al inicio | 76 → 12 | 13,4 MB → 114 KB |
| Actividad (comprador) | 191 → 75 | 23 MB → 195 KB |
| Lo que necesito (35 ofertas) | 361 → 74 | 68 MB → 694 KB |
| Mi negocio (vendedor) | 254 → 79 | 27 MB → 194 KB |
| Oportunidades | 25 → 5 | 4,1 MB → 1 KB |

Nota: en la versión "antes", el inicio repartía su carga entre "inicio" y "volver al inicio" (se cuentan juntos). La primera carga "después" lee un poco más de documentos sueltos (configuración y tiendas) pero baja 27 veces menos datos.

## 3. Mejoras realizadas

**Marketplace, servidor (Cloudflare):**
- Presupuesto de 40 subsolicitudes por pedido (margen de 10 sobre el límite) y 300 productos. Si no alcanza, responde lo armado y sigue en el próximo pedido.
- Lista de tiendas incremental: solo lee las que cambiaron (`ca` en `feria/{sid}`). La lista completa se lee 1 vez por hora.
- Copia por tienda en memoria y en la Cache API; un solo refresco a la vez; respuesta anterior mientras se refresca.
- Lecturas agrupadas (`batchGet`) en catálogo, vínculos, ofertas y cobros.
- Fotos y logos fuera del JSON (`/api/gfoto`).
- Frenos por IP **antes** de verificar tokens o leer Firestore (vínculo, envío y estado de ofertas).
- No se guarda en caché un error temporal.

**Marketplace, navegador:**
- Paginación de 48 con "Ver más" en búsqueda, tienda, coincidencias y ofertas recibidas.
- Búsqueda en el servidor por prefijos (`pre`) en lugar de bajar todo y filtrar; con respaldo si falta el índice.
- Miniatura de 280 px en la publicación; fotos completas aparte (`fotosPub/{id}`), solo al abrir el producto.
- Memoria compartida de 3 minutos para consultas públicas, sin duplicados; se borra al cambiar de cuenta y después de escrituras propias.
- Fundadores guardados 6 h; favoritos y consultados de la Actividad cada 30 min.
- Consultas recibidas: solo las 200 más recientes.

**Gestión:**
- Al publicar catálogo o lista de precios marca `feria/{sid}.ca` (una escritura chica); las reglas solo permiten a un miembro cambiar ese campo.
- El worker de cobros lee los bloques de la lista agrupados (antes podía pasar de 50 subsolicitudes con listas grandes).

## 4. Seguridad de la optimización

- **Nunca se autoriza una oferta con caché vencida:** enviar una oferta siempre relee vínculo, autorización de Gestión y producto en el momento.
- Tres estados de oferta: `disponible`, `no-disponible` (producto, talle, vínculo o tienda) y **`sin-verificar`** (Gestión no respondió). La pantalla muestra "Sin confirmar por ahora" y no la da por perdida.
- Talles y variantes: el estado vuelve a revisar el talle pedido en el catálogo vigente.
- Más de 30 ofertas: se recorren en tandas de 30, probado en el emulador.
- Ningún dato privado de Gestión (costos, caja, clientes, empleados) pasa por las Functions: solo el catálogo público resumido.
- Los permisos siguen en las reglas y en el servidor, no en el navegador.

## 5. Resultados de las pruebas

| Prueba | Resultado |
|---|---|
| Unitarias del marketplace (`test/`) | 79/79 |
| Emulador del marketplace + reglas de Gestión `fase-4-4-consumo` (CI `dee3e46`) | ✔ |
| Navegador: recorrido 3B | 29/29 |
| Navegador: auditoría | 49/49 |
| Navegador: ofertas con Gestión | 58/58 |
| Navegador: vinculación | 26/26 |
| Navegador: campanita | sin errores |
| Gestión: emulador (CI `c50d59e`) | ✔ |
| Gestión: worker | 56/56 |
| Gestión: unitarias | 138 OK; fallas que ya existían antes de esta fase (`catpub.sim` inestable, `access` y `handlers` sin `../lib/`) |

## 6. Capacidad estimada en los planes gratuitos (ESTIMADO)

Supuestos por día: cada comprador abre la app 2 veces, hace 3 búsquedas, ve 4 productos; 30 % tiene sesión, 20 % tiene una solicitud abierta; cada comercio entra 2 veces y publica 1 vez; un tercio usa Gestión, con 8 cambios de catálogo por día. Editables en `escenarios.mjs`.

| Escenario (activos por día) | | Lecturas marketplace | Lecturas Gestión (desde marketplace) | Pedidos Cloudflare | Subsolicitudes máx. | Transferencia Firestore/mes |
|---|---|---|---|---|---|---|
| 5 comercios / 10 compradores | Antes | 19.546 | 352 | 72 | 11 | 100 GB ⚠ |
| | Después | 5.574 | 228 | 742 | 5 | 1,3 GB |
| 30 / 100 | Antes | 183.520 ⚠ | 1.504 | 520 | 51 ⚠ | 968 GB ⚠ |
| | Después | 49.840 (en el límite) | 628 | 6.900 | 5 | 12 GB ⚠ |
| 100 / 300 | Antes | 556.530 ⚠ | 4.816 | 1.660 | 166 ⚠ | 2.920 GB ⚠ |
| | Después | 152.470 ⚠ | 1.778 | 20.960 | 5 | 37 GB ⚠ |
| 300 / 1000 | Antes | 1.835.200 ⚠ | 14.464 | 5.200 | 501 ⚠ | 9.676 GB ⚠ |
| | Después | 498.400 ⚠ | 5.128 | 69.000 | 5 | 122 GB ⚠ |

⚠ = pasa el límite gratis. Escrituras: siempre muy por debajo de 20.000.

**Lectura de la tabla:**
- Antes, Pekeron **no entraba** en el plan gratis ni con 5 comercios y 10 compradores (por la transferencia) y `/api/gestion` fallaba con 30 tiendas.
- Ahora entra con comodidad hasta unos **15–20 comercios y 50–70 compradores activos por día**, y llega justo a **30 / 100** (la meta del piloto).
- Cloudflare y el proyecto de Gestión quedan holgados en todos los escenarios. El cuello de botella es **Firestore del marketplace** (lecturas y transferencia), porque cada visitante lee sus propias listas.
- Para 100 / 300 o más hace falta el paso siguiente (sección 7.1).

## 7. Limitaciones pendientes

1. **Lecturas por visitante en el marketplace.** Es lo que limita la capacidad. Solución propuesta (no implementada, necesita tu aprobación porque suma una cuenta técnica de solo lectura y una regla): una **copia compartida del catálogo público** en Cloudflare (`/api/catalogo`), refrescada cada 5 minutos solo con lo que cambió. Las lecturas pasarían a depender de cuántas publicaciones cambian y no de cuánta gente mira (estimado: menos de 5.000 por día aun con 1.000 compradores).
2. **Transferencia de Firestore** (10 GiB/mes): las miniaturas (~9 KB) son la mayor parte. Bajarlas a 200 px reduciría ~40 %; con la copia compartida pasarían por Cloudflare, que no cobra transferencia.
3. `/api/gfoto`: cada foto de Gestión que alguien ve por primera vez es un pedido de Cloudflare (el navegador después la guarda). Estimado: 15.000 por día con 1.000 compradores.
4. El JSON de Gestión todavía trae todos los productos de todas las tiendas: ~7 MB sin comprimir con 300 tiendas × 80 productos (estimado ~1 MB comprimido). Con más de 100 tiendas conectadas conviene paginarlo.
5. CPU: medida en Node, máx. 35 ms por pedido al armar 300 productos, y 76 ms cuando una instancia nueva rearma 300 tiendas desde la Cache API. El límite gratis es 10 ms; Cloudflare tolera picos, pero **hay que confirmarlo en el entorno de pruebas** con datos reales (error 1102 si se pasa). Si hace falta, se baja el presupuesto de productos por pedido.
6. La búsqueda nueva necesita el índice `pre` publicado. Las publicaciones existentes no tienen `pre` hasta que se editan (hace falta un script único de migración, en el entorno de pruebas primero). Mientras tanto, el respaldo busca como antes.
7. Los frenos por IP son por instancia de Cloudflare (no globales). Sirven contra abuso simple; el límite fuerte sigue en las reglas y en el servidor.
8. Una consulta `documentId in` no sirve para publicaciones (las reglas no pueden autorizarla), por eso favoritos se leen de a uno con memoria de 30 min.
9. **App de Gestión (proyecto `controlcompraventa`)**: se auditó y no se cambió en esta fase. Para el rubro ropa, el administrador escucha en tiempo real **todos** los movimientos históricos (`movs`) y el stock completo; cada vez que abre la app desde cero se releen. Es el mayor consumo de ese proyecto y conviene limitarlo a los últimos meses en una fase propia.
10. Mercado Pago (cobros del almacén) no se prueba en el entorno aislado: `PAGOS_URL` queda vacío allí a propósito.

## 8. Entorno de pruebas aislado

Ya está programado (no lee ni escribe datos reales):

- **Marketplace:** en `https://pekeron-mkt-pruebas.pages.dev` o en las vistas previas de rama (`ronda-development.feria-pekeron.pages.dev`), la app usa `firebasePruebas` de `js/config.js`. Si está vacío, funciona en **modo local** (datos de demostración en el celular), nunca con el proyecto real. Si alguien pega por error la configuración real, la rechaza. Muestra el aviso "Entorno de pruebas".
- **Functions:** solo leen Firestore si el dominio es real (producción) o si `ENTORNO=pruebas` con proyectos **distintos** de los reales. En cualquier otro caso responden "modo local" o 404.
- **Gestión:** en `https://pekeron-gestion-pruebas.pages.dev` usa `FIREBASE_PRUEBAS`; si está vacío, muestra "Falta configurar Firebase" y no se conecta. No lee la configuración real de la plataforma ni usa Mercado Pago, y conecta con el marketplace de prueba.

Lo que tenés que configurar a mano está en la sección 9 (todo gratis).

## 9. Lo que tenés que hacer a mano (antes de las pruebas integrales)

**A. Firebase (dos proyectos nuevos, plan Spark gratis)**
1. En console.firebase.google.com → Agregar proyecto → `pekeron-mkt-pruebas` (sin Google Analytics). Repetir con `pekeron-gestion-pruebas`. **No** pasar a Blaze.
2. En cada uno: Firestore Database → Crear base de datos → modo producción → ubicación `southamerica-east1`.
3. En cada uno: Authentication → Comenzar → habilitar **Correo/contraseña** y **Google**.
4. Authentication → Configuración → Dominios autorizados: agregar `pekeron-mkt-pruebas.pages.dev` y `ronda-development.feria-pekeron.pages.dev` (marketplace) y `pekeron-gestion-pruebas.pages.dev` (Gestión).
5. Configuración del proyecto → Tus apps → Web (`</>`) → registrar → copiar el bloque `firebaseConfig` de cada proyecto y **pasármelo** (no son secretos). Yo lo pego en `js/config.js` y en `firebase-config.js` de las ramas de prueba.
6. Crear en el proyecto de prueba del marketplace dos usuarios técnicos (Authentication → Agregar usuario): `verificador@pruebas.pekeron` y `ofertas@pruebas.pekeron`, con contraseñas largas que **solo vos** guardás. Pasame solo sus **UID** (no las contraseñas); los pongo en las reglas de prueba.
7. Las reglas e índices de prueba los publico yo con tu OK, o los pegás vos en Firestore → Reglas / Índices de cada proyecto de prueba. Nunca en `controlcompraventa` ni en el proyecto real del marketplace.

**B. Cloudflare (gratis)**
1. Workers y Pages → Crear → Pages → Conectar a Git → `feria-pekeron` → nombre `pekeron-mkt-pruebas`, rama de producción `ronda-development`, sin comando de compilación, carpeta `/`.
2. Repetir con `controlcompraventa` → nombre `pekeron-gestion-pruebas`, rama `fase-4-4-consumo`.
3. En `pekeron-mkt-pruebas` → Configuración → Variables y secretos (entorno Producción de ese proyecto de prueba):
   - Variables: `ENTORNO=pruebas`, `PROYECTO_FERIA=<id del proyecto mkt de prueba>`, `PROYECTO_GESTION=<id del proyecto gestión de prueba>`, `ORIGENES_GESTION_EXTRA=https://pekeron-gestion-pruebas.pages.dev` (para que la Gestión de prueba pueda conectarse).
   - Secretos (tipo "Secreto"): `CLAVE_FERIA` y `CLAVE_GESTION` (el `apiKey` web de cada proyecto de prueba), `VERIF_EMAIL`/`VERIF_PASS` y `OFERTAS_EMAIL`/`OFERTAS_PASS` (los usuarios técnicos de prueba), `VINCULO_PIMIENTA` (un texto largo al azar, distinto del real).
   - **No** crear KV ni ningún servicio pago.
4. No tocar los proyectos `feria-pekeron` ni el de Gestión real, ni los dominios.

Cuando esté hecho, avisame y conecto las configuraciones, siembro datos de prueba y corremos las pruebas integrales.

## 10. Cómo probar desde tus celulares y la computadora

1. Abrí `https://pekeron-mkt-pruebas.pages.dev` en Chrome (Android), Safari (iPhone) y la PC. Tiene que aparecer el aviso **"Entorno de pruebas"**.
2. Creá cuentas de prueba con correos que no uses para nada real (por ejemplo `tu.nombre+comprador@gmail.com`).
3. Recorrido comprador: buscar, abrir producto, consultar por WhatsApp, guardar favorito, publicar "Lo que necesito".
4. Recorrido vendedor: crear tienda, publicar con fotos, ver "Oportunidades", ofertar.
5. Gestión: abrí `https://pekeron-gestion-pruebas.pages.dev`, creá una tienda de prueba, cargá productos, publicá el catálogo y conectala desde Ajustes → Feria Pekerón. En el marketplace de prueba ofertá con un producto de Gestión.
6. Probá con datos móviles y con el modo avión a mitad de camino (la oferta debe quedar "Sin confirmar por ahora", no perdida).
7. Desde la PC, en la consola de Firebase de prueba → Uso, mirá las lecturas del día y comparalas con la tabla de la sección 6.

## 11. Tareas para habilitar producción (más adelante, con tu autorización)

1. Publicar los índices de `firestore.indexes.json` en el proyecto real del marketplace (esperar a que terminen de crearse).
2. Publicar las reglas del marketplace (4.2, 4.3 y 4.4: `fotosPub`, `nfotos`, `pre`).
3. Publicar las reglas de Gestión con `ca` y, después, Gestión con el aviso de cambios.
4. Crear las cuentas técnicas reales y cargar los secretos en Cloudflare.
5. Script único para agregar `pre`, miniatura y `fotosPub` a las publicaciones existentes (probado antes en pruebas).
6. Transición: mientras haya tiendas de Gestión sin `ca`, el servidor las revisa por cabecera (ya soportado).
7. Confirmar la CPU real de `/api/gestion` en Cloudflare (sección 7.5).
8. Alertas: presupuesto en $0 con aviso por correo (Google Cloud) y aviso de errores en Cloudflare.
9. Decidir la copia compartida del catálogo (7.1) antes de pasar de ~30 comercios / 100 compradores activos por día.
10. Publicar el recargo nocturno corregido (rama `fix-recargo-nocturno-mp`) cuando lo apruebes.
