import { META_CANAL_LABEL } from "../meta-inbox/models/meta-thread.model";
import { CanalBandeja } from "./bandeja.models";

/** Nombre de cada canal para pintarlo. Son nombres de marca: no se traducen. */
export const CANAL_BANDEJA_LABEL: Record<CanalBandeja, string> = {
  whatsapp: "WhatsApp",
  ...META_CANAL_LABEL,
};

/** Orden en que se ofrecen los canales en los filtros. */
export const CANALES_BANDEJA: readonly CanalBandeja[] = ["whatsapp", "instagram", "facebook", "tiktok", "telegram", "web"];

/** Ícono de Font Awesome 4 de cada canal (TikTok no tiene: usa la nota musical). */
export const CANAL_BANDEJA_ICONO: Record<CanalBandeja, string> = {
  whatsapp: "fa fa-whatsapp",
  instagram: "fa fa-instagram",
  facebook: "fa fa-facebook",
  tiktok: "fa fa-music",
  telegram: "fa fa-paper-plane",
  web: "fa fa-comments",
};

// Ticket 1660: los canales que ve cada rol los decide `NavService.canalesAutorizados` (permisos de los buzones).
