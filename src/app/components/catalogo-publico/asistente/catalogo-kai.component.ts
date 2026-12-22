import { ChangeDetectorRef, Component, Input, OnInit } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { CatalogoPublicoService, CiudadV3, InfoCatalogoV3, PropuestaKai, ResultadoPedidoV3 } from "../catalogo-publico.service";

type Fase = "escribir" | "propuesta" | "datos" | "listo";

/**
 * KCAT-E4.5 (ticket 1393): el asistente Opttia de la vitrina por link. Solo existe si el catálogo lo encendió (`info.kai`).
 * La persona escribe (o dicta, si el navegador lo permite) qué quiere; Opttia propone; el pedido se crea únicamente cuando la
 * persona pulsa «Sí, confirmar». Los precios y el total los calcula el servidor: aquí solo se muestran.
 */
@Component({
  selector: "app-catalogo-kai",
  templateUrl: "./catalogo-kai.component.html",
  styleUrls: ["./catalogo-kai.component.scss"],
})
export class CatalogoKaiComponent implements OnInit {
  @Input() token = "";
  @Input() info!: InfoCatalogoV3;

  abierto = false;
  fase: Fase = "escribir";
  mensaje = "";
  trabajando = false;
  error = "";
  propuesta: PropuestaKai | null = null;
  resultado: (ResultadoPedidoV3 & { etiqueta?: string }) | null = null;

  nombre = ""; telefono = ""; email = "";
  modoEntrega: "domicilio" | "recoge" = "domicilio";
  ciudades: CiudadV3[] = [];
  ciudadSel = "";
  direccion = ""; barrio = "";
  medioId = "";

  /** Dictado por voz: solo si el navegador lo ofrece (Chrome, Edge, Safari). */
  private reconocimiento: any = null;
  escuchando = false;
  readonly conVoz = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  private readonly sesion = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

  constructor(private service: CatalogoPublicoService, private cd: ChangeDetectorRef) {}

  ngOnInit(): void {
    if (this.info && !this.info.entrega.domicilio && this.info.entrega.recoge) this.modoEntrega = "recoge";
    if (this.info?.medios?.length) this.medioId = this.info.medios[0].paymentMethodId;
  }

  abrir(): void {
    this.abierto = true;
    if (!this.ciudades.length) this.service.coberturaV3(this.token).subscribe({ next: (r: any) => { this.ciudades = r.data.ciudades || []; this.cd.markForCheck(); }, error: () => undefined });
  }

  cerrar(): void {
    this.detenerVoz();
    this.abierto = false;
  }

  get ciudadElegida(): CiudadV3 | undefined {
    return this.ciudades.find((c) => `${c.cityId}|${c.city}` === this.ciudadSel);
  }

  // ── Voz (opcional) ──
  dictar(): void {
    if (!this.conVoz) return;
    if (this.escuchando) { this.detenerVoz(); return; }
    const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    this.reconocimiento = new R();
    this.reconocimiento.lang = "es-CO";
    this.reconocimiento.interimResults = false;
    this.reconocimiento.onresult = (e: any) => {
      const texto = Array.from(e.results).map((r: any) => r[0].transcript).join(" ").trim();
      if (texto) this.mensaje = (this.mensaje ? this.mensaje + " " : "") + texto;
      this.cd.markForCheck();
    };
    this.reconocimiento.onend = () => { this.escuchando = false; this.cd.markForCheck(); };
    this.reconocimiento.onerror = () => { this.escuchando = false; this.cd.markForCheck(); };
    this.escuchando = true;
    this.reconocimiento.start();
  }

  private detenerVoz(): void {
    try { this.reconocimiento?.stop(); } catch (_) { /* ya estaba detenido */ }
    this.escuchando = false;
  }

  // ── Flujo ──
  proponer(): void {
    if (this.trabajando || this.mensaje.trim().length < 3) return;
    this.detenerVoz();
    this.trabajando = true;
    this.error = "";
    const c = this.ciudadElegida;
    this.service.kaiProponer(this.token, {
      mensaje: this.mensaje.trim(),
      ciudad: c ? { cityId: c.cityId, city: c.city, department: c.department } : undefined,
      deliveryMode: this.modoEntrega,
    }).subscribe({
      next: (r) => {
        this.trabajando = false;
        this.propuesta = r.data;
        this.fase = r.data.propuesta ? "propuesta" : "escribir";
        if (!r.data.propuesta) this.error = r.data.aclaracion || "No encontré esos productos. ¿Me lo cuentas de otra forma?";
        this.cd.markForCheck();
      },
      error: (e: HttpErrorResponse) => this.fallo(e, "No pude leer tu pedido ahora. Inténtalo de nuevo."),
    });
  }

  seguirADatos(): void { this.fase = "datos"; this.error = ""; }
  volver(): void { this.fase = "escribir"; this.propuesta = null; this.error = ""; }

  get datosListos(): boolean {
    const tel = this.telefono.replace(/\D/g, "");
    const ciudadOk = this.modoEntrega === "recoge" || (!!this.ciudadElegida && this.direccion.trim().length >= 5);
    return this.nombre.trim().length >= 2 && tel.length >= 10 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.email.trim()) && !!this.medioId && ciudadOk;
  }

  /** El único punto que crea el pedido: el botón «Sí, confirmar» (la respuesta que viaja es «sí»). */
  confirmar(): void {
    if (this.trabajando || !this.propuesta?.token || !this.datosListos) return;
    this.trabajando = true;
    this.error = "";
    const c = this.ciudadElegida;
    this.service.kaiConfirmar(this.token, {
      token: this.propuesta.token,
      respuesta: "sí",
      cliente: { nombre: this.nombre.trim(), telefono: this.telefono.trim(), email: this.email.trim() },
      entrega: { modo: this.modoEntrega, ciudad: c ? { cityId: c.cityId, city: c.city, department: c.department } : undefined, direccion: this.direccion.trim(), barrio: this.barrio.trim() },
      paymentMethodId: this.medioId,
      sessionId: this.sesion,
    }).subscribe({
      next: (r) => { this.trabajando = false; this.resultado = r.data; this.fase = "listo"; this.cd.markForCheck(); },
      error: (e: HttpErrorResponse) => this.fallo(e, "No pudimos crear el pedido. Inténtalo de nuevo."),
    });
  }

  private fallo(e: HttpErrorResponse, defecto: string): void {
    this.trabajando = false;
    const m = e.error?.message;
    this.error = typeof m === "string" && m.length < 200 ? m : defecto;
    if (e.error?.codigo === "PROPUESTA_INVALIDA") { this.fase = "escribir"; this.propuesta = null; }
    this.cd.markForCheck();
  }

  trackPorId = (_: number, l: { productoId: string }): string => l.productoId;
}
