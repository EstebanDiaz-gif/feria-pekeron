import test from 'node:test';
import assert from 'node:assert/strict';
import { validarSolicitud, validarOferta, compatible, canal, vigente, canalesDeProductos, DIA } from '../js/datos/solicitudes.js';
import { limiteCatalogo } from '../js/datos/limites.js';
import { pesoGuardadoKB } from '../js/lib/fotos.js';

const base={ titulo:'zapatillas blancas', detalle:'', provincia:'Tucumán', localidad:'San Miguel de Tucumán', categoria:'ropa', talle:'39', presupuesto:50000, paraHoy:true };
const solicitud={...validarSolicitud(base), version:'abcde1234567', estado:'abierta', creado:Date.now()};
const producto={ id:'abc', titulo:'Zapatilla blanca', categoria:'ropa', provincia:'Tucumán', localidad:'San Miguel de Tucumán', variantes:{talles:['39'], colores:['Blanco']}, precio:40000, stock:2, disponibilidad:'disponible' };
test('solicitud valida datos y no almacena campos personales adicionales',()=>{
 const s=validarSolicitud({...base,telefono:'no guardar',uid:'no guardar'});
 assert.equal(s.canal,canal(producto));
 assert.equal('telefono' in s,false); assert.equal('uid' in s,false);
 assert.throws(()=>validarSolicitud({...base,titulo:'x'}));
 assert.throws(()=>validarSolicitud({...base,presupuesto:-1}));
 assert.throws(()=>validarSolicitud({...base,categoria:'inventada'}));
});
test('coincidencias por palabras, talla, stock, precio y zona',()=>{
 assert.equal(compatible(producto,solicitud),true);
 for(const p of [{stock:0},{disponibilidad:'vendida'},{localidad:'Yerba Buena'},{precio:90000},{variantes:{talles:['40']}}])
   assert.equal(compatible({...producto,...p},solicitud),false);
 assert.equal(compatible({...producto,precio:90000},solicitud,{precio:false}),true);
 assert.equal(compatible({...producto,localidad:'san miguel de tucuman'},solicitud),true);
});
test('solicitudes vencidas o cerradas no aceptan ofertas; controla presupuesto',()=>{
 assert.equal(vigente({...solicitud,creado:Date.now()-DIA}),false);
 assert.equal(vigente({...solicitud,estado:'cerrada'}),false);
 assert.equal(vigente({...solicitud,paraHoy:false,creado:Date.now()-2*DIA}),true);
 assert.equal(validarOferta({precio:45000,mensaje:'Retiro hoy'},solicitud,producto).precio,45000);
 assert.throws(()=>validarOferta({precio:51000},solicitud,producto));
 assert.throws(()=>validarOferta({precio:100}, {...solicitud,estado:'cerrada'},producto));
});
test('limitar consultas no altera filtros locales ni orden de precio',()=>{
 assert.equal(limiteCatalogo({limite:8,localidad:'Tucumán'},'localidad'),8);
 assert.equal(limiteCatalogo({limite:12}),12);
 assert.equal(limiteCatalogo({limite:10,q:'zapatillas'}),300);
 assert.equal(limiteCatalogo({limite:3,orden:'precio-asc'}),300);
 assert.equal(limiteCatalogo({limite:8,localidad:'x',categoria:'ropa'},'localidad'),300);
 assert.equal(limiteCatalogo({limite:500}),300);
});
test('canales de vendedor ignoran catálogos externos y productos ocultos',()=>{
 assert.equal(canalesDeProductos([producto,{...producto,origen:'gestion'},{...producto,disponibilidad:'pausada'},{...producto,id:'otro'}])[0].productos.length,2);
});
test('tamaño de foto se mide en bytes guardados, no decodificados',()=>{
 assert.equal(pesoGuardadoKB('a'.repeat(1025)),2);
});
