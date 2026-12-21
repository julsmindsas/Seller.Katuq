import { Component, Input, OnChanges } from "@angular/core";
import { ToastrService } from "ngx-toastr";
import { CatalogosLinkService } from "../catalogos-link.service";
import { CatalogoLink, ClienteCrm, ResultadoEnvio } from "../catalogo-link.modelos";
import { mensajeDeError } from "../catalogo-link.errores";

/**
 * Tickets 1390 (E2) y 1395 (E7.6): lo que se hace con el link ya generado.
 *  - Un link por comercial (`?v=`): el pedido queda a nombre de quien lo compartió. El servidor valida el comercial.
 *  - «Enviar a clientes»: arma el mensaje con el link y lo entrega a los clientes elegidos del CRM. OJO: el transporte
 *    de mensajes del servidor es simulado hoy, así que la pantalla lo dice y no promete envíos reales.
 */
@Component({
  selector: "app-catalogo-link-compartir",
  templateUrl: "./catalogo-link-compartir.component.html",
  styleUrls: ["./catalogo-link-compartir.component.scss"],
})
export class CatalogoLinkCompartirComponent implements OnChanges {
  @Input() catalogo!: CatalogoLink;
  @Input() link = "";

  vendedores: { email: string; nombre: string }[] = [];
  cargandoVendedores = false;

  canal: "whatsapp" | "email" | "sms" = "whatsapp";
  elegidos: ClienteCrm[] = [];
  enviando = false;
  resultado: ResultadoEnvio | null = null;
  avisoSimulado = "";

  constructor(private service: CatalogosLinkService, private toastr: ToastrService) {}

  ngOnChanges(): void {
    if (this.link && !this.vendedores.length && !this.cargandoVendedores) {
      this.cargandoVendedores = true;
      this.service.opciones().subscribe({
        next: (r) => { this.cargandoVendedores = false; this.vendedores = r.data.vendedores || []; },
        error: () => { this.cargandoVendedores = false; },
      });
    }
  }

  linkDe(email: string): string {
    if (!this.link) return "";
    return `${this.link}${this.link.includes("?") ? "&" : "?"}v=${encodeURIComponent(email)}`;
  }

  whatsappDe(v: { email: string; nombre: string }): string {
    return `https://wa.me/?text=${encodeURIComponent(`${this.catalogo?.nombre || "Mi catálogo"}: ${this.linkDe(v.email)}`)}`;
  }

  copiar(texto: string): void {
    const ok = () => this.toastr.success("Link copiado.");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, () => this.toastr.warning("No pudimos copiar solos. Selecciona el link y cópialo a mano."));
    else this.toastr.warning("No pudimos copiar solos. Selecciona el link y cópialo a mano.");
  }

  agregar(c: ClienteCrm): void {
    if (this.elegidos.length >= 200 || this.elegidos.some((x) => x.cd === c.cd)) return;
    this.elegidos = [...this.elegidos, c];
    this.resultado = null;
  }

  quitar(cd: string): void { this.elegidos = this.elegidos.filter((c) => c.cd !== cd); }
  get codigos(): string[] { return this.elegidos.map((c) => c.cd); }

  enviar(): void {
    if (!this.catalogo?.id || !this.elegidos.length || this.enviando) return;
    this.enviando = true; this.resultado = null;
    this.service.enviar(this.catalogo.id, this.codigos, this.canal).subscribe({
      next: (r) => { this.enviando = false; this.resultado = r.data; this.avisoSimulado = r.simulado ? (r.message || "Transporte simulado: no se envió ningún mensaje real.") : ""; },
      error: (e) => { this.enviando = false; this.toastr.error(mensajeDeError(e, "No pudimos enviar el catálogo.")); },
    });
  }

  nombreDe(id: string): string { return this.elegidos.find((c) => c.cd === id)?.nombre || id; }
}
