import { Component, OnDestroy, OnInit } from "@angular/core";
import { ToastrService } from "ngx-toastr";
import Swal from "sweetalert2";
import { CatalogosLinkService } from "../catalogos-link.service";
import { PedidoCatalogo } from "../catalogo-link.modelos";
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
  estado: "pendientes" | "todos" = "pendientes";
  cargando = true;
  error = "";
  trabajando = new Set<string>();
  sonido = true;

  private temporizador: ReturnType<typeof setInterval> | null = null;
  private conocidos = new Set<string>();
  private primeraCarga = true;

  constructor(private service: CatalogosLinkService, private toastr: ToastrService) {}

  ngOnInit(): void {
    this.cargar();
    this.temporizador = setInterval(() => this.cargar(true), 60000);
  }

  ngOnDestroy(): void { if (this.temporizador) clearInterval(this.temporizador); }

  cambiarEstado(e: "pendientes" | "todos"): void { this.estado = e; this.primeraCarga = true; this.cargar(); }

  cargar(silencioso = false): void {
    if (!silencioso) this.cargando = true;
    this.service.pedidos(this.estado).subscribe({
      next: (r) => {
        this.cargando = false; this.error = "";
        const nuevos = r.data.filter((f) => !this.conocidos.has(f.id) && ["Pendiente", "Pospendiente"].includes(f.estadoPago));
        if (!this.primeraCarga && nuevos.length && this.sonido) this.pitar();
        r.data.forEach((f) => this.conocidos.add(f.id));
        this.primeraCarga = false;
        this.filas = r.data; this.pendientes = r.pendientes;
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

  private ejecutar(f: PedidoCatalogo, accion: "pre-aprobar" | "pedir-comprobante" | "rechazar" | "reenviar-pago", ok: string, cuerpo: { motivo?: string } = {}): void {
    this.trabajando.add(f.id);
    this.service.accionPedido(f.id, accion, cuerpo).subscribe({
      next: () => { this.trabajando.delete(f.id); this.toastr.success(ok); this.cargar(true); },
      error: (e) => { this.trabajando.delete(f.id); this.toastr.error(mensajeDeError(e, "No pudimos completar la acción.")); },
    });
  }

  preAprobar(f: PedidoCatalogo): void { this.ejecutar(f, "pre-aprobar", "Pedido pre-aprobado. El comprador ya fue avisado."); }
  pedirComprobante(f: PedidoCatalogo): void { this.ejecutar(f, "pedir-comprobante", "Le pedimos el comprobante al comprador."); }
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
