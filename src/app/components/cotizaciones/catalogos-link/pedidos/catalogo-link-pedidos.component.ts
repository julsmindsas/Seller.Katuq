import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { ContadorCatalogosService } from "src/app/shared/services/contador-catalogos.service";
import { ToastrService } from "ngx-toastr";
import Swal from "sweetalert2";
import { CatalogosLinkService } from "../catalogos-link.service";
import { FilaInforme, InformeCatalogos, PedidoCatalogo } from "../catalogo-link.modelos";
import { mensajeDeError } from "../catalogo-link.errores";

/**
 * KCAT-E7.1 · Bandeja «Pedidos recibidos» de los catálogos: lo que llegó por link o por la web, con las acciones de
 * un clic (pre-aprobar, WhatsApp, pedir comprobante, reenviar pago, rechazar). Se actualiza sola cada minuto y avisa
 * con un sonido suave cuando entra uno nuevo. Solo escribe por `/v1/catalogos/pedidos/*`.
 */
@Component({
  selector: "app-catalogo-link-pedidos",
  templateUrl: "./catalogo-link-pedidos.component.html",
  styleUrls: ["./catalogo-link-pedidos.component.scss"],
})
export class CatalogoLinkPedidosComponent implements OnInit, OnDestroy {
  filas: PedidoCatalogo[] = [];
  pendientes = 0;
  estado: "pendientes" | "todos" | "informe" = "pendientes";
  informe: InformeCatalogos | null = null;
  desde = "";
  hasta = "";
  cargando = true;
  error = "";
  trabajando = new Set<string>();
  sonido = true;

  private temporizador: ReturnType<typeof setInterval> | null = null;
  private conocidos = new Set<string>();
  private primeraCarga = true;

  /** Ticket 1390: «Ver pedidos» del detalle de un catálogo abre la bandeja filtrada a ese catálogo (?catalogo=). */
  catalogoId = "";

  constructor(private service: CatalogosLinkService, private toastr: ToastrService, private route: ActivatedRoute, private contador: ContadorCatalogosService) {}

  ngOnInit(): void {
    this.catalogoId = String(this.route.snapshot.queryParamMap.get("catalogo") || "").slice(0, 150);
    this.cargar();
    this.temporizador = setInterval(() => this.cargar(true), 60000);
  }

  ngOnDestroy(): void { if (this.temporizador) clearInterval(this.temporizador); }

  cambiarEstado(e: "pendientes" | "todos" | "informe"): void {
    this.estado = e; this.primeraCarga = true;
    if (e === "informe") this.cargarInforme(); else this.cargar();
  }

  cargarInforme(): void {
    this.cargando = true; this.error = "";
    this.service.informe(this.desde || undefined, this.hasta || undefined).subscribe({
      next: (r) => { this.cargando = false; this.informe = r.data; },
      error: (e) => { this.cargando = false; this.error = mensajeDeError(e, "No pudimos cargar el informe."); },
    });
  }

