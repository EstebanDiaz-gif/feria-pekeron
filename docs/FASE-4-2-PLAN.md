# Fase 4.2 · Vinculación segura entre el marketplace y Pekeron Gestión (plan para aprobar)

Objetivo: que una cuenta del marketplace quede vinculada a un comercio de Pekeron Gestión solo si un **administrador vigente** de ese comercio lo autoriza. El vínculo tiene que vencer solo, poder revocarse desde los dos lados e impedir suplantaciones. Las ofertas con productos de Gestión quedan para la fase 4.3. No se implementa nada hasta tu aprobación.

Costo: $0. Sin Blaze, sin cuentas de servicio con permisos de administrador, sin servicios pagos.

## Por qué hace falta un servidor

El marketplace (`feria-pekeron`) y Gestión (`controlcompraventa`) son dos proyectos de Firebase distintos: una regla de uno no puede leer el otro. La comprobación la hace la función de Cloudflare del marketplace, que ya existe (`/api/gestion`).

- **En Gestión no usa credenciales propias:** usa el token del administrador que confirma, y Firestore aplica las reglas de Gestión.
- **En el marketplace escribe el resultado con un "usuario verificador"**, que es lo único que puede marcar un vínculo como verificado.

## Flujo

1. **El vendedor pide el vínculo (marketplace).**
   - En Mi negocio → "Conectar con Pekeron Gestión" escribe la dirección de su tienda (slug).
   - La función:
     - verifica su token del marketplace (firma de Google, `aud = feria-pekeron`, vencimiento);
     - comprueba que la tienda esté inscripta (`feria/{sid}` público en Gestión);
     - genera un código de 8 caracteres (sin letras confundibles, unas 850.000 millones de combinaciones);
     - guarda solo su hash: `vinculoPedidos/{hash}` = uid, sid, slug, nombre visible, vence a los 10 minutos.
   - El vendedor ve el código.
2. **El administrador revisa el pedido (Gestión).**
   - En la tarjeta del marketplace escribe el código.
   - La app llama a la función con el **token de Gestión del administrador**.
   - La función verifica el token (`aud = controlcompraventa`) y lee `stores/{sid}/members/{uid}` en Gestión **con ese mismo token**: solo sigue si el rol es `admin`.
   - Muestra a quién se va a vincular: nombre de la cuenta del marketplace y su correo enmascarado.
3. **El administrador confirma.**
   - La app de Gestión guarda `feria/{sid}.fu = uid del vendedor` (la regla ya exige ser administrador) y vuelve a llamar a la función.
   - La función repite todos los controles y además exige que `feria/{sid}.fu` sea ese uid.
   - Recién entonces el verificador escribe `vinculos/{uid}` = sid, slug, `estado: verificado`, fecha y `vence` a los 7 días, y borra el pedido.
4. **Uso.** Mi negocio muestra "Conectado con Pekeron Gestión". En la fase 4.3, las reglas de ofertas exigirán ese vínculo verificado y vigente.

## Vencimiento, renovación y revocación

| Situación | Qué pasa | Cuánto tarda |
| --- | --- | --- |
| Pasan 7 días sin renovar | El vínculo vence. Las reglas (fase 4.3) lo rechazan por fecha, aunque nadie lo revise | Inmediato al vencer |
| Renovación | La función renueva por 7 días más si `feria/{sid}.fu` sigue siendo el vendedor, la tienda sigue inscripta y su catálogo encendido. Lo hace cuando el vendedor abre Mi negocio y en el refresco del catálogo (que ya lee `feria/`) | Cuando faltan menos de 3 días |
| Un administrador desvincula en Gestión | Borra `feria/{sid}.fu`; el siguiente refresco del marketplace borra el vínculo | ≤ 15 minutos |
| La tienda sale del marketplace o apaga el catálogo | Desaparece `feria/{sid}` o la cabecera dice `on: false`: se revoca | ≤ 15 minutos |
| El vendedor desvincula desde el marketplace | Borra su `vinculos/{uid}` (la regla se lo permite) | Inmediato |
| Se sospecha del verificador | Se cambia su contraseña (secreto de Cloudflare) y se revocan todos los vínculos con un clic | Inmediato |

Pages Functions no tiene tareas programadas: si el marketplace no tiene tráfico, nada se renueva y los vínculos vencen solos. Es la opción segura por defecto.

## Controles contra suplantación

