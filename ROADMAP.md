# Ronda — etapa 1 (sobre Feria Pekeron)
Fecha: 21/12/2026. Nombre provisional. Base de código: main, commit 45b1f3f1cba79b8d4089f119065045f96302124b.

## Decisiones de producto
- Conservar catálogo, cuentas, PWA, publicación gratuita, WhatsApp, tiendas, fundadores y puente de solo lectura con Pekeron Gestión.
- No activar Blaze, no habilitar facturación, no crear una base de datos nueva; desarrollar sobre el proyecto Feria existente. No tocar controlcompraventa.
- Sin checkout, cobros, riders ni seguimiento GPS por ahora. El comprador y el vendedor coordinan el pago y la entrega.
- Mantener la identidad actual mientras validamos el nombre y la marca. El nuevo flujo es independiente de la futura estética.
- No introducir frameworks ni dependencias de pago.

## Primera etapa — implementada en la copia de desarrollo; pendiente de revisión y despliegue
- Limitar consultas en Firestore cuando el límite no cambia el orden o filtros del cliente. Búsqueda de texto y precio conservan la ventana original de 300 resultados; los fundadores mantienen su sección original. Destacados optimizados con índice propio (fallback antiguo ante falta de índice).
- Perfiles de usuario solo legibles por el dueño; información comercial elegida para tiendas/publicaciones sigue pública. Consultas WhatsApp autenticadas, no autoconsultas. No es una defensa completa frente a spam autenticado; incorporar App Check y controles antes de publicidad masiva.
- Insignia fundador para cuentas comercio o particulares con una publicación disponible propia; conservar los números adjudicados anteriormente.
- Medir base64 real de las fotos para reducir fallos por tamaño máximo de Firestore; las publicaciones existentes de mayor tamaño conservan el límite anterior al editar sin aumentar el peso. Aún faltan miniaturas externas, paginación y optimización de lecturas públicas en Gestión.
- Solicitudes de compra: una activa por comprador (24 horas si es urgente, 7 días si no); zona, categoría, producto, talle opcional, presupuesto y detalles. Vencimiento lógico; no se usa TTL de pago ni se borra automáticamente el historial.
- Coincidencias iniciales por texto, zona, categoría, talle, disponibilidad y presupuesto; sugerencias de los dos catálogos, no confirmación de stock.
- Vendedores independientes con publicaciones activas pueden responder con su producto propio y un precio alternativo dentro del presupuesto. Una oferta por vendedor y versión de solicitud, actualizable. El comprador consulta ofertas y contacta por WhatsApp o por el detalle del producto.
- Campanita interna: oportunidades compatibles de hasta dos canales del vendedor cuando la app consulta notificaciones; la sección Oportunidades permite elegir todos sus canales. Se consultan hasta 20 solicitudes recientes por canal y hasta 30 ofertas por solicitud. Es un límite de piloto, no push en tiempo real.
- Local IndexedDB actualizado sin borrar tablas previas. Las pruebas local en memoria cubren las operaciones fundamentales.

## Verificación y condiciones para publicar
1. Mantener main intacta; aplicar los cambios en una rama de prueba desde el commit indicado. Ejecutar npm test y revisar todos los cambios. Probar en local con python3 -m http.server 8080; el dominio localhost usa IndexedDB, no Firestore real. La etapa 2 restringe los orígenes reales a dos HTTPS exactos, bloquea acceso desde previews a Firebase y Gestión (también en la función Cloudflare).
2. Las pruebas de JavaScript NO compilan las reglas de Firestore. Antes del lanzamiento comprobar reglas en el emulador o proyecto de pruebas controlado. Verificar: perfil ajeno denegado, consulta anónima denegada, asignación fundador de un comprador denegada, solicitud ajena no editable, solicitud cerrada/vencida no admite oferta, oferta de producto ajeno denegada, lectura de ofertas de otro comprador denegada, lista de oportunidades limitada. Probar además cuenta con correo, Google si habilitado, publicación/editado, favoritos, integración y service worker.
3. Crear índices compuestos en Firebase Console > Firestore Database > Índices > Compuestos, **solo en proyecto feria-pekeron**, sin eliminar otros:
   - Colección publicaciones: disponibilidad ascendente, destacada ascendente, creado descendente. Ámbito colección.
   - Colección solicitudes: canal ascendente, estado ascendente, creado descendente. Ámbito colección.
   El enlace de creación de índice ofrecido por Firestore al ejecutar una consulta es la referencia definitiva si el orden difiere. Esperar hasta que ambos estén habilitados. El destacado usa fallback mientras falte su índice; las oportunidades requieren su índice.
