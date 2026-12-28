# Fase 4.3: ofertas con productos de Pekeron Gestión. Informe

Rama: `ronda-development` del marketplace. Pekeron Gestión no cambia en esta fase: solo se leen sus datos públicos. Nada está en `main` ni en producción. El arreglo del recargo nocturno sigue aparte, en `fix-recargo-nocturno-mp` de Gestión, sin publicar.

## Qué ve cada uno

**Comerciante con su tienda de Gestión conectada** (Mi negocio → Oportunidades de venta):
- Arriba, un aviso dice con qué tiendas o sucursales de Gestión puede ofertar.
- En cada solicitud compatible, el selector de producto agrupa los productos:
  - "Tus publicaciones";
  - "‹Tienda› · Pekeron Gestión", uno por cada tienda o sucursal.
- Con un producto de Gestión:
  - se muestra qué tienda ofrece y su localidad;
  - el precio es el del catálogo y no se edita;
  - no hay que cargar fotos, descripción ni precio.
- Los productos que superan el presupuesto del comprador no se ofrecen, y se avisa cuántos son.
- Puede ofertar desde varias tiendas a la misma solicitud. Cada tienda tiene su propia oferta y ninguna pisa a otra.
- Los vendedores sin Gestión siguen igual, con precio libre.

**Comprador** (Lo que necesito), con tres grupos separados:
1. **Ofertas recibidas:** foto, nombre, precio, comercio, ubicación, talle, mensaje, "Ver producto" y "Consultar" por WhatsApp. Las de Gestión llevan el sello "Comercio verificado".
2. **Ya no disponibles:** las ofertas cuyo producto se vendió, se ocultó o se quitó, o cuya tienda se desconectó. Conservan nombre, precio y comercio como historial, sin botón de consulta y con el motivo.
3. **Coincidencias en el catálogo:** productos parecidos, aclarando que **no son ofertas**.

**Actividad:**
- Avisa cada oferta recibida.
- A un comercio que vende solo con Gestión también le avisa las oportunidades nuevas.

## Seguridad

El navegador solo indica qué producto elige (tienda `sid` + clave `k`) y el mensaje. Todo lo demás lo decide el servidor (`/api/ofertas/enviar`, archivo `servidor/ofertas.js`) en el momento, con datos que no vienen del navegador. Antes de escribir, verifica:

| Qué | Cómo |
|---|---|
| Identidad del vendedor | Firma del token, vencimiento, cuenta activa y sesión no revocada |
| Perfil y solicitud propia | Lee su perfil; rechaza si la solicitud es suya |
| Vínculo vigente y no revocado | Lee `vinculos/g_{sid}` con el token del propio vendedor |
| Autorización actual en Gestión | `feria/{sid}.fu` y `.fg` tienen que seguir apuntando a ese vínculo, con la tienda encendida |
| Tienda, sucursal y producto | El producto se busca en el catálogo público de **esa** tienda. Se lee un solo bloque (el mismo reparto que usa Gestión) |
| Producto visible y disponible | Lo rechaza si no está publicado (sin stock), si es "no mostrar en Pekeron", si es de ejemplo, si no tiene precio o si el catálogo está apagado |
| Solicitud | Tiene que estar abierta, vigente y con la versión que vio el vendedor |
| Categoría, zona y talle | La categoría y la zona de la tienda tienen que coincidir. Si la solicitud pide talle, ese talle tiene que estar publicado |
| Precio y presupuesto | Precio de lista del catálogo, más el recargo nocturno si la tienda lo muestra en su catálogo (hora de Argentina). No supera el presupuesto. Sin descuentos elegidos por el vendedor |

**Quién escribe la oferta:**
- Una cuenta técnica nueva, la "cuenta de ofertas" (`OFERTAS-PENDIENTE` en las reglas), distinta del verificador de la 4.2. Al verificador no se le amplió ningún permiso.
- Por reglas, esa cuenta solo puede:
  - leer vínculos uno por uno;
  - escribir `solicitudes/{comprador}/ofertas/g_{sid}`.
- En esa misma escritura, las reglas vuelven a comprobar todo lo que pueden ver:
  - vínculo vigente del mismo vendedor y la misma tienda;
  - solicitud abierta, con la misma versión;
  - presupuesto, categoría y provincia;
  - campos exactos y la hora del servidor.
- Si la solicitud se cierra mientras se envía, la oferta se rechaza.
- El vendedor **no puede** escribir una oferta integrada, ni siquiera con un vínculo válido: las reglas solo aceptan esa escritura de la cuenta de ofertas.
- Las credenciales de esa cuenta son secretos de Cloudflare y nunca llegan al navegador.
- Si algo no se puede verificar (Gestión no responde, entre otros), no se acepta la oferta y se avisa con un mensaje claro.