| Intento | Por qué falla |
| --- | --- |
| Un vendedor dice ser dueño de una tienda ajena | Hace falta que un administrador de esa tienda escriba el código y confirme. Un empleado no puede (rol ≠ `admin`) |
| Alguien llama a la función sin tokens válidos o con tokens falsificados | Se verifican firma RS256, emisor, audiencia y vencimiento con las claves públicas de Google |
| Se adivina un código | 8 caracteres, 10 minutos de vida, un solo uso, máximo 10 intentos por hora por administrador |
| Se reutiliza un código | Se borra al confirmar |
| Phishing: alguien le pasa su código al comerciante | Antes de confirmar, Gestión muestra a qué cuenta se vincula. El código solo sirve para el slug pedido |
| El administrador deja de serlo | El vínculo es de la tienda. Cualquier administrador vigente lo corta desde Gestión y, sin renovación, vence a los 7 días |
| Se modifica el vínculo desde el navegador | Las reglas solo dejan escribir `vinculos/*` al verificador (uid fijo). El vendedor solo puede leerlo y borrarlo |
| Se filtra el secreto del verificador | No tiene más permiso que escribir vínculos: no lee ni escribe nada más en ningún proyecto. Se rota |

## Permisos mínimos

- **Verificador:**
  - usuario de Firebase Auth del proyecto del marketplace, creado a mano en la consola;
  - su uid queda fijo en las reglas (`esVerificador()`), como ya se hace con los propietarios en Gestión;
  - sin claims especiales ni Admin SDK;
  - solo puede escribir `vinculos/{uid}` (campos fijos) y `vinculoPedidos/{hash}`;
  - su contraseña vive solo como secreto de Cloudflare (`VERIF_PASS`).
- **En Gestión no se crea ninguna cuenta:** la función lee con el token del administrador y no guarda credenciales.
- **Datos públicos nuevos:** solo `feria/{sid}.fu` (un uid del marketplace, sin correo). El vínculo (`vinculos/{uid}`) solo lo leen su dueño y el verificador.

## Cambios por repo

| Repo | Archivo | Cambio |
| --- | --- | --- |
| Marketplace | `functions/api/vinculo.js` (nuevo) | `pedir`, `ver`, `confirmar`, `estado`, `desvincular`; verificación de tokens de los dos proyectos (misma técnica que `worker/src/auth.js` de Gestión) |
| Marketplace | `functions/api/gestion.js` | En el refresco, renovar o revocar vínculos de las tiendas inscriptas |
| Marketplace | `firestore.rules` | `esVerificador()`, `vinculos/{uid}`, `vinculoPedidos/{hash}` |
| Marketplace | `js/vistas/panel.js` | Tarjeta "Conectar con Pekeron Gestión": pedir código, estado, desvincular |
| Gestión | `feria.js` | Escribir el código, ver a quién se vincula, confirmar, desvincular |
| Gestión | `firestore.rules` | `feria/{sid}`: permitir `fu` (string ≤ 128) y `fa` (fecha) además de los campos actuales |
| Ambos | `pruebas-reglas/`, workflow | Pruebas en el emulador de los dos proyectos |

## Pruebas que se van a exigir

- **Emulador, marketplace:**
  - solo el verificador escribe vínculos y pedidos;
  - el vendedor lee y borra el suyo, no el de otro;
  - campos fijos.
- **Emulador, Gestión:**
  - solo un administrador escribe `feria/{sid}.fu`;
  - un empleado o un ajeno no.
- **Función (con `fetch` simulado):**
  - token vencido, firma inválida, audiencia equivocada;
  - empleado en vez de administrador;
  - código vencido, reutilizado o de otro slug;
  - `fu` que no coincide;
  - más de 10 intentos;
  - renovación y revocación en el refresco.
- **Recorrido en modo prueba local** de los dos lados.

## Configuración manual (cuando apruebes la implementación y después la publicación)

1. Crear el usuario verificador en Firebase Authentication del proyecto `feria-pekeron` y anotar su uid.
2. Cargar `VERIF_EMAIL` y `VERIF_PASS` como secretos del proyecto de Pages del marketplace.
3. Publicar las reglas del marketplace (con el uid del verificador) y el cambio de `feria/{sid}` en las reglas de Gestión.

## Consumo

| Proyecto | Lecturas extra | Escrituras extra |
| --- | --- | --- |
| Gestión | 1-2 por confirmación (miembro del administrador y `feria/{sid}`) | 1 por vínculo (`fu`) |
| Marketplace | En el refresco, 1 por tienda vinculada | Renovación cada ~4 días por tienda; revocaciones |

## Riesgos y límites

- Un comercio queda vinculado a una sola cuenta del marketplace (un `fu`). Si hace falta más de una, se pasa a una lista en una fase posterior.
- Si el marketplace no tiene tráfico, la revocación desde Gestión espera a la siguiente visita. Igual vence a los 7 días como máximo.
- Requiere actualizar Gestión (tarjeta del marketplace) y publicar reglas en los dos proyectos.
