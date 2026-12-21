import { Component, Input, OnChanges, SimpleChanges } from "@angular/core";
import { forkJoin } from "rxjs";
import { ToastrService } from "ngx-toastr";
import { TranslateService } from "@ngx-translate/core";

import { WhatsappInboxService } from "../../whatsapp-inbox.service";
import { inicialesDe } from "../../../inbox-core/iniciales";
import { claveErrorEtiquetasCliente } from "../../../inbox-core/chat-etiquetas-cliente/chat-etiquetas-cliente.util";
import {
  ContactProfile,
  Order,
} from "../../models/whatsapp-thread.model";

/**
 * Panel lateral de contacto (009.5.1 — demo).
 *
 * 3 secciones colapsables (HTML <details> nativo, sin PrimeNG):
 *   1) Identidad.
 *   2) Historial de pedidos.
 *   3) Lead CRM (con rating si aún no hay lead).
 *
 * Banner amarillo arriba: "Demo — datos de ejemplo".
 */
@Component({
  selector: "app-whatsapp-contact-panel",
  templateUrl: "./whatsapp-contact-panel.component.html",
  styleUrls: ["./whatsapp-contact-panel.component.scss"],
})
export class WhatsappContactPanelComponent implements OnChanges {
  @Input() phoneHash: string | null = null;
  /** [D-437] Número del comercio del chat; `null` = número compartido de Katuq. */
  @Input() lineId: string | null = null;

  /** [D-098] Guardando el cambio de "no contactar". */
  togglingOptOut = false;

  /** Ticket 1664: guardando las etiquetas de contacto y el aviso si no se pudo. */
  guardandoEtiquetas = false;
  errorEtiquetas = "";

  profile: ContactProfile | null = null;
  orders: Order[] = [];
  loading = false;

  /**
   * Rating local — refleja `lead.score` o `ratingDraft.score`. Si el operador
   * hace click en una estrella, se actualiza optimísticamente y se llama al
   * mock `rateContact`.
   */
  ratingScore = 0;
  ratingHover = 0;
  savingToCrm = false;

