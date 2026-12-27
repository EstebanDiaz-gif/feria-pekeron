# Fase 4.2: vinculación Pekeron ↔ Pekeron Gestión. Informe de validación

Ramas: marketplace `ronda-development` y Gestión `fase-4-2-vinculo`, que sale de `fase-4-1-catalogo` y conserva la 4.1. Nada está en `main` ni en producción.

## Cómo funciona (para el comerciante)

1. En el marketplace: **Mi negocio → Conectar mi tienda**. Escribe la dirección de su catálogo (`pekeronapp.com/sutienda`) y la app le muestra un código de 8 letras, válido por 10 minutos.
2. En Gestión, un administrador entra a **Ajustes → Feria Pekerón → Conectar cuenta**, pega el código, ve el nombre y el correo (enmascarado) de quien lo pidió y toca **Sí, conectar**.
3. El marketplace se entera solo, en menos de 8 segundos, y muestra "Conectada". Cualquiera de las dos partes puede desconectar.

## Condiciones pedidas y cómo se cumplen

| # | Condición | Cómo |
|---|---|---|
| 1 | Código seguro, de un solo uso, con vencimiento y límite de intentos | 8 caracteres de un alfabeto de 32 (40 bits) con `crypto.getRandomValues`, sin sesgo. Solo se guarda el hash SHA-256 con una pimienta secreta. Dura 10 min y se borra al usarse. Límites: 10 intentos/h por admin, 30/h por IP, 5 pedidos/h por vendedor. |
| 2 | Sin dobles vínculos por confirmaciones simultáneas | La confirmación es un solo commit atómico con precondiciones: borra el pedido exigiendo que siga igual que cuando se leyó y escribe el vínculo exigiendo que el anterior no haya cambiado. De varias confirmaciones simultáneas, gana una sola; las demás reciben `concurrente` (409) y no escriben nada. Así no se bloquea nada (con transacciones, el emulador se trababa). La regla además exige `gen` exacto. |
| 3 | Un vínculo revocado no se reactiva solo | Revocar o vencer deja `estado` revocado/vencido. Las reglas solo permiten volver a "verificado" con `gen+1`, y eso solo lo hace el servidor tras una confirmación nueva de un administrador (código nuevo, nonce `fg` nuevo en Gestión). |
| 4 | No autorizar solo con la caché | `vinculoVigente(uid, sid)` consulta en vivo el vínculo y Gestión (`feria/{sid}.fu`, `fg`, catálogo activo). Queda listo para que la 4.3 lo use en cada oferta. |
| 5 | El verificador no actúa como cuenta normal | `logueado()` excluye su uid. Pruebas en el emulador: no publica, no oferta, no edita perfiles, no lee chats ni datos ajenos; solo escribe `vinculos`, `vinculoPedidos` y `vinculoLimites`. |
| 6 | Tokens, sesiones revocadas y permisos actuales | Firma RS256 con las claves públicas de Google y control de `aud`/`iss`/`exp`/`iat`/`auth_time` por proyecto. `accounts:lookup` rechaza cuentas borradas, deshabilitadas o con sesión revocada. El rol de admin se lee en vivo en `stores/{sid}/members/{uid}` con el token del propio admin. |
| 7 | Varias tiendas y sucursales | Un documento por tienda o sucursal: `vinculos/g_{sid}`. Un vendedor puede tener varios y se buscan por uid. El campo `origen` permite sumar otros sistemas sin rehacer nada. |
| 8 | Visual coherente y simple | Usa los mismos componentes y estilos del marketplace y de Gestión, en dos pasos con instrucciones cortas. Probado en celular y escritorio. |
| 9 | Recargo nocturno de Mercado Pago | Corregido aparte en la rama `fix-recargo-nocturno-mp` de Gestión, con pruebas del importe. Sin publicar (ver `docs/FIX-RECARGO-NOCTURNO-MP.md` en esa rama). |
| 10 | Unitarias, navegador y emulador oficial | Ver abajo. |

