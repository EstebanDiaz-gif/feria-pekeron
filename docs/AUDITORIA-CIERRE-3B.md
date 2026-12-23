# Auditoría funcional · cierre de la Etapa 3B

Fecha: 23/12/2026 · Rama `ronda-development` · Modo prueba local (IndexedDB), sin Firebase real ni Gestión.
Catálogo de demostración: 11 productos con fotos reales en 5 tiendas (`demo/`).

## Resumen

| Prueba | Resultado |
|---|---|
| `node --test` (unitarias, reglas de negocio, campana, entorno, Gestión) | 26 / 26 aprobadas |
| `test/e2e/auditoria.py` (esta auditoría) | 49 / 49 aprobadas |
| `test/e2e/e2e_3b.py` (recorrido comprador + vendedor) | 29 / 29 aprobadas |
| `test/e2e/campana_e2e.py` (campanita, etapa 3) | sin regresiones (8 comprobaciones) |
| `test/e2e/tapado.py` (barras fijas no tapan contenido, 360 y 390 px) | aprobada |
| `test/e2e/anchos.py` (320, 360, 390, 430, 768, 1024, 1280 px) | sin desbordes ni errores |
| `test/e2e/aislado.py` (vistas previas aisladas) | sin tráfico a Firebase ni a /api/gestion |
| Reglas de Firestore en el emulador (`security/verify-rules.mjs`) | **no ejecutadas**: este entorno no puede descargar el emulador. Las reglas no cambiaron en 3B. |

## Detalle

### Comprador

| | Comprobación | Detalle |
|---|---|---|
| ✅ | navega el inicio sin registro | 11 tarjetas |
| ✅ | inicio sin productos repetidos |  |
| ✅ | pantallas privadas piden cuenta (panel, publicar, solicitar, mis-productos, oportunidades) |  |
| ✅ | categoría Ropa | 4 productos |
| ✅ | subcategoría Zapatillas | 1 |
| ✅ | búsqueda sin distinguir mayúsculas |  |
| ✅ | búsqueda sin tilde ("lampara" encuentra "Lámpara") |  |
| ✅ | filtro Usado | ['Pelota de fútbol N°5', 'Lámpara de pie de madera torneada'] |
| ✅ | filtro precio mínimo $100.000 (solo el celular) |  |
| ✅ | registro de comprador |  |
| ✅ | favorito guardado y listado |  |
| ✅ | producto visitado en Vistos |  |
| ✅ | Consultar abre WhatsApp con talle | https://wa.me/5493815123456?text=Hola!%20Vi%20%22Zapatillas%… |
| ✅ | consulta registrada en Consultados |  |
| ✅ | publica una solicitud |  |
| ✅ | no permite una segunda solicitud activa |  |
| ✅ | recibe la oferta actualizada con mensaje |  |
| ✅ | aviso "Recibiste una oferta" |  |
| ✅ | la solicitud vence a los 7 días |  |
| ✅ | vencida: puede pedir otra cosa |  |

### Vendedor

| | Comprobación | Detalle |
|---|---|---|
| ✅ | Mi negocio muestra la oportunidad real | 4 publicaciones activas 1 oportunidad nueva 1 consulta nueva |
| ✅ | "Te consultaron" muestra la consulta de la compradora |  |
| ✅ | envía oferta $45.000 |  |
| ✅ | no deja ofertar por encima del presupuesto | el campo lo marca inválido |
| ✅ | actualiza la oferta a $44.000 |  |
| ✅ | precio con separador de miles al escribir | 27.500 |
| ✅ | carga y comprime la foto |  |
| ✅ | publica con foto, talles, color, precio y stock | {"id": "42ch9fwwaetj", "precio": 27500, "talles": ["M", "L"], "colores": ["Gris"], "stock": 6, "fotos": 1} |
| ✅ | edita el precio |  |
| ✅ | la ficha muestra talles, color y precio nuevo |  |
| ✅ | pausada: no la ve nadie más |  |
| ✅ | reactiva una publicación pausada |  |
| ✅ | vendida: sin botón de consulta |  |
| ✅ | borra (con confirmación) |  |
| ✅ | edita los datos de la tienda |  |
| ✅ | "Todavía no" archiva la consulta |  |
| ✅ | Actividad del vendedor registra su oferta |  |
| ✅ | vencida: el vendedor ya no puede responder |  |

### General

| | Comprobación | Detalle |
|---|---|---|
| ✅ | no se puede editar la publicación de otro comercio | Esta publicación no es tuya. |
| ✅ | no se puede pausar lo de otro comercio (capa local) | bloqueado: Esta publicación no es tuya. |
| ✅ | los favoritos de una cuenta no aparecen en otra |  |
| ✅ | la solicitud de una cuenta no es de otra |  |
| ✅ | claves de este navegador separadas por cuenta | feria.notif.visto.local-x7eqnqryey, feria.ofertas.enviadas.local-x7eqnqryey, feria.lista.favoritos.local-c5tct |
| ✅ | sin tráfico a Firebase ni a Gestión en modo prueba | ['fonts.googleapis.com'] |
| ✅ | sin errores de JavaScript en todo el recorrido | [] |
| ✅ | inicio usable en celular lento (CPU x4, red 3G rápida) | 2.3 s hasta ver el inicio, FCP 1.1 s, 25 pedidos, 220 KB |
| ✅ | manifiesto válido (standalone, inicio, íconos existentes) | ok |
| ✅ | service worker instala y guarda la app para usar sin conexión | ['feria-v22'] · 57 archivos |
| ✅ | la app abre sin conexión (desde la caché) |  |

## Regresiones encontradas y corregidas

- Mi negocio: el ícono de cada solicitud se estiraba (estilo del contenedor) → corregido.
- Escritorio: el logo se achicaba hasta desaparecer y 'Pedir algo' se cortaba en dos líneas → la zona pasa a una segunda fila por debajo de 1440 px.
- 320 px: el aviso de modo prueba con su botón desbordaba la pantalla → ahora se acomoda en dos líneas.
- Ficha de producto: 'Consultar al vendedor' desaparecía al bajar → queda fijo en el celular con su espacio reservado.
- Formularios: categoría/subcategoría y filtros de precio se cortaban → campos apilados en pantallas angostas y textos más cortos.

## Fuera de alcance de esta auditoría (no se pueden probar acá)

- Ingreso real con correo y contraseña o con Google (Firebase Auth): en modo prueba se usan perfiles locales.
- Reglas de seguridad en el emulador de Firestore (bloqueado por la red de este entorno). La capa local replica los mismos límites (dueño, presupuesto, vigencia) y se probaron arriba.
- Instalación real en Android/iOS (se validó manifiesto, service worker y apertura sin conexión en Chrome).

## Observaciones de seguridad para la etapa 4 (sin cambios hechos)

- Las solicitudes abiertas no vencen en la base: la regla `list` permite leer solicitudes con estado 'abierta' aunque hayan pasado los 7 días (la app las filtra). Se puede sumar un control de tiempo en la regla al publicar la próxima versión.
- En Gestión, el stock de tiendas con catálogo activo es legible públicamente (lo necesita el catálogo web). Los costos ya se movieron a `costos/`, pero una tienda cuyo administrador no volvió a entrar desde ese cambio podría conservar el costo dentro del stock. Ver plan de la etapa 4.