  constructor(
    private readonly inbox: WhatsappInboxService,
    private readonly toastr: ToastrService,
    private readonly translate: TranslateService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["phoneHash"] || changes["lineId"]) {
      this.pedidoAbierto = null;
      this.loadAll();
    }
  }

  /** Nombre principal a mostrar en la cabecera de identidad. */
  get displayName(): string {
    if (!this.profile) {
      return "";
    }
    return (
      this.profile.clienteNombre ||
      this.profile.profileName ||
      this.profile.phoneMasked ||
      this.translate.instant('notificaciones.whatsapp.detail.contact')
    );
  }

  /** Iniciales del nombre real para el avatar grande; vacío = la vista pone el ícono de persona. */
  get initials(): string {
    return inicialesDe(this.profile?.clienteNombre || this.profile?.profileName || "");
  }

  /** Estado de la calificación: si tiene lead o ratingDraft o nada. */
  get hasLead(): boolean {
    return !!this.profile?.lead;
  }

  get hasRatingDraft(): boolean {
    return !!this.profile?.ratingDraft && !this.hasLead;
  }

  /** Lista limitada a 10 pedidos. */
  get visibleOrders(): Order[] {
    return this.orders.slice(0, 10);
  }

  // ─── Indicadores "Este cliente" (mockup Marketing y WhatsApp) ─────────

  /** Suma de lo que el comercio le ha vendido (total de sus pedidos). */
  get totalVendido(): number {
    return this.orders.reduce((sum, o) => sum + (o.total || 0), 0);
  }

  /** Fecha de la compra más reciente, en lenguaje humano. */
  get ultimaCompraLabel(): string {
    if (this.orders.length === 0) return "—";
    const mas = this.orders
      .map((o) => new Date(o.fechaCreacion).getTime())
      .filter((t) => !Number.isNaN(t))
      .sort((a, b) => b - a)[0];
    if (!mas) return "—";
    const dias = Math.floor((Date.now() - mas) / (1000 * 60 * 60 * 24));
    if (dias <= 0) return this.translate.instant('notificaciones.whatsapp.detail.today');
    if (dias === 1) return this.translate.instant('notificaciones.whatsapp.detail.yesterday');
    if (dias < 30) return this.translate.instant('notificaciones.whatsapp.list.daysAgo', { n: dias });
    const idioma = (this.translate.currentLang || "es").slice(0, 2);
    const locale = ({ es: "es-CO", en: "en-US", pt: "pt-BR", de: "de-DE" } as Record<string, string>)[idioma] || idioma;
    try {
      return new Date(mas).toLocaleDateString(locale, { day: "numeric", month: "short" });
    } catch {
      return new Date(mas).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    }
  }

  /**
   * QueryParams para "Ver todos los pedidos": rango amplio (1 año atrás → hoy)
   * y filtra por nombre del cliente si está registrado. Si no hay nombre,
   * abre el módulo con el rango pero sin texto.
   */
  get allOrdersQueryParams(): Record<string, string> {
    const range = this.wideRangeParams();
    const name = this.profile?.clienteNombre;
    return name ? { buscar: name, ...range } : range;
  }

  /**
   * [D-098] Alterna "no contactar" del contacto (opt-out de marketing).
   * El backend resuelve el teléfono desde el hash y actualiza la lista del
   * comercio — campañas y envíos de plantilla lo excluyen automáticamente.
   */
  toggleOptOut(): void {
    if (!this.phoneHash || !this.profile || this.togglingOptOut) return;
    const nuevo = !this.profile.optedOut;
    this.togglingOptOut = true;

    this.inbox.setOptOut(this.phoneHash, nuevo, this.lineId).subscribe({
      next: () => {
        this.togglingOptOut = false;
        if (this.profile) this.profile = { ...this.profile, optedOut: nuevo };
      },
      error: () => {
        this.togglingOptOut = false;
        this.toastr.error(
          nuevo
            ? this.translate.instant('notificaciones.whatsapp.contact.optOutError')
            : this.translate.instant('notificaciones.whatsapp.contact.optInError'),
          this.translate.instant('notificaciones.whatsapp.contact.doNotContact'),
        );
      },
    });
  }

  /**
   * QueryParams para abrir un pedido específico: usa la fecha del pedido como
   * centro del rango (±2 días) para asegurar que entra en el filtro de fechas
   * del listado, sin abrir un rango innecesariamente amplio.
   */
  /** Pedido desplegado en la ficha (su detalle se ve sin salir del chat). */
  pedidoAbierto: string | null = null;

  alternarPedido(nro: string): void {
    this.pedidoAbierto = this.pedidoAbierto === nro ? null : nro;
  }

  /** «Ver ficha del cliente»: Clientes abre la ficha de esta persona (`cliente`) con la lista ya buscándola. */
  get fichaQueryParams(): Record<string, string> {
    const p: Record<string, string> = {};
    if (this.profile?.clienteNombre) p['buscar'] = this.profile.clienteNombre;
    if (this.profile?.clienteId) p['cliente'] = this.profile.clienteId;
    return p;
  }

  orderQueryParams(order: Order): Record<string, string> {
    const params: Record<string, string> = { buscar: order.nroPedido };
    if (order.fechaCreacion) {
      const d = new Date(order.fechaCreacion);
      if (!Number.isNaN(d.getTime())) {
        const ini = new Date(d.getTime() - 2 * 24 * 60 * 60 * 1000);
        const fin = new Date(d.getTime() + 2 * 24 * 60 * 60 * 1000);
        params["fechaInicial"] = this.toIsoDate(ini);
        params["fechaFinal"] = this.toIsoDate(fin);
      }
    }
    return params;
  }

  private wideRangeParams(): Record<string, string> {
    const today = new Date();
    const start = new Date(today);
    start.setFullYear(start.getFullYear() - 1);
    return {
      fechaInicial: this.toIsoDate(start),
      fechaFinal: this.toIsoDate(today),
    };
  }

  private toIsoDate(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  /** Colores chip por estado (ej: confirmado, despachado, cancelado). */
  estadoChipClass(estado: string): string {
    const e = (estado || "").toLowerCase();
    if (e.includes("cancel") || e.includes("rechaz")) {
      return "is-danger";
    }
    if (e.includes("despach") || e.includes("entreg")) {
      return "is-success";
    }
    if (e.includes("confirm") || e.includes("prepar")) {
      return "is-info";
    }
    return "is-neutral";
  }

  onHoverStar(score: number): void {
    this.ratingHover = score;
  }

  onLeaveStars(): void {
    this.ratingHover = 0;
  }

  onRate(score: number): void {
    if (!this.phoneHash) {
      return;
    }
    this.ratingScore = score;
    this.inbox.rateContact(this.phoneHash, score, this.lineId).subscribe({
      next: () => {
        // Actualiza el ratingDraft local para que la UI sea consistente al
        // colapsar/expandir la sección.
        if (this.profile) {
          this.profile = {
            ...this.profile,
            ratingDraft: { score, updatedAt: new Date().toISOString() },
          };
        }
      },
      error: () => undefined,
    });
  }

  trackByOrder(_: number, order: Order): string {
    return order.orderId;
  }

  /** Ticket 1664: el asesor movió la oportunidad de etapa desde el chat. */
  alCambiarEtapa(etapa: string): void {
    if (this.profile?.lead) this.profile = { ...this.profile, lead: { ...this.profile.lead, stage: etapa } as any };
  }

  /** Ticket 1664: nació la oportunidad sobre la ficha del cliente. */
  alCrearOportunidad(leadId: string, etapa: string): void {
    if (!this.profile) return;
    this.profile = {
      ...this.profile,
      lead: { id: leadId, leadId, name: this.profile.clienteNombre || this.profile.profileName || "", stage: etapa } as any,
    };
  }

  /** Guarda el contacto WhatsApp como un nuevo Lead en el CRM de Katuq. */
  saveToCrm(): void {
    if (!this.profile || this.savingToCrm) return;
    this.savingToCrm = true;

    // El front solo conoce el número enmascarado: quitarle los asteriscos inventaba un teléfono que no existe
    // («+5734567»). El teléfono real lo pone el servidor desde el chat; aquí nunca se manda uno.
    const masked = this.profile.phoneMasked || "";
    // Construir un nombre razonable.
    const name =
      this.profile.clienteNombre ||
      this.profile.profileName ||
      `Contacto WhatsApp ${masked}`.trim();

    let email = "";
    try {
      email = JSON.parse(localStorage.getItem("user") || "{}").email || "";
    } catch {}

    const body = {
      name,
      phone: null,
      phoneNormalized: null,
      source: "whatsapp_inbox",
      sourceDetail: "Capturado desde el visor de Conversaciones WhatsApp",
      profileName: this.profile.profileName || null,
      ratingScore: this.ratingScore || null,
      whatsappPhoneHash: this.profile.phoneHash,
    };

    this.inbox.guardarLeadEnCrm(this.profile.phoneHash, this.lineId, body).subscribe({
      next: (resp: any) => {
        this.savingToCrm = false;
        const leadId =
          resp?.data?.id || resp?.data?.leadId || resp?.id || "new-lead";
        this.toastr.success(
          this.translate.instant('notificaciones.whatsapp.contact.savedToCrm'),
          this.translate.instant('notificaciones.whatsapp.contact.savedToCrmTitle'),
        );
        // Reflejar el cambio localmente: ahora el panel debe mostrar "Lead".
        if (this.profile) {
          this.profile = {
            ...this.profile,
            lead: {
              leadId,
              name,
              stage: resp?.data?.stage || "Nuevo",
              ownerName: resp?.data?.ownerName || email || this.translate.instant('notificaciones.whatsapp.contact.unassigned'),
              ownerEmail: resp?.data?.ownerEmail || email || "",
              score: this.ratingScore || undefined,
            } as any,
          };
        }
      },
      error: (err: any) => {
        this.savingToCrm = false;
        // Los 403 ya los avisa el interceptor; el resto, en palabras del comercio (nunca el código del servidor).
        if (err?.status === 403) return;
        this.toastr.error(
          this.translate.instant('notificaciones.whatsapp.contact.saveLeadError'),
          this.translate.instant('notificaciones.whatsapp.contact.saveToCrm'),
        );
      },
    });
  }

  /**
   * Ticket 1664: guarda las etiquetas de contacto que el asesor marcó en la ficha. El servidor resuelve la ficha
   * del cliente y devuelve las que quedaron; se pintan sin recargar el perfil. Una respuesta de otro chat se ignora.
   */
  guardarEtiquetasCliente(etiquetas: string[]): void {
    if (!this.phoneHash || !this.profile?.clienteId || this.guardandoEtiquetas) return;
    const hash = this.phoneHash;
    const lineId = this.lineId;
    this.guardandoEtiquetas = true;
    this.errorEtiquetas = "";
    this.inbox.setEtiquetasCliente(hash, etiquetas, lineId).subscribe({
      next: (guardadas) => {
        if (this.phoneHash !== hash || this.lineId !== lineId) return;
        this.guardandoEtiquetas = false;
        if (this.profile) this.profile = { ...this.profile, etiquetas: guardadas };
      },
      error: (err) => {
        if (this.phoneHash !== hash || this.lineId !== lineId) return;
        this.guardandoEtiquetas = false;
        this.errorEtiquetas = this.translate.instant(claveErrorEtiquetasCliente(err));
      },
    });
  }

  private loadAll(): void {
    this.guardandoEtiquetas = false;
    this.errorEtiquetas = "";
    if (!this.phoneHash) {
      this.profile = null;
      this.orders = [];
      this.ratingScore = 0;
      return;
    }
    this.loading = true;
    const hash = this.phoneHash;
    const lineId = this.lineId;
    forkJoin([
      this.inbox.getContactProfile(hash, lineId),
      this.inbox.getContactOrders(hash, lineId),
    ]).subscribe({
      next: ([profile, orders]) => {
        if (this.phoneHash !== hash || this.lineId !== lineId) return;
        this.profile = profile;
        this.orders = orders;
        this.ratingScore =
          profile.lead?.score ?? profile.ratingDraft?.score ?? 0;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }
}
