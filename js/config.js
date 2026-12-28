// Configuración de Feria Pekerón.
//
// BACKEND
//   En los dominios de `dominiosReales` la app usa Firebase (cuentas y publicaciones reales).
//   En cualquier otro lado funciona en MODO PRUEBA LOCAL: todo queda en el navegador (IndexedDB).
// Proyecto propio de la Feria (feria-pekeron). Estos datos son públicos por diseño de Firebase:
// la seguridad la dan las reglas de firestore.rules, no esconder esta configuración.
export const firebase = {
  apiKey: 'AIzaSyCGKIzhyfgvUBz5NIiHpoU2v5yngwjPI_U',
  authDomain: 'feria-pekeron.firebaseapp.com',
  projectId: 'feria-pekeron',
  storageBucket: 'feria-pekeron.firebasestorage.app',
  messagingSenderId: '207978315580',
  appId: '1:207978315580:web:6f6aa67fe119323a3d2839',
};

// Fase 4.4: proyecto de Firebase de PRUEBAS (gratis, aparte del real). Se usa solo en las vistas previas de ramas
// (https://<rama>.feria-pekeron.pages.dev) y en pekeron-mkt-pruebas.pages.dev. Mientras sea null, esos sitios
// funcionan en modo prueba local. Pegar acá la configuración web del proyecto de prueba (es pública por diseño).
// Se rechaza cualquier configuración que apunte al proyecto real.
export const firebasePruebas = null;

// Dominios donde se usan los datos reales (Firebase). En cualquier otro (localhost, vistas previas) la app
// funciona en modo prueba local. localStorage 'feria.modo' = 'local' desactiva Firebase;
// el valor 'firebase' nunca habilita Firebase en vistas previas.
export { dominiosReales } from './lib/entorno.js';

// Zona con la que arranca la Feria. La app ya acepta cualquier provincia y localidad.
export const zonaInicial = { provincia: 'Tucumán', localidad: 'San Miguel de Tucumán' };

// Link a Pekerón Gestión (el software para negocios). Solo un enlace: no se comparte código ni datos.
export const linkGestion = 'https://pekeronapp.com';

// Límites de las fotos (se comprimen en el celular antes de guardarse).
export const fotos = { max: 6, lado: 1100, calidad: 0.72 };

// Banners del carrusel del inicio (pasan solos). Editables: título, texto, botón, link y color.
// `link` puede ser una pantalla de la app (#publicar) o una dirección https.
export const banners = [
  { id: 'vende', titulo: 'Vendé sin comisiones', texto: 'Publicar es gratis. Los clientes te escriben directo por WhatsApp.', boton: 'Publicar gratis', link: '#publicar', tema: 'amarillo', icono: 'tienda' },
  { id: 'tiendas', titulo: 'Comercios de tu zona', texto: 'Mirá los catálogos de los negocios cerca tuyo y escribiles directo.', boton: 'Ver tiendas', link: '#tiendas', tema: 'azul', icono: 'tienda' },
  { id: 'gestion', titulo: 'Controlá tu negocio desde el celular', texto: 'Con Pekeron Gestión tenés caja, stock y fiado en un solo lugar. Y tus productos aparecen acá.', boton: 'Conocer Pekeron Gestión', link: 'https://pekeronapp.com', tema: 'tinta', icono: 'panel' },
];

// Anuncio que aparece al abrir la app: como mucho UNA vez por día, rotando entre estos.
// También aparecen en la campanita (pestaña Destacadas) con su `fecha`.
// Para apagarlo, dejar la lista vacía: anuncios = [].
export const anuncios = [
  { id: 'pekeron-2026', fecha: '2026-12-22', etiqueta: 'Nuevo', titulo: 'Lo que buscás, más cerca', texto: 'Buscá en los comercios de tu zona o publicá lo que necesitás y recibí ofertas. Vender es gratis y sin comisiones.', boton: 'Publicá lo que necesitás', link: '#solicitar', secundario: 'Explorar', tema: 'azul', icono: 'chat' },
  { id: 'gestion-2026b', fecha: '2026-12-22', etiqueta: 'Pekeron Gestión', titulo: 'Controlá tu negocio desde el celular', texto: 'Caja, stock, fiado y ganancia del mes en una sola app. Y tus productos aparecen solos en Pekeron.', boton: 'Conocer Pekeron Gestión', link: 'https://pekeronapp.com', secundario: 'Ahora no', tema: 'tinta', icono: 'panel' },
];

// Vendedores Fundadores: los primeros `cupo` que se registran tienen insignia y una sección destacada en el inicio.
export const fundadores = { cupo: 100 };
