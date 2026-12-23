/**
 * Nombre del plan que muestra el menú, guardado en el navegador por empresa.
 *
 * `/v1/billing/info` suma las ventas leyendo todos los pedidos del comercio: en uno grande ocupa el servidor
 * cerca de medio minuto. Pedirlo en cada carga del menú congeló el backend (23-dic-2026). El nombre casi no
 * cambia, así que se pide una vez por semana y en momentos repartidos entre navegadores.
 */
const DIA = 24 * 60 * 60 * 1000;

export interface NombrePlanGuardado {
  nombre: string | null;
  /** Desde cuándo se puede volver a pedir (ms). */
  proximo: number;
}

const clave = (empresa: string): string => `katuq_nombre_plan:${empresa}`;

function guardar(empresa: string, dato: NombrePlanGuardado): void {
  try { localStorage.setItem(clave(empresa), JSON.stringify(dato)); } catch { /* sin espacio: se verá «Premium» */ }
}

/** Lo guardado. La primera vez reparte la consulta en los tres días siguientes para que no salgan todas juntas. */
export function leerNombrePlan(empresa: string, ahora = Date.now(), azar = Math.random()): NombrePlanGuardado {
  try {
    const dato = JSON.parse(localStorage.getItem(clave(empresa)) || 'null');
    if (dato && Number.isFinite(dato.proximo)) return { nombre: dato.nombre || null, proximo: dato.proximo };
  } catch { /* dato dañado: se empieza de nuevo */ }
  const nuevo = { nombre: null, proximo: ahora + azar * 3 * DIA };
  guardar(empresa, nuevo);
  return nuevo;
}

/** Antes de pedir: si falla o se demora, no se reintenta hasta el día siguiente. */
export function apartarConsulta(empresa: string, nombre: string | null, ahora = Date.now()): void {
  guardar(empresa, { nombre, proximo: ahora + DIA });
}

/** Con la respuesta: la próxima es entre 6 y 8 días después. */
export function guardarNombrePlan(empresa: string, nombre: string | null, ahora = Date.now(), azar = Math.random()): void {
  guardar(empresa, { nombre, proximo: ahora + (6 + azar * 2) * DIA });
}
