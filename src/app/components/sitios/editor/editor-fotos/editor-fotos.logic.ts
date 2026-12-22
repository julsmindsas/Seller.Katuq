/** Cuentas del editor de fotos (D-878), sin Angular ni lienzo para poder probarlas. */

export interface Ajustes { brillo: number; contraste: number; color: number; calidez: number; }
export interface Caja { x: number; y: number; w: number; h: number; }

export const SIN_AJUSTES: Readonly<Ajustes> = Object.freeze({ brillo: 0, contraste: 0, color: 0, calidez: 0 });
export const CAJA_ENTERA: Readonly<Caja> = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });
/** Lo más pequeño que puede quedar un recorte, como parte de la foto. */
export const LADO_MINIMO = 0.08;

export const PROPORCIONES: ReadonlyArray<{ texto: string; valor: number }> = [
  { texto: "Libre", valor: 0 },
  { texto: "Cuadrada", valor: 1 },
  { texto: "Vertical", valor: 4 / 5 },
  { texto: "Horizontal", valor: 16 / 9 },
  { texto: "Banner", valor: 3 },
];

export function hayAjustes(a: Ajustes): boolean {
  return !!(a.brillo || a.contraste || a.color || a.calidez);
}

/** Aplica los ajustes (-100 a 100) sobre los píxeles RGBA, en el mismo arreglo. La transparencia no cambia. */
export function aplicarAjustes(px: Uint8ClampedArray, a: Ajustes): void {
  if (!hayAjustes(a)) return;
  const brillo = a.brillo * 0.9;
  const contraste = a.contraste >= 0 ? 1 + a.contraste / 100 : 1 + a.contraste / 160;
  const color = 1 + a.color / 100;
  const calidez = a.calidez * 0.35;
  for (let i = 0; i < px.length; i += 4) {
    let r = (px[i] - 128) * contraste + 128 + brillo + calidez;
    let g = (px[i + 1] - 128) * contraste + 128 + brillo;
    let b = (px[i + 2] - 128) * contraste + 128 + brillo - calidez;
    const gris = 0.299 * r + 0.587 * g + 0.114 * b;
    px[i] = gris + (r - gris) * color;
    px[i + 1] = gris + (g - gris) * color;
    px[i + 2] = gris + (b - gris) * color;
  }
}

/** La caja más grande con esa proporción, centrada. `proporcion` 0 = la foto entera. */
export function cajaCentrada(ancho: number, alto: number, proporcion: number): Caja {
  if (!proporcion) return { ...CAJA_ENTERA };
  const actual = ancho / alto;
  const w = proporcion >= actual ? 1 : proporcion / actual;
  const h = proporcion >= actual ? actual / proporcion : 1;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

const entre = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function moverCaja(c: Caja, dx: number, dy: number): Caja {
  return { ...c, x: entre(c.x + dx, 0, 1 - c.w), y: entre(c.y + dy, 0, 1 - c.h) };
}

/**
 * Arrastra una esquina (`e`: "ai", "ad", "bi", "bd": arriba/abajo, izquierda/derecha) hasta (px, py). La esquina
 * contraria se queda quieta. `razon` es la proporción ancho/alto de la caja en unidades de la foto (0 = libre).
 */
export function moverEsquina(c: Caja, e: string, px: number, py: number, razon: number): Caja {
  const izq = e[1] === "i";
  const arr = e[0] === "a";
  const fx = izq ? c.x + c.w : c.x;
  const fy = arr ? c.y + c.h : c.y;
  const maxW = izq ? fx : 1 - fx;
  const maxH = arr ? fy : 1 - fy;
  let w = entre(izq ? fx - px : px - fx, Math.min(LADO_MINIMO, maxW), maxW);
  let h = entre(arr ? fy - py : py - fy, Math.min(LADO_MINIMO, maxH), maxH);
  if (razon > 0) {
    h = w / razon;
    if (h > maxH) { h = maxH; w = h * razon; }
  }
  return { x: izq ? fx - w : fx, y: arr ? fy - h : fy, w, h };
}

/** ¿Se puede editar? Un SVG o un enlace que no es web no se abren en el lienzo. */
export function esEditable(url: string | null | undefined): boolean {
  return !!url && /^(https:|http:\/\/localhost)/i.test(url) && !/\.svg(\?|$)/i.test(url);
}
