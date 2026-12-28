// Limitar en servidor únicamente cuando el límite no cambia el conjunto/orden esperado por el cliente.
export function limiteCatalogo(f = {}, filtroServidor = '') {
  if (!Number.isInteger(f.limite) || f.limite <= 0) return 300;
  const filtrosCliente = ['tienda', 'localidad', 'categoria', 'provincia'].some(k => f[k] && k !== filtroServidor);
  if (filtrosCliente || f.sub || f.estado || f.q || f.soloDestacadas || (f.orden && f.orden !== 'recientes')) return 300;
  return Math.min(f.limite, 300);
}

// Fase 4.4: tamaño de página de los listados con "Ver más" (buscar, tienda).
export const PAGINA = 48;