4. Guardar una copia de las reglas actuales. Revisar y publicar firestore.rules únicamente en el entorno de prueba primero. En producción coordinar frontend y reglas (la antigua app no envía el nuevo campo pub del fundador). No tocar reglas del proyecto controlcompraventa. No publicar reglas a ciegas: verificar mediante pruebas de dos cuentas reales de test.
5. Revisar en móvil: abrir #solicitar como comprador; registrar solicitud de zapatillas blancas talle 39; como otro vendedor, crear producto con talla y zona; abrir #oportunidades, responder; volver al comprador, verificar oferta y enlace WhatsApp; cerrar solicitud; comprobar que no admite nuevas ofertas. Comprobar modo offline, errores de red, cambio de cuenta y caché v15.
6. Revisar los documentos de privacidad/condiciones y la exposición del contacto comercial antes de publicidad. El campo libre no debe contener datos personales. Ninguna alerta de spam o moderación sustituye la supervisión de contenido.
7. Solo después de validar todo: abrir PR, revisar, mergear y desplegar con la configuración actual. No activar facturación ni configurar secretos sin autorización.

## Etapa 2: aislamiento y seguridad
- Ejecutar `npm test` y `npm --prefix security test` (instalación previa en README). El proyecto demo-ronda no contiene datos reales y se borra al iniciar cada suite. No publicar reglas ni índices automáticamente.
- Verificar en el preview nuevo de Cloudflare el aviso Modo prueba y ausencia de llamadas a Firebase/`/api/gestion` en la pestaña Red. Recargar con conexión para actualizar el service worker. Una versión anterior del preview no está aislada: no usarla.
- La lista de orígenes solo evita conectar por accidente; la autorización de usuarios depende de las reglas de Firestore.
- Antes de abrir a público, revisar el control de coincidencia de localidad/talle/stock en las reglas: la validación del cliente es más estricta que la del servidor. No asumir que evita ofertas incompatibles si alguien llama directamente a la API. Revisar también límites antiabuso y PII en texto libre.
- Mantener la marca Feria Pekerón, los dominios y el catálogo existente hasta completar la funcionalidad.

## Pendientes prioritarios
- Auditar del lado Pekeron Gestión las reglas del catálogo y stock públicos, alta/baja de tiendas y caché. Los comercios importados aparecen como resultados automáticos, pero sus UID sintéticos no son cuentas Firebase de Feria: aún no pueden recibir solicitudes dirigidas ni responder directamente. Diseñar vinculación verificable desde Gestión, sin doble carga de catálogo ni exposición de datos internos.
- Optimizar las consultas de fundadores y notificaciones, separar miniaturas, paginar catálogo, controlar cuota, deduplicar consultas y proteger contra abuso. La ventana de búsqueda de 300 resultados no es una búsqueda global exhaustiva. Los perfiles ya registrados y las reglas actuales de producción deben probarse antes de migrar.
- Definir marca y dominio; conservar URLs y claves locales o planificar redirección. Crear landing y QR diferenciados para vendedores, compradores y campaña, métricas sin datos personales.
- Piloto de captación de comercios y compradores; medir consultas, ofertas, contactos, ventas declaradas y recurrencia.
- Ronda Clips: diseño vertical, videos moderados, almacenamiento y distribución separados. No almacenar videos en Firestore ni activar Blaze para resolverlo hasta contar con presupuesto.
- Solo después de validar demanda: destacados pagos, planes, cobro, logística y riders.

## Costos
No se incorporaron dependencias de pago ni se habilitó Blaze. El código usa autenticación y Firestore existentes; el modo local no necesita credenciales. Los límites del plan gratuito siguen aplicando, incluidos índices, lecturas y transferencia. No garantizar costo cero a medida que crezca el uso.

## Etapa 3 — notificaciones eficientes (rama ronda-development, 23/12/2026)
- `js/lib/campana.js` coordina la campanita: una sola consulta a la vez por cuenta, resultado guardado en memoria 3 minutos (TTL),
  respuesta descartada si cambia la sesión durante la carga, y espera creciente ante errores (30 s → 30 min). `forzar` la salta.
- Se refresca al abrir, cada 10 minutos con la app visible, al volver a la app (`visibilitychange`, solo si pasó el TTL) y
  enseguida después de acciones propias (publicar o cerrar una solicitud, enviar una oferta). En segundo plano no consulta.
