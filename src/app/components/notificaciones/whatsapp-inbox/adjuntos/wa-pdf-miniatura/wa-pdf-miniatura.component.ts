import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from "@angular/core";

import { pareceDePdf } from "../adjuntos.util";

/** Ancho con que se dibuja la primera página (el lienzo se escala con CSS). */
const ANCHO_DIBUJO = 480;

/**
 * Miniatura de la primera página de un PDF (ticket 1677), dibujada en el navegador con pdf.js a partir del
 * archivo ya bajado con la sesión (o del que se eligió para enviar). Nunca pide nada a otra dirección.
 *
 * pdf.js se carga solo aquí (import dinámico) y sin `eval` (CVE-2024-4367: pdfjs-dist 2.x puede ejecutar código
 * de las fuentes de un PDF malicioso si eval está permitido). Si el archivo no empieza como PDF o no se puede
 * dibujar, avisa `fallo` y quien la usa muestra el ícono de siempre.
 */
@Component({
  selector: "app-wa-pdf-miniatura",
  template: `<canvas #lienzo class="wpdf__lienzo" [class.wpdf__lienzo--lista]="lista" aria-hidden="true"></canvas>`,
  styles: [
    `
      :host { display: block; width: 100%; height: 100%; overflow: hidden; background: #fff; }
      .wpdf__lienzo { display: block; width: 100%; height: auto; opacity: 0; transition: opacity 0.15s ease; }
      .wpdf__lienzo--lista { opacity: 1; }
      @media (prefers-reduced-motion: reduce) { .wpdf__lienzo { transition: none; } }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaPdfMiniaturaComponent implements OnChanges, OnDestroy {
  @Input() blob: Blob | null = null;
  /** Número de páginas, en cuanto se sabe. */
  @Output() paginas = new EventEmitter<number>();
  /** No se pudo dibujar (no es un PDF, está dañado o protegido). */
  @Output() fallo = new EventEmitter<void>();

  @ViewChild("lienzo", { static: true }) lienzo?: ElementRef<HTMLCanvasElement>;

  lista = false;
  private turno = 0;
  private documento: any = null;

  constructor(private readonly cdr: ChangeDetectorRef) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["blob"]) this.dibujar();
  }

  ngOnDestroy(): void {
    this.turno += 1;
    this.soltar();
  }

  private soltar(): void {
    const d = this.documento;
    this.documento = null;
    if (d && typeof d.destroy === "function") {
      try {
        d.destroy();
      } catch {
        /* ya estaba cerrado */
      }
    }
  }

  private async dibujar(): Promise<void> {
    const turno = ++this.turno;
    this.soltar();
    this.lista = false;
    this.cdr.markForCheck();
    const blob = this.blob;
    const lienzo = this.lienzo?.nativeElement;
    if (!blob || !lienzo) return;
    try {
      const datos = new Uint8Array(await blob.arrayBuffer());
      if (turno !== this.turno) return;
      if (!pareceDePdf(datos.subarray(0, 1100))) throw new Error("no_es_pdf");
      // @ts-ignore — la versión legacy no trae tipos para este camino de importación.
      const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf");
      pdfjs.GlobalWorkerOptions.workerSrc = "assets/pdfjs/pdf.worker.min.js";
      const documento = await pdfjs.getDocument({ data: datos, isEvalSupported: false }).promise;
      if (turno !== this.turno) {
        documento.destroy?.();
        return;
      }
      this.documento = documento;
      this.paginas.emit(Number(documento.numPages) || 0);
      const pagina = await documento.getPage(1);
      const base = pagina.getViewport({ scale: 1 });
      const vista = pagina.getViewport({ scale: Math.min(2, ANCHO_DIBUJO / Math.max(1, base.width)) });
      lienzo.width = Math.round(vista.width);
      lienzo.height = Math.round(vista.height);
      const ctx = lienzo.getContext("2d");
      if (!ctx) throw new Error("sin_lienzo");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
      if (turno !== this.turno) return;
      this.lista = true;
      this.cdr.markForCheck();
    } catch {
      if (turno === this.turno) this.fallo.emit();
    }
  }
}
