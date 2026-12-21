import { CatalogoLink, DatosCatalogo, EstadoCatalogo } from "./catalogo-link.modelos";

/** Misma regla que `catalogoVencido` del backend: con la fecha pasada, el link responde 404. */
export function catalogoVencido(cat: Pick<CatalogoLink, "fechaVencimiento">, ahora = new Date()): boolean {
  if (!cat.fechaVencimiento) return false;
  const fecha = new Date(cat.fechaVencimiento);
  return !isNaN(fecha.getTime()) && fecha < ahora;
}

export function estadoCatalogo(cat: Pick<CatalogoLink, "activo" | "fechaVencimiento">, ahora = new Date()): EstadoCatalogo {
  if (!cat.activo) return "apagado";
  return catalogoVencido(cat, ahora) ? "vencido" : "activo";
}

export const ETIQUETA_ESTADO: Record<EstadoCatalogo, string> = {
  activo: "Activo",
  apagado: "Apagado",
  vencido: "Vencido",
};

/** Link público del catálogo, en el mismo dominio desde el que se abrió la web (igual que `/c/<token>` de cotizaciones). */
export function armarLink(token: string | null | undefined, origen: string): string {
  if (!token) return "";
  return `${origen.replace(/\/+$/, "")}/cat/${token}`;
}

/** Nombre del PNG del QR (ticket 1390): el del catálogo sin tildes ni símbolos, o el token si no tiene nombre. */
export function nombreArchivoQr(nombre: string | null | undefined, token?: string | null): string {
  const base = (nombre || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return `qr-catalogo-${base || token || "link"}.png`;
}

/**
 * El vencimiento se elige como día (`yyyy-mm-dd`) y vence al terminar ese día en la hora
 * local: si se guardara la medianoche, el catálogo se apagaría justo al empezar el día elegido.
 */
export function finDelDia(dia: string): string | null {
  if (!dia) return null;
  const [a, m, d] = dia.split("-").map(Number);
  if (!a || !m || !d) return null;
  return new Date(a, m - 1, d, 23, 59, 59).toISOString();
}

/** Inverso de `finDelDia`, para mostrar en el campo de fecha. */
export function diaLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const f = new Date(iso);
  if (isNaN(f.getTime())) return "";
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${f.getFullYear()}-${dd(f.getMonth() + 1)}-${dd(f.getDate())}`;
}

/** Mismo tope del campo «Nombre» del formulario. */
const LARGO_NOMBRE = 120;
const SUFIJO_COPIA = " (copia)";

/**
 * Datos para duplicar un catálogo guardado por el mismo `POST /v1/catalogos/create` de siempre
 * (ticket 1395, E7.5): nombre con «(copia)», descripción, productos y vencimiento solo si sigue
 * vigente. No se copian el link, las vistas ni los pedidos recibidos: la copia nace sin link.
 */
export function datosParaDuplicar(cat: CatalogoLink, ahora = new Date()): DatosCatalogo {
  const base = (cat.nombre || "").trim().slice(0, LARGO_NOMBRE - SUFIJO_COPIA.length).trim();
  return {
    nombre: `${base}${SUFIJO_COPIA}`,
    descripcion: (cat.descripcion || "").trim(),
    fechaVencimiento: cat.fechaVencimiento && !catalogoVencido(cat, ahora) ? cat.fechaVencimiento : null,
    productoIds: [...(cat.productoIds || [])],
  };
}

/**
 * Solo lo que cambió: el backend actualiza lo que llega, así que mandar el formulario entero
 * podría pisar una edición hecha desde la app mientras esta pantalla estaba abierta.
 */
export function cambiosCatalogo(original: CatalogoLink, nuevo: Required<Omit<DatosCatalogo, "activo" | "tema" | "modoPresentacion" | "kaiPedidos">>): DatosCatalogo {
  const cambios: DatosCatalogo = {};
  const nombre = nuevo.nombre.trim();
  if (nombre && nombre !== original.nombre) cambios.nombre = nombre;
  const descripcion = nuevo.descripcion.trim();
  if (descripcion !== (original.descripcion || "")) cambios.descripcion = descripcion;
  if ((nuevo.fechaVencimiento || null) !== (original.fechaVencimiento || null)) {
    // Comparar por día: un mismo día puede venir con otra hora desde la app iOS.
    if (diaLocal(nuevo.fechaVencimiento) !== diaLocal(original.fechaVencimiento)) {
      cambios.fechaVencimiento = nuevo.fechaVencimiento || null;
    }
  }
  const antes = original.productoIds || [];
  const ahora = nuevo.productoIds;
  if (antes.length !== ahora.length || antes.some((id, i) => id !== ahora[i])) {
    cambios.productoIds = [...ahora];
  }
  return cambios;
}

/** KCAT-E5: los cambios de tema y modo (`""` = quitar lo elegido). Vacío si no cambió nada. */
export function cambiosPresentacion(
  original: Pick<CatalogoLink, "tema" | "modoPresentacion">,
  tema: string,
  modo: string
): Pick<DatosCatalogo, "tema" | "modoPresentacion"> {
  const cambios: Pick<DatosCatalogo, "tema" | "modoPresentacion"> = {};
  if (tema !== (original.tema || "")) cambios.tema = tema as DatosCatalogo["tema"];
  if (modo !== (original.modoPresentacion || "")) cambios.modoPresentacion = modo;
  return cambios;
}