- Decisión: refresco dirigido, no listeners en tiempo real. Un `onSnapshot` mantiene la conexión abierta y cobra una lectura por
  cada cambio mientras la app está abierta; para el piloto alcanza con refrescar en los momentos de uso. Revisar si se necesita
  inmediatez (por ejemplo, un listener acotado solo a las ofertas de la solicitud propia mientras esa pantalla está abierta).
- "Ya lo vi" por cuenta y dispositivo (`feria.notif.visto.<uid>`); la clave vieja se usa una vez como punto de partida.
- Vendedor: si ya ofertó desde este dispositivo, la oportunidad aparece como "Ya ofertaste" (estado, no suma a la campanita).
  Se guarda localmente (`feria.ofertas.enviadas.<uid>`, máx. 50) para no sumar lecturas; en otro dispositivo puede volver a
  verse como oportunidad hasta que se resuelva del lado del servidor.
- Comprador: cada actualización de una oferta (cambia su fecha) vuelve a avisar. Solicitud cerrada o vencida: sin avisos.
- Menos lecturas por armado: favoritos seguidos 30 → 12, consultados 20 → 10, publicaciones de tiendas 80 → 40.
- Sin reglas ni índices nuevos: solo se usan lecturas que ya existían.
- Pendiente: avisos con la app cerrada (FCM + servidor confiable), medir lecturas reales por usuario en Firebase.

## Etapa 3B — rediseño integral de UI/UX (rama `ronda-development`, sin publicar)

Misma app y mismos datos, con otra cara. No cambia reglas, índices, Firebase, IDs de PWA, rutas ni claves.

- **Sistema de diseño:** `css/feria.css` reescrito con tokens en `:root` (kit del 20/12/2026), base blanca,
  foco visible, áreas táctiles de 44 px. Íconos de Lucide (licencia ISC) copiados en `js/lib/iconos.js`.
  Logo auténtico sin "app": `icons/logo-pekeron-azul.png`, `logo-pekeron-crema.png`, `wordmark-pekeron-azul.png`.
- **Navegación:** Inicio / Buscar / Publicar (hoja: Vender un producto · Pedir algo) / Actividad / Cuenta.
  En la compu, menú en la cabecera. "Volver" usa el historial solo dentro de la app.
- **Pantallas:** inicio sin carrusel ni anuncio al abrir; buscar con filtros reales (condición, precio, talle,
  zona, orden) y recientes locales; producto con talle/color que viaja en el mensaje y "Retiro o envío a
  coordinar"; pedir algo con talle condicional; oportunidades con "Responder" / "Ya ofertaste"; Mi negocio;
  Actividad agrupada; Cuenta con zona, instalar opcional y "Cómo funciona".
- **Pendiente / fuera de alcance:** denunciar publicación (no existe todavía), sugerencias de búsqueda del
  servidor, onboarding guiado, foto real del vendedor en las ofertas de Gestión. Clips: etapa futura.
- **Volver atrás:** `git revert` de los commits "Etapa 3B" en `ronda-development` (o volver al commit
  `3015601`). Como no toca datos ni reglas, no hay nada que migrar.

### Cierre de la Etapa 3B (23/12/2026)
Dirección visual aprobada. Auditoría funcional completa en `docs/AUDITORIA-CIERRE-3B.md` (49/49 + 29/29 + 26/26).
Pruebas de navegador versionadas en `test/e2e/`. Pendiente fuera de este entorno: reglas en el emulador.

## Etapa 4 · Fase 4.1: catálogo liviano y seguro (en desarrollo, sin publicar)

- `functions/api/gestion.js` lee el catálogo resumido de Gestión (`public/cat`, `cat_d*`, `cat_i*`) y nunca el stock.
  Cada refresco (15 min) lee la lista `feria/` y la cabecera de cada tienda; los bloques se guardan por hash 7 días
  y `public/info` se relee solo si cambió su huella o cada 6 h. Tiendas sin resumen: en `pendientes`, sin respaldo.
- Copia compartida opcional entre ubicaciones de Cloudflare con KV (`GESTION_KV`, gratis). No está creado ni vinculado.
- Ficha de producto: "Quedan pocas unidades" en vez de la cantidad exacta.
- Detalle, consumo y migración: `docs/FASE-4-1-CATALOGO.md` del repo de Gestión (rama `fase-4-1-catalogo`).
- Pruebas: `test/gestion-resumen.test.js` (+ funcion e inscriptas actualizadas). 30/30.
