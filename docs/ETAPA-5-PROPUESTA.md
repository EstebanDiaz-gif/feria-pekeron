# Etapa 5: del desarrollo al lanzamiento piloto en Tucumán. Propuesta

**Objetivo:** que Pekeron tenga usuarios reales, funcione bien y no cueste plata, sin sumar funcionalidades nuevas: ni videos, ni repartidores, ni pagos integrados, ni funciones premium.

## 5.0 Hecho en la fase 4.4 (28/12)

- Consumo medido antes y después, con optimización del servidor y del navegador (ver `docs/FASE-4-4-INFORME.md`).
- Entorno de pruebas aislado ya programado en las dos apps. Falta la configuración manual gratis de la sección 9 del informe (dos proyectos Firebase Spark de prueba y dos proyectos de Cloudflare Pages).
- Capacidad estimada en planes gratis: hasta ~30 comercios / 100 compradores activos por día (la meta del piloto). Para más hace falta la copia compartida del catálogo (informe, 7.1), que requiere tu aprobación.

## 5.1 Pruebas integrales (1 semana)

- Un entorno de prueba propio, `pekeron-mkt-pruebas.pages.dev` (y `pekeron-gestion-pruebas.pages.dev` para Gestión), conectado a **proyectos Firebase de prueba** gratuitos (uno por app), y separado del real. Ahí se prueba todo de punta a punta con cuentas de prueba, Gestión de prueba y Cloudflare de verdad, que es lo único que el emulador no cubre.
- Recorridos guiados en tres celulares Android de gama baja, un iPhone y una PC:
  - registrarse, publicar, buscar, consultar;
  - pedir algo y recibir ofertas;
  - conectar la tienda de Gestión y ofertar desde ella.
- Medir tiempo de carga y lecturas de Firebase por visita con los bancos de `herramientas/consumo/` y con el panel de Uso de los proyectos de prueba; comparar con la tabla de la sección 6 del informe de la 4.4.
- Confirmar en Cloudflare que `/api/gestion` no pasa el límite de CPU con datos reales.

## 5.2 Seguridad (en paralelo, 3 a 4 días)

- Repasar las reglas de los dos proyectos con una lista de verificación escrita, y probar las llamadas al servidor con tokens vencidos, de otro proyecto o manipulados.
- Alertas gratis:
  - presupuesto de Firebase en $0 con aviso por correo;
  - aviso de Cloudflare si sube la cantidad de errores.
- Política de privacidad y términos simples (sin comisiones, Pekeron no interviene en el pago) y un botón de "Denunciar publicación".
- Contraseñas y secretos:
  - cuentas técnicas con contraseña larga y anotada en un solo lugar seguro;
  - plan para cambiarlas si se filtran.

## 5.3 Migración controlada (1 semana)

Paso a paso, y cada paso con vuelta atrás:
1. Reglas de Gestión, paso A de la 4.1 (el catálogo resumido convive con el stock).
2. Publicar Gestión con el resumen. Verificar que los catálogos existentes sigan iguales.
3. Paso B (el stock deja de ser público), después de confirmar que todas las tiendas publicaron su resumen.
4. Reglas del marketplace, verificador y cuenta de ofertas (4.2 y 4.3), con los secretos en Cloudflare.
5. Primero con 1 o 2 tiendas propias o de confianza (por ejemplo, la tienda Pekeron); después, el resto.
6. Publicar el recargo nocturno corregido (rama aparte) cuando lo apruebes.

## 5.4 Lanzamiento piloto en Tucumán (4 semanas)

- **Alcance:** San Miguel de Tucumán y Yerba Buena, en rubros donde ya hay tracción (ropa y calzado, almacén y drugstore).
- **Oferta:** gratis, sin comisión, contacto por WhatsApp. Insignia de Vendedores Fundadores para los primeros 100.
- **Meta del piloto:**
  - 30 comercios activos (al menos 10 con Gestión conectada);
  - 300 compradores registrados;
  - 50 solicitudes con al menos una oferta.
- **Seguimiento semanal** con 5 números: comercios activos, publicaciones nuevas, consultas por WhatsApp, solicitudes con oferta y lecturas de Firebase.

## 5.5 Captación de los primeros comercios

- **Clientes actuales de Pekeron Gestión primero:** conectarlos lleva 2 minutos y suma catálogo real sin cargar nada.
- **Grupos de WhatsApp de ventas de Tucumán**, con el pre-registro y el link de descarga directa.
- **Visitas presenciales cortas** con un guion de 3 pasos: abrir Pekeron, publicar un producto y mostrar una solicitud real.
- **Contenido de valor en TikTok:** cómo vender en el barrio sin pagar comisiones. Teaser con QR "en tu barrio".
- **Un referido por comercio:** cada comercio invita a otro y los dos suben en "destacados" una semana. No tiene costo.

## Lo que queda fuera de la etapa 5

Videos, repartidores, pagos integrados, planes pagos o premium, app nativa del marketplace y otras provincias. Se retoman con los datos del piloto.