**Estado de las ofertas que ve el comprador** (`/api/ofertas/estado`):
- Usa solo el token del comprador.
- Revisa únicamente sus propias ofertas.
- Comprueba en vivo el vínculo y el producto. El resultado se guarda 60 segundos por producto.
- Si no se puede confirmar, la oferta se muestra como no disponible, nunca como disponible.

**Lo que no se hace:**
- No se escribe nada en Gestión: no se descuenta stock, no se reserva mercadería ni se registran ventas.
- No se exponen costos, cantidades exactas ni datos internos.

## Identificadores

- **Producto de Gestión (identificador canónico):** el par `(sid, k)`.
  - `sid` es la tienda o sucursal; cada sucursal ya es su propia tienda en Gestión.
  - `k` es la clave del producto en el catálogo resumido. En los almacenes es `l:` + el id de la lista de precios.
- **Cambio en `/api/gestion`:** ahora agrega `sid` y `gk` a cada producto. El id público (`g-{slug}-…`) no cambia, así que los enlaces, favoritos y consultados siguen funcionando. Por el formato nuevo cambió la clave de caché a `gestion-v5`.
- **Oferta:**
  - `ofertas/{uid}` para el vendedor independiente (sin cambios);
  - `ofertas/g_{sid}` para la tienda de Gestión.
  - Son una por tienda o sucursal y por solicitud: dos tiendas de la misma cuenta no se pisan, y nunca chocan con las ofertas independientes. La regla de las independientes ahora rechaza los ids que empiezan con `g_`.
- No hace falta migrar nada.

## Pruebas

| Tipo | Resultado |
|---|---|
| Unitarias del marketplace (incluye 16 nuevas del servidor de ofertas) | 65/65 |
| Emulador oficial en GitHub Actions: reglas y servidor contra los dos proyectos, con las reglas reales de cada uno | 33/33 (15 nuevas) |
| Navegador, ofertas con Gestión, celular y escritorio | 58/58 |
| Navegador, regresión: vinculación 4.2, recorrido 3B, auditoría y campanita | 26/26 · 29/29 · 49/49 · OK |

**Casos cubiertos, según la lista que pediste:**
- Recorrido completo de comprador y vendedor.
- Intento del vendedor de escribir la oferta integrada directo en Firestore, incluso con vínculo válido.
- Precio inventado, producto de otra tienda o inexistente, y datos manipulados contra las reglas.
- Productos ocultos, de ejemplo, sin talle, eliminados, catálogo apagado o tienda suspendida.
- Vínculo vencido o revocado; Gestión que retira la autorización.
- Solicitud cerrada, vencida o con otra versión, también mientras se está enviando la oferta.
- Ofertar sobre la solicitud propia.
- Varias tiendas en la misma cuenta, reintentos y envíos simultáneos.
- Convivencia con los vendedores independientes.
- Notificaciones y ofertas recibidas.
- Celular y escritorio.
- Error de verificación con Gestión.
- Recargo nocturno y presupuesto.
- Límite de envíos.
- Productos de almacén.

Todo con proyectos `demo-*` del emulador y en modo prueba local, aislado del Firebase real.

## Limitaciones conocidas

- **Límite de envíos:** 20 cada 10 minutos por vendedor, contado en memoria de cada servidor de Cloudflare. Un límite global necesitaría escrituras extra.
- **Fotos en las ofertas:** salen del catálogo público mientras el producto sigue publicado. La oferta no guarda la foto, así que una oferta "ya no disponible" se muestra sin foto (sí conserva nombre, precio y comercio).
- **Talle:** si la solicitud pide un talle, un producto de Gestión sin talles cargados no se puede ofertar.
- **Precio en pantalla:** el vendedor ve el precio de lista. Si hay recargo nocturno, el precio final lo calcula el servidor al enviar, y el comprador ve la aclaración.
- **Almacenes:** para encontrar un producto de almacén se recorren los bloques de su lista de precios, guardados en caché por versión.
- **Modo prueba local:** simula el servidor con un catálogo de ejemplo (`feria.demoGestion = 1`). Los controles reales se prueban en el emulador.

## Pasos para producción (cuando lo autorices; nada de esto está hecho)

Hacen falta los de la 4.2 (verificador, reglas, `VERIF_*`) y además:
1. **En el Firebase del marketplace:** crear la cuenta de ofertas en Authentication (correo y contraseña largos, sin uso humano).
2. **En las reglas:** reemplazar `OFERTAS-PENDIENTE` por su uid y publicar.
3. **En Cloudflare Pages:** cargar los secretos `OFERTAS_EMAIL` y `OFERTAS_PASS`. Sin ellos, `/api/ofertas` responde "no habilitado" y la app sigue funcionando con las ofertas independientes.
4. **Gestión:** no requiere cambios para esta fase.

Todo funciona dentro del plan gratuito, sin Blaze. Una oferta integrada cuesta unas 4 lecturas en Gestión, 3 en el marketplace y 1 escritura.
