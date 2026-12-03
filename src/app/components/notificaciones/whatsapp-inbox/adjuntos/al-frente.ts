/**
 * Las ventanas del chat (cámara, ubicación o contacto, galería) se pasan al final de <body> mientras están
 * abiertas. Dentro de la página quedan atrapadas en su capa (`.page-body` tiene z-index 1) y en el celular la
 * barra de abajo del Seller les tapa los botones. Angular las sigue manejando igual; al cerrarse se quitan.
 */
export function llevarAlFrente(host: HTMLElement | null | undefined): void {
  if (!host || typeof document === "undefined" || host.parentElement === document.body) return;
  document.body.appendChild(host);
}

export function quitarDelFrente(host: HTMLElement | null | undefined): void {
  if (host && host.parentElement === document.body) host.remove();
}
