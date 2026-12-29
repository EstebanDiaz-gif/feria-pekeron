// Textos legales y de confianza (fase 4.5). BORRADORES: Esteban los tiene que revisar (idealmente con un abogado)
// antes del lanzamiento. Los datos entre corchetes [ ] se completan con los reales; no se inventan.
import { ico } from '../lib/iconos.js';
import { atras } from './componentes.js';

const BORRADOR = `<div class="nota nota-aviso">${ico('info')}<span><b>Borrador</b> pendiente de revisión antes del lanzamiento.</span></div>`;
const RESP = 'Pekeron ([nombre y apellido del titular], CUIT [a completar], Tucumán, Argentina)';
const CONTACTO = '[correo de contacto a definir]';

const PAGINAS = {
  seguro: ['Comprar y vender seguro', `
    <p>Pekeron conecta a compradores y vendedores de tu zona. <b>No cobra, no procesa pagos y no hace envíos</b>: el pago y la entrega se acuerdan directamente entre las partes.</p>
    <h2 class="sub-tit">Si comprás</h2>
    <ul class="lista-legal">
      <li>Mirá el producto antes de pagar. Si podés, encontrate en un lugar público y de día, o retirá en el local.</li>
      <li><b>No mandes señas ni adelantos</b> a personas que no conocés, aunque te apuren.</li>
      <li>Desconfiá de precios demasiado bajos, de quien no quiere mostrar el producto o de quien te pide salir de WhatsApp a links raros.</li>
      <li>Nunca compartas códigos que te lleguen por SMS o WhatsApp, ni tus claves bancarias.</li>
      <li>Revisá que el comercio tenga una tienda con datos y publicaciones reales.</li>
    </ul>
    <h2 class="sub-tit">Si vendés</h2>
    <ul class="lista-legal">
      <li>Verificá que el pago esté acreditado en tu cuenta antes de entregar. Los comprobantes se pueden falsificar.</li>
      <li>Publicá fotos reales y el precio final. Aclarás talles, estado y si hacés envíos.</li>
      <li>Si alguien te ofrece pagar de más o te pide datos de tu cuenta, cortá la conversación.</li>
    </ul>
    <h2 class="sub-tit">¿Algo te pareció sospechoso?</h2>
    <p>Usá <b>Denunciar esta publicación</b>, al final de cada producto. El equipo la revisa y puede ocultarla o suspender la cuenta.</p>`],

  normas: ['Normas de publicación', `
    <p>Para que Pekeron sea un lugar confiable, todas las publicaciones tienen que cumplir estas normas. Las que no las cumplan se ocultan y la cuenta puede ser suspendida.</p>
    <h2 class="sub-tit">Está prohibido publicar</h2>
    <ul class="lista-legal">
      <li>Armas, municiones, explosivos y sus partes.</li>
      <li>Drogas, medicamentos que requieren receta, tabaco y vapeadores, y alcohol para menores.</li>
      <li>Productos robados, falsificados o réplicas presentadas como originales.</li>
      <li>Animales vivos (salvo servicios de cuidado o adopción responsable sin venta), y especies protegidas.</li>
      <li>Documentos, cuentas, datos personales de terceros, servicios financieros no autorizados o "inversiones".</li>
      <li>Contenido sexual, violento, discriminatorio u ofensivo.</li>
      <li>Cualquier producto o servicio cuya venta sea ilegal en Argentina.</li>
    </ul>
    <h2 class="sub-tit">Cómo publicar bien</h2>
    <ul class="lista-legal">
      <li>Fotos reales del producto (no de internet si lo tenés en la mano) y un título claro.</li>
      <li>Precio real y final en pesos. No publiques precios simbólicos para atraer consultas.</li>
      <li>Una publicación por producto: no repitas la misma publicación muchas veces.</li>
      <li>Marcá como <b>vendido</b> o <b>pausá</b> lo que ya no tenés.</li>
    </ul>`],

  terminos: ['Términos y condiciones', `
    <p><b>Última actualización:</b> [fecha de publicación].</p>
    <h2 class="sub-tit">1. Qué es Pekeron</h2>
    <p>Pekeron es un servicio gratuito de ${RESP} que permite publicar productos, explorar comercios de la zona y publicar pedidos ("Lo que necesito") para recibir ofertas. Pekeron <b>facilita el contacto</b> entre compradores y vendedores: <b>no es parte de la compraventa, no procesa pagos, no cobra comisiones y no coordina ni garantiza la entrega</b>.</p>
    <h2 class="sub-tit">2. Cuentas</h2>
    <p>Para publicar, consultar, pedir u ofertar hace falta una cuenta. Sos responsable de la veracidad de tus datos y de lo que se haga con tu cuenta. Tenés que ser mayor de 18 años o contar con autorización de tus padres o tutores.</p>
    <h2 class="sub-tit">3. Publicaciones y ofertas</h2>
    <p>Cada vendedor es el único responsable de lo que publica u ofrece: existencia, estado, precio, garantía, facturación y cumplimiento de las leyes aplicables, incluida la Ley de Defensa del Consumidor (24.240) cuando corresponda. Las publicaciones deben cumplir las <a href="#legal-normas">Normas de publicación</a>.</p>
    <h2 class="sub-tit">4. Moderación</h2>
    <p>Pekeron puede ocultar publicaciones, rechazar ofertas o suspender cuentas que incumplan estos términos o las normas, o ante denuncias razonables, sin que eso genere derecho a indemnización.</p>
    <h2 class="sub-tit">5. Pekeron Gestión</h2>
    <p>Los comercios que usan Pekeron Gestión pueden mostrar su catálogo público en Pekeron. Solo se muestra información pública del catálogo (nunca costos, ventas ni datos de clientes).</p>
    <h2 class="sub-tit">6. Responsabilidad</h2>
    <p>Pekeron no garantiza la calidad, seguridad o legalidad de los productos, la veracidad de las publicaciones ni la capacidad de las partes para concretar la operación. El servicio se brinda "tal como está" y puede tener interrupciones.</p>
    <h2 class="sub-tit">7. Cambios</h2>
    <p>Podemos actualizar estos términos. Si el cambio es importante, lo avisamos en la app.</p>
    <h2 class="sub-tit">8. Contacto y ley aplicable</h2>
    <p>Consultas: ${CONTACTO}. Se aplican las leyes de la República Argentina; jurisdicción: tribunales ordinarios de San Miguel de Tucumán, salvo norma de orden público en contrario.</p>`],

  privacidad: ['Política de privacidad', `
    <p><b>Última actualización:</b> [fecha de publicación]. Responsable de los datos: ${RESP}.</p>
    <h2 class="sub-tit">Qué datos guardamos</h2>
    <ul class="lista-legal">
      <li><b>Cuenta:</b> nombre, correo (o cuenta de Google), tipo de cuenta (particular o comercio), WhatsApp y zona que cargues.</li>
      <li><b>Lo que publicás:</b> productos, fotos, precios, tienda y pedidos de "Lo que necesito".</li>
      <li><b>Actividad mínima:</b> que alguien tocó "Consultar" en una publicación (sin guardar el mensaje ni el número del comprador), favoritos y productos consultados, y denuncias.</li>
      <li><b>En tu dispositivo:</b> zona elegida y preferencias, guardadas en el navegador.</li>
    </ul>
    <h2 class="sub-tit">Para qué los usamos</h2>
    <p>Para que funcione el servicio: mostrar publicaciones, conectar compradores con vendedores, avisarte de ofertas y consultas, prevenir abusos y medir el uso de forma agregada. <b>No vendemos tus datos</b> ni los usamos para publicidad de terceros.</p>
    <h2 class="sub-tit">Qué ve cada uno</h2>
    <p>Tu WhatsApp y tu nombre se ven en tus publicaciones para que te contacten. Tus pedidos no muestran tu nombre, teléfono ni dirección: los vendedores te ofertan y vos decidís a quién escribir. Las denuncias son anónimas para el denunciado.</p>
    <h2 class="sub-tit">Dónde se guardan</h2>
    <p>En servicios de Google Firebase y Cloudflare, que pueden alojar datos fuera de Argentina con medidas de seguridad adecuadas.</p>
    <h2 class="sub-tit">Tus derechos</h2>
    <p>Podés pedir acceso, rectificación o eliminación de tus datos escribiendo a ${CONTACTO}. La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, atiende denuncias y reclamos sobre el incumplimiento de las normas de protección de datos personales.</p>`],
};

export async function vista(root, r, ctx) {
  const p = PAGINAS[r.param] || PAGINAS.seguro;
  root.innerHTML = `<div class="barra-vista"><button class="btn-ico" data-atras aria-label="Volver">${ico('atras')}</button><h1>${p[0]}</h1></div>
    <article class="pad legal">${r.param === 'seguro' ? '' : BORRADOR}${p[1]}
      <p class="txt-sec legal-otros"><a href="#legal-seguro">Comprar y vender seguro</a> · <a href="#legal-normas">Normas</a> · <a href="#legal-terminos">Términos</a> · <a href="#legal-privacidad">Privacidad</a></p></article>`;
  root.querySelector('[data-atras]').onclick = () => atras(ctx, 'cuenta');
}
