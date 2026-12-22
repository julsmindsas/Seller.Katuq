import { Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, Output, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { Subscription } from "rxjs";
import { AlBodyModule } from "../../../../shared/directives/al-body.module";
import { ImagenProxyService } from "../../../../shared/services/imagen-proxy.service";
import { SitiosService } from "../../sitios.service";
import {
  Ajustes, Caja, CAJA_ENTERA, PROPORCIONES, SIN_AJUSTES, aplicarAjustes, cajaCentrada, esEditable, hayAjustes, moverCaja, moverEsquina,
} from "./editor-fotos.logic";

type Pestana = "recortar" | "ajustar" | "ia";
/** Lado mayor con que se trabaja y se guarda: la página nunca pide más de 1920 px. */
const LADO_MAXIMO = 2560;
const LADO_VISTA = 1100;
const MAX_PASOS = 8;

/**
 * Botón «Editar» de una foto del editor de sitios, con su ventana (D-878). Recorta, gira, ajusta el color y, con IA,
 * quita el fondo, borra lo que se pinte o amplía. La foto original nunca se toca: al guardar se sube una nueva.
 *
 *   <app-editar-foto [url]="b.datos.imagen" (lista)="b.datos.imagen = $event; marcarSucio()"></app-editar-foto>
 */
@Component({
  selector: "app-editar-foto",
  standalone: true,
  imports: [CommonModule, FormsModule, AlBodyModule],
  templateUrl: "./editor-fotos.component.html",
  styleUrls: ["./editor-fotos.component.scss"],
})
export class EditorFotosComponent implements OnDestroy {
  @Input() url = "";
  /** Sobre una miniatura: solo el lápiz. */
  @Input() compacto = false;
  @Output() lista = new EventEmitter<string>();

  @ViewChild("vista") vista?: ElementRef<HTMLCanvasElement>;
  @ViewChild("pincel") pincel?: ElementRef<HTMLCanvasElement>;

  readonly proporciones = PROPORCIONES;
  readonly controles: ReadonlyArray<{ campo: keyof Ajustes; texto: string }> = [
    { campo: "brillo", texto: "Luz" }, { campo: "contraste", texto: "Contraste" }, { campo: "color", texto: "Color" }, { campo: "calidez", texto: "Calidez" },
  ];
  readonly esquinas = ["ai", "ad", "bi", "bd"];

  abierto = false;
  cargando = false;
  guardando = false;
  /** Qué está haciendo Opttia; "" si nada. */
  trabajando = "";
  error = "";
  pestana: Pestana = "recortar";
  proporcion = 0;
  caja: Caja = { ...CAJA_ENTERA };
  ajustes: Ajustes = { ...SIN_AJUSTES };
  pintando = false;
  hayTrazo = false;
  grosor = 40;
  restantes: number | null = null;

  /** Las versiones de la foto, la última es la actual. La primera es la original. */
  private pasos: HTMLCanvasElement[] = [];
  private reducida: HTMLCanvasElement | null = null;
  private arrastre: { esquina: string; x: number; y: number; caja: Caja } | null = null;
  private trazo: { x: number; y: number } | null = null;
  private cuadro = 0;
  /** Cambia al cerrar: lo que llegue de una ventana anterior no se aplica. */
  private sesion = 0;
  private pedido?: Subscription;

  constructor(private readonly service: SitiosService, private readonly imagenes: ImagenProxyService) {}

  get editable(): boolean { return esEditable(this.url); }
  get ocupado(): boolean { return this.cargando || this.guardando || !!this.trabajando; }
  get actual(): HTMLCanvasElement | null { return this.pasos[this.pasos.length - 1] || null; }
  get recortada(): boolean { return this.caja.w < 0.999 || this.caja.h < 0.999; }
  get hayCambios(): boolean { return this.pasos.length > 1 || this.recortada || hayAjustes(this.ajustes); }
  get puedeDeshacer(): boolean { return this.pasos.length > 1; }
  get medida(): string {
    const f = this.actual;
    return f ? `${Math.round(f.width * this.caja.w)} × ${Math.round(f.height * this.caja.h)} px` : "";
  }

  ngOnDestroy(): void { this.cerrar(); }

  abrir(ev?: Event): void {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!this.editable) return;
    const sesion = ++this.sesion;
    this.abierto = true;
    this.cargando = true;
    this.error = "";
    this.pestana = "recortar";
    this.pasos = [];
    this.limpiarEdicion();
    // El `?` evita reusar la copia que el navegador guardó sin permiso para el lienzo. Aun así, el CDN a veces entrega
    // una copia sin ese permiso: entonces la foto la trae el servidor.
    this.cargar(this.url + (this.url.includes("?") ? "&" : "?") + "editar=1")
      .catch(() => this.imagenes.aDataUrl(this.url).then((d) => (d ? this.cargar(d) : Promise.reject(new Error("sin foto")))))
      .then((img) => { if (sesion === this.sesion) { this.cargando = false; this.agregarPaso(this.aLienzo(img)); } })
      .catch(() => { if (sesion === this.sesion) { this.cargando = false; this.error = "No pudimos abrir esta foto. Súbela de nuevo y prueba otra vez."; } });
  }

  cerrar(): void {
    this.sesion++;
    if (this.pedido) this.pedido.unsubscribe();
    if (this.cuadro) cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
    this.abierto = this.cargando = this.guardando = false;
    this.trabajando = "";
    this.pasos = [];
    this.reducida = null;
  }

  @HostListener("document:keydown.escape")
  alEscape(): void { if (this.abierto && !this.ocupado) this.cerrar(); }

  elegirPestana(p: Pestana): void {
    this.pestana = p;
    this.pintando = false;
    this.error = "";
    this.limpiarTrazo();
    this.pintarPronto();
  }

  // ── Recortar y girar ──

  elegirProporcion(valor: number): void {
    const f = this.actual;
    if (!f) return;
    this.proporcion = valor;
    this.caja = cajaCentrada(f.width, f.height, valor);
  }

  /** La proporción elegida, en unidades de la foto (la caja va de 0 a 1 en cada lado). */
  private get razon(): number {
    const f = this.actual;
    return this.proporcion && f ? (this.proporcion * f.height) / f.width : 0;
  }

  tomar(ev: PointerEvent, esquina: string): void {
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.arrastre = { esquina, ...this.punto(ev), caja: { ...this.caja } };
  }

  arrastrar(ev: PointerEvent): void {
    if (!this.arrastre) return;
    ev.stopPropagation();
    const p = this.punto(ev);
    const a = this.arrastre;
    this.caja = a.esquina ? moverEsquina(a.caja, a.esquina, p.x, p.y, this.razon) : moverCaja(a.caja, p.x - a.x, p.y - a.y);
  }

  soltar(): void { this.arrastre = null; }

  /** Flechas: mueven el recorte (o la esquina enfocada) sin ratón. */
  conTeclado(ev: KeyboardEvent, esquina: string): void {
    const paso = ({ ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] } as Record<string, number[]>)[ev.key];
    if (!paso) return;
    ev.preventDefault();
    ev.stopPropagation();
    const c = this.caja;
    this.caja = esquina
      ? moverEsquina(c, esquina, (esquina[1] === "i" ? c.x : c.x + c.w) + paso[0], (esquina[0] === "a" ? c.y : c.y + c.h) + paso[1], this.razon)
      : moverCaja(c, paso[0], paso[1]);
  }

  girar(): void {
    this.transformar((f) => {
      const c = this.lienzo(f.height, f.width);
      const x = c.getContext("2d")!;
      x.translate(f.height, 0);
      x.rotate(Math.PI / 2);
      x.drawImage(f, 0, 0);
      return c;
    });
  }

  voltear(): void {
    this.transformar((f) => {
      const c = this.lienzo(f.width, f.height);
      const x = c.getContext("2d")!;
      x.translate(f.width, 0);
      x.scale(-1, 1);
      x.drawImage(f, 0, 0);
      return c;
    });
  }

  private transformar(hacer: (f: HTMLCanvasElement) => HTMLCanvasElement): void {
    const f = this.actual;
    if (!f || this.ocupado) return;
    this.agregarPaso(hacer(f));
    this.elegirProporcion(this.proporcion);
  }

  // ── Ajustar ──

  ajustar(): void { this.pintarPronto(); }

  deshacer(): void {
    if (this.pasos.length < 2 || this.ocupado) return;
    this.pasos.pop();
    this.reducida = null;
    this.elegirProporcion(this.proporcion);
    this.limpiarTrazo();
    this.pintarPronto();
  }

  restaurar(): void {
    if (this.ocupado || !this.pasos.length) return;
    this.pasos = [this.pasos[0]];
    this.reducida = null;
    this.limpiarEdicion();
    this.pintarPronto();
  }

  // ── Con IA ──

  empezarABorrar(): void {
    this.pintando = true;
    this.error = "";
    this.limpiarTrazo();
  }

  dejarDeBorrar(): void { this.pintando = false; this.limpiarTrazo(); }

  trazar(ev: PointerEvent, empieza: boolean): void {
    if (!this.pintando || this.ocupado || !this.pincel) return;
    if (empieza) (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    else if (!this.trazo) return;
    ev.preventDefault();
    const c = this.pincel.nativeElement;
    const p = this.punto(ev);
    const hasta = { x: p.x * c.width, y: p.y * c.height };
    const desde = this.trazo || hasta;
    const x = c.getContext("2d")!;
    x.strokeStyle = "#5F3FE0";
    x.lineCap = "round";
    x.lineWidth = (this.grosor / 1000) * Math.max(c.width, c.height) * 1.5;
    x.beginPath();
    x.moveTo(desde.x, desde.y);
    x.lineTo(hasta.x + 0.01, hasta.y);
    x.stroke();
    this.trazo = hasta;
    this.hayTrazo = true;
  }

  terminarTrazo(): void { this.trazo = null; }

  async retocar(accion: "fondo" | "borrar" | "ampliar"): Promise<void> {
    const f = this.actual;
    if (!f || this.ocupado) return;
    const sesion = this.sesion;
    this.error = "";
    this.trabajando = { fondo: "Quitando el fondo…", borrar: "Borrando lo que marcaste…", ampliar: "Ampliando la foto…" }[accion];
    try {
      const foto = await this.aArchivo(f, true);
      const mascara = accion === "borrar" && this.pincel ? await this.mascara(this.pincel.nativeElement) : undefined;
      if (sesion !== this.sesion) return;
      const r = await new Promise<{ success: boolean; imagen?: string; restantes?: number; error?: string }>((ok, mal) => {
        this.pedido = this.service.retocarFoto(accion, foto, mascara).subscribe({ next: ok, error: mal });
      });
      if (!r || !r.success || !r.imagen) throw { error: r };
      const img = await this.cargar(r.imagen);
      if (sesion !== this.sesion) return;
      this.restantes = typeof r.restantes === "number" ? r.restantes : null;
      this.agregarPaso(this.aLienzo(img));
      this.dejarDeBorrar();
      this.elegirProporcion(this.proporcion);
    } catch (e: any) {
      if (sesion === this.sesion) this.error = (e && e.error && e.error.error) || "Opttia no pudo editar la foto. Intenta de nuevo.";
    } finally {
      if (sesion === this.sesion) this.trabajando = "";
    }
  }

  // ── Guardar ──

  async guardar(): Promise<void> {
    const f = this.actual;
    if (!f || this.ocupado || !this.hayCambios) return;
    const sesion = this.sesion;
    this.guardando = true;
    this.error = "";
    try {
      const c = this.caja;
      const salida = this.lienzo(Math.max(1, Math.round(f.width * c.w)), Math.max(1, Math.round(f.height * c.h)));
      const x = salida.getContext("2d")!;
      x.drawImage(f, Math.round(f.width * c.x), Math.round(f.height * c.y), salida.width, salida.height, 0, 0, salida.width, salida.height);
      this.colorear(salida);
      const blob = await this.aArchivo(salida, false);
      const nombre = `foto-editada-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const archivo = new File([blob], `${nombre}.${blob.type.split("/")[1]}`, { type: blob.type });
      const r = await new Promise<{ success: boolean; url?: string; error?: string }>((ok, mal) => {
        this.pedido = this.service.subirImagenEnSegundoPlano(archivo).subscribe({ next: ok, error: mal });
      });
      if (sesion !== this.sesion) return;
      if (!r || !r.success || !r.url) throw { error: r };
      this.lista.emit(r.url);
      this.cerrar();
    } catch (e: any) {
      if (sesion !== this.sesion) return;
      this.guardando = false;
      this.error = (e && e.error && e.error.error) || "No pudimos guardar la foto. Intenta de nuevo.";
    }
  }

  // ── Lienzos ──

  private cargar(src: string): Promise<HTMLImageElement> {
    return new Promise((ok, mal) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => ok(img);
      img.onerror = mal;
      img.src = src;
    });
  }

  private lienzo(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  private aLienzo(img: HTMLImageElement | HTMLCanvasElement, tope = LADO_MAXIMO): HTMLCanvasElement {
    const w = (img as HTMLImageElement).naturalWidth || img.width;
    const h = (img as HTMLImageElement).naturalHeight || img.height;
    const e = Math.min(1, tope / Math.max(w, h));
    const c = this.lienzo(Math.max(1, Math.round(w * e)), Math.max(1, Math.round(h * e)));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  private agregarPaso(c: HTMLCanvasElement): void {
    // La original (la primera) siempre se conserva para «Restaurar».
    if (this.pasos.length >= MAX_PASOS) this.pasos.splice(1, 1);
    this.pasos.push(c);
    this.reducida = null;
    this.limpiarTrazo();
    this.pintarPronto();
  }

  private colorear(c: HTMLCanvasElement): void {
    if (!hayAjustes(this.ajustes)) return;
    const x = c.getContext("2d")!;
    const datos = x.getImageData(0, 0, c.width, c.height);
    aplicarAjustes(datos.data, this.ajustes);
    x.putImageData(datos, 0, 0);
  }

  private pintarPronto(): void {
    if (this.cuadro) return;
    this.cuadro = requestAnimationFrame(() => { this.cuadro = 0; this.pintar(); });
  }

  private pintar(): void {
    const f = this.actual;
    const v = this.vista && this.vista.nativeElement;
    if (!f) return;
    // La ventana todavía se está dibujando: se intenta en el siguiente cuadro.
    if (!v) { if (this.abierto) this.pintarPronto(); return; }
    if (!this.reducida) this.reducida = this.aLienzo(f, LADO_VISTA);
    v.width = this.reducida.width;
    v.height = this.reducida.height;
    v.getContext("2d")!.drawImage(this.reducida, 0, 0);
    this.colorear(v);
    const p = this.pincel && this.pincel.nativeElement;
    if (p && (p.width !== v.width || p.height !== v.height)) { p.width = v.width; p.height = v.height; }
  }

  private punto(ev: PointerEvent): { x: number; y: number } {
    const r = this.vista!.nativeElement.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  }

  private limpiarEdicion(): void {
    this.proporcion = 0;
    this.caja = { ...CAJA_ENTERA };
    this.ajustes = { ...SIN_AJUSTES };
    this.pintando = false;
    this.limpiarTrazo();
  }

  private limpiarTrazo(): void {
    this.hayTrazo = false;
    this.trazo = null;
    const p = this.pincel && this.pincel.nativeElement;
    if (p) p.getContext("2d")!.clearRect(0, 0, p.width, p.height);
  }

  /** Lo pintado en blanco sobre negro, como lo pide el modelo. */
  private mascara(pintado: HTMLCanvasElement): Promise<Blob> {
    const c = this.lienzo(pintado.width, pintado.height);
    const x = c.getContext("2d")!;
    x.drawImage(pintado, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = "destination-over";
    x.fillStyle = "#000";
    x.fillRect(0, 0, c.width, c.height);
    return this.blob(c, "image/png");
  }

  private transparente(c: HTMLCanvasElement): boolean {
    const m = this.aLienzo(c, 200);
    const d = m.getContext("2d")!.getImageData(0, 0, m.width, m.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }

  /** JPEG si la foto es opaca; si no, WebP (o PNG en los navegadores que no lo escriben), para no perder el fondo. */
  private aArchivo(c: HTMLCanvasElement, paraIA: boolean): Promise<Blob> {
    if (!this.transparente(c)) return this.blob(c, "image/jpeg");
    if (!paraIA) return this.blob(c, "image/webp");
    const opaca = this.lienzo(c.width, c.height);
    const x = opaca.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, opaca.width, opaca.height);
    x.drawImage(c, 0, 0);
    return this.blob(opaca, "image/jpeg");
  }

  private blob(c: HTMLCanvasElement, tipo: string): Promise<Blob> {
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), tipo, 0.93));
  }
}