  /** Excel abre bien un CSV con BOM y «;» como separador. Los textos que empiezan con =, +, - o @ se neutralizan. */
  descargarInforme(): void {
    if (!this.informe) return;
    const seguro = (v: unknown) => { const x = String(v ?? ""); const y = /^[=+\-@]/.test(x) ? `'${x}` : x; return /[";\n]/.test(y) ? `"${y.replace(/"/g, '""')}"` : y; };
    const filas: (string | number)[][] = [["Dimensión", "Clave", "Nombre", "Pedidos", "Pre-aprobados", "Rechazados", "Pendientes", "Total", "Total aprobado"]];
    const grupos: [string, FilaInforme[]][] = [["Fuente", this.informe.porFuente], ["Catálogo", this.informe.porCatalogo], ["Comercial", this.informe.porComercial], ["Campaña", this.informe.porCampana]];
    grupos.forEach(([d, arr]) => arr.forEach((f) => filas.push([d, f.clave, f.nombre || "", f.pedidos, f.preAprobados, f.rechazados, f.pendientes, f.total, f.totalAprobado])));
    const blob = new Blob(["\ufeff" + filas.map((f) => f.map(seguro).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "informe-catalogos.csv"; a.click(); URL.revokeObjectURL(a.href);
  }

  cargar(silencioso = false): void {
    if (!silencioso) this.cargando = true;
    this.service.pedidos(this.estado === "todos" ? "todos" : "pendientes", this.catalogoId || undefined).subscribe({
      next: (r) => {
        this.cargando = false; this.error = "";
        const nuevos = r.data.filter((f) => !this.conocidos.has(f.id) && ["Pendiente", "Pospendiente"].includes(f.estadoPago));
        if (!this.primeraCarga && nuevos.length && this.sonido) this.pitar();
        r.data.forEach((f) => this.conocidos.add(f.id));
        this.primeraCarga = false;
        this.filas = r.data; this.pendientes = r.pendientes;
        if (!this.catalogoId) this.contador.fijar(r.pendientes); // la insignia del menú siempre cuenta todos los catálogos
      },
      error: (e) => { this.cargando = false; if (!silencioso) this.error = mensajeDeError(e, "No pudimos cargar los pedidos."); },
    });
  }

  private pitar(): void {
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx(); const osc = ctx.createOscillator(); const gan = ctx.createGain();
      osc.frequency.value = 880; gan.gain.value = 0.05; osc.connect(gan); gan.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.18);
    } catch { /* sin audio: el contador de arriba igual cambia */ }
  }

  esPendiente(f: PedidoCatalogo): boolean { return ["Pendiente", "Pospendiente"].includes(f.estadoPago); }
  etiquetaEstado(f: PedidoCatalogo): string {
    return f.estadoPago === "PreAprobado" ? "Pre-aprobado" : f.estadoPago === "Rechazado" ? "Rechazado" : f.pagoRecibido ? "Pagó en línea" : "Pendiente";
  }

  whatsapp(f: PedidoCatalogo): string {
    const texto = `Hola ${f.comprador || ""}, te escribimos por tu pedido ${f.nroPedido}.`.trim();
    return f.telefono ? `https://wa.me/57${f.telefono.replace(/^57/, "")}?text=${encodeURIComponent(texto)}` : "";
  }

  private ejecutar(f: PedidoCatalogo, accion: "pre-aprobar" | "pedir-comprobante" | "rechazar" | "reenviar-pago" | "facturar", ok: string, cuerpo: { motivo?: string } = {}): void {
    this.trabajando.add(f.id);
    this.service.accionPedido(f.id, accion, cuerpo).subscribe({
      next: () => { this.trabajando.delete(f.id); this.toastr.success(ok); this.cargar(true); },
      error: (e) => { this.trabajando.delete(f.id); this.toastr.error(mensajeDeError(e, "No pudimos completar la acción.")); },
    });
  }

  /** E6.8: abre el comprobante del comprador en una pestaña nueva (la dirección vence a los 5 minutos). */
  verComprobante(f: PedidoCatalogo): void {
    this.trabajando.add(f.id);
    this.service.comprobante(f.id).subscribe({
      next: (r) => { this.trabajando.delete(f.id); if (r.data && r.data.url) window.open(r.data.url, "_blank", "noopener"); },
      error: (e) => { this.trabajando.delete(f.id); this.toastr.error(mensajeDeError(e, "No pudimos abrir el comprobante.")); },
    });
  }

  preAprobar(f: PedidoCatalogo): void { this.ejecutar(f, "pre-aprobar", "Pedido pre-aprobado. El comprador ya fue avisado."); }
  pedirComprobante(f: PedidoCatalogo): void { this.ejecutar(f, "pedir-comprobante", "Le pedimos el comprobante al comprador."); }
  /** E7.10: factura electrónica del pedido ya pre-aprobado (el mismo camino de «Facturar» de Todos los pedidos). */
  async facturar(f: PedidoCatalogo): Promise<void> {
    const r = await Swal.fire({
      title: `Facturar ${f.nroPedido}`, text: "Se crea la factura electrónica y se envía a la DIAN. Después no se borra: solo se anula con una nota crédito.",
      icon: "question", showCancelButton: true, confirmButtonText: "Facturar", cancelButtonText: "Volver",
    });
    if (r.isConfirmed) this.ejecutar(f, "facturar", "Factura emitida.");
  }
  puedeFacturar(f: PedidoCatalogo): boolean { return f.estadoPago === "PreAprobado" && !f.factura; }

  reenviarPago(f: PedidoCatalogo): void { this.ejecutar(f, "reenviar-pago", "Enlace de pago nuevo generado."); }

  async rechazar(f: PedidoCatalogo): Promise<void> {
    const r = await Swal.fire({
      title: `Rechazar ${f.nroPedido}`, input: "text", inputLabel: "Motivo (lo verá el comprador)", inputAttributes: { maxlength: "200" },
      showCancelButton: true, confirmButtonText: "Rechazar", cancelButtonText: "Volver",
      inputValidator: (v) => (!v || v.trim().length < 3 ? "Escribe un motivo de al menos 3 letras." : null),
    });
    if (r.isConfirmed) this.ejecutar(f, "rechazar", "Pedido rechazado.", { motivo: String(r.value).trim() });
  }
}