Renovación: el vínculo dura 7 días. Cuando faltan menos de 3, se renueva solo si Gestión sigue autorizando (mismo `fu` y `fg`, catálogo activo). Si no, pasa a vencido con el motivo correspondiente.

## Pruebas

| Proyecto | Tipo | Resultado |
|---|---|---|
| Marketplace | Unitarias (`node --test`), incluye 19 del servidor de vinculación con claves RSA reales | 49/49 |
| Marketplace | Navegador: vinculación (celular + escritorio) | 26/26 |
| Marketplace | Navegador: auditoría + etapa 3B (sin regresiones) | 49/49 y 29/29 |
| Marketplace | Emulador oficial: reglas + servidor contra dos proyectos (marketplace y Gestión, con las reglas reales de cada uno) | 18/18 |
| Gestión | Emulador oficial (pasos A y B de la 4.1 + vínculo) | 14/14 y 14/14 |
| Gestión | Unitarias del worker en CI | 17/17 |
| Gestión | Navegador: tarjeta "Cuenta del marketplace" | 14/14 |
| Gestión (fix) | Recargo nocturno: importe y cobro de punta a punta | 21/21 en los archivos tocados |

Hay 2 fallas previas que no tienen relación con este trabajo: `access.test.js` y `handlers.test.js` buscan `../lib/`, que no existe.

## Lo que falta para publicar (cuando lo autorices)

Firebase del marketplace:
1. Crear el usuario verificador en Authentication (correo y contraseña).
2. Reemplazar `VERIFICADOR-PENDIENTE` en `firestore.rules` por su uid.
3. Publicar las reglas.

Firebase de Gestión: publicar las reglas de la rama (agregan `fu/fg/fa` en `feria/{sid}`), junto con los pasos de la 4.1.

Cloudflare Pages del marketplace, como secretos:
- `VERIF_EMAIL`, `VERIF_PASS` y `VINCULO_PIMIENTA` (texto largo al azar).
- Nunca cargar `EMULADOR`, `FS_BASE` ni `IDT_BASE` en producción.

Gestión: publicar la app con el `feria.js` nuevo.

Sin los secretos, la API responde `deshabilitado` y el marketplace muestra la tarjeta anterior, así que no se rompe nada. Todo funciona dentro del plan gratuito, sin Blaze.

## Plan de la fase 4.3: ofertas sobre productos de Gestión

Objetivo: que un comprador pueda ofertar por un producto del catálogo de Gestión de una tienda vinculada, sin exponer datos privados.

1. **Reglas** (`ofertaValida`): aceptar `productoId` con la forma `g-{sid}-{k}` solo si existe `vinculos/g_{sid}` verificado, con `vence > request.time`, y el vendedor de la oferta es el `uid` del vínculo.
2. **Validación en vivo en el servidor**: `POST /api/ofertas/gestion` llama a `vinculoVigente(uid, sid)` en cada oferta y comprueba en el resumen público (`cat_d*`) que el producto existe, tiene stock y no está oculto (`nf`) ni desactivado (`dm`). La caché del catálogo nunca alcanza por sí sola.
3. **Precio**: se toma del resumen público en ese momento, con la misma lógica de recargo que el catálogo, nunca del navegador.
4. **Vínculo cortado**: las ofertas abiertas de esa tienda se marcan "no disponible", sin borrar el historial.
5. **Datos**: el marketplace solo ve nombre, foto, precio público y disponibilidad. Nada de costos, proveedores, cantidades exactas ni clientes.
6. **Pruebas**: reglas e integración en el emulador (oferta válida, vínculo vencido o revocado, producto sin stock, intento con otro uid), unitarias del servidor y navegador en celular y escritorio.
7. **Alcance**: todo en ramas de desarrollo y gratuito. Sin escrituras extra en Gestión: la oferta vive en el marketplace.
