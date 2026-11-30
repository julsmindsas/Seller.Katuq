import { Injectable } from "@angular/core";
import { Router } from "@angular/router";
import Swal from "sweetalert2";
import { CartSingletonService } from "src/app/shared/services/ventas/cart.singleton.service";
import { BodegaService } from "src/app/shared/services/bodegas/bodega.service";
import { LeadToSalesService } from "../crm/services/lead-to-sales.service";
import { Cotizacion } from "./modelo/cotizacion";
import { buscarMunicipio, MUNICIPIOS_COLOMBIA, MunicipioDane } from "src/app/shared/data/colombia-dane-codes";

/**
 * Conversión de una cotización a pedido (spec 008.2).
 *
 * NO crea el pedido: hidrata el carrito de la venta asistida con el cliente y las
 * líneas de la cotización (preservando configuración y overrides de precio/IVA),
 * pide bodega + ciudad en un mini-modal y navega a `crear-ventas`. Allí, al cargar
 * el cliente, `crear-ventas` setea bodega/ciudad y salta directo al paso del
 * carrito (ver `aplicarContextoConversionSiAplica`). El pedido se crea por el flujo
 * normal; el sellado de "convertida" ocurre después (→ marcarConvertida).
 */
@Injectable({ providedIn: "root" })
export class CotizacionConvertService {
  /** Ticket 1659: `{ documento, cd }` del cliente de la cotización que se está convirtiendo. */
  static readonly FICHA_CLIENTE_KEY = "cotizacionFichaCliente";

  constructor(
    private cartService: CartSingletonService,
    private bodegaService: BodegaService,
    private router: Router,
    private leadToSales: LeadToSalesService
  ) {}

  /** True si la cotización puede convertirse (aceptada y no convertida aún). */
  puedeConvertir(cot: Cotizacion | null | undefined): boolean {
    if (!cot) return false;
    return cot.estadoCotizacion === "aceptada" && !cot.convertidaAPedido;
  }

  /**
   * Inicia la conversión: valida, pide bodega+ciudad, carga cliente + líneas y
   * navega a la venta asistida. Resuelve true si navegó, false si se canceló.
   */
  async iniciar(cot: Cotizacion): Promise<boolean> {
    if (!this.puedeConvertir(cot)) {
      Swal.fire("No disponible", "Solo se pueden convertir cotizaciones aceptadas.", "info");
      return false;
    }
    if (!cot.cliente) {
      Swal.fire("Falta cliente", "La cotización no tiene cliente asignado.", "warning");
      return false;
    }
    const items = Array.isArray(cot.items) ? cot.items : [];
    if (items.length === 0) {
      Swal.fire("Sin productos", "La cotización no tiene productos.", "warning");
      return false;
    }

    // Cargar bodegas (canal Venta Asistida) y ciudades de la empresa.
    let bodegas: any[] = [];
    try {
      bodegas = (await this.bodegaService.getBodegasByChannelName("Venta Asistida").toPromise()) || [];
    } catch {
      bodegas = [];
    }
    if (!bodegas.length) {
      Swal.fire("Sin bodegas", "No hay bodegas asociadas al canal Venta Asistida.", "warning");
      return false;
    }

    let ciudades: Array<{ value: string; label: string }> = [];
    try {
      const cc = JSON.parse(localStorage.getItem("currentCompany") || "{}");
      ciudades = (cc?.ciudadess?.ciudadesEntrega as any[]) || [];
    } catch {
      ciudades = [];
    }

    // Pre-seleccionar la ciudad del cliente si coincide con alguna de entrega.
    const ciudadCliente = (cot.cliente as any)?.ciudad || "";
    const ciudadPre = ciudades.find(
      (c) => c.value === ciudadCliente || c.label === ciudadCliente
    )?.value || "";

    const carritoActivo = this.cartService.productInCart.value || [];
    const avisoCarrito = carritoActivo.length > 0
      ? `<div style="margin-bottom:10px;color:#b54708;font-size:13px">⚠️ Hay ${carritoActivo.length} producto(s) en un carrito en curso; se reemplazarán.</div>`
      : "";

    const optsBodega = bodegas
      .map((b) => `<option value="${b.idBodega}">${this.escape(b.nombre)}</option>`)
      .join("");
    // Ticket 1031 (ALMACEN BOMBAS): si la empresa no tiene ciudades de entrega
    // configuradas, el select quedaba con "(sin ciudades configuradas)" y la
    // conversión no se podía terminar. En ese caso se ofrece el buscador del
    // catálogo DANE, que es lo mismo que ya hace la venta asistida.
    // Ticket 1422 (OH MY STORE): con ciudades configuradas tampoco se podía
    // escoger un municipio fuera de la lista. Como en la venta asistida (selector
    // «DANE»), la lista trae «Otra ciudad del país» y abre el buscador.
    const usarBuscadorDane = ciudades.length === 0;
    const OTRA_CIUDAD = "__dane__";
    const optsCiudad = ciudades
      .map((c) => `<option value="${this.escape(c.value)}" ${c.value === ciudadPre ? "selected" : ""}>${this.escape(c.label)}</option>`)
      .join("");

    const buscadorDane = `<input id="conv-ciudad-dane" class="swal2-input" style="width:100%;margin:${usarBuscadorDane ? "0" : "8px 0 0"}"
                list="conv-ciudad-lista" autocomplete="off"
                placeholder="Escriba el municipio, por ejemplo Rionegro" />
         <datalist id="conv-ciudad-lista"></datalist>`;
    const campoCiudad = usarBuscadorDane
      ? `${buscadorDane}
         <small style="display:block;margin-top:6px;color:#6b6785">
           Su empresa no tiene ciudades de entrega configuradas, así que puede
           escoger cualquier municipio del país.
         </small>`
      : `<select id="conv-ciudad" class="swal2-input" style="width:100%;margin:0">
           <option value="">Seleccionar…</option>${optsCiudad}
           <option value="${OTRA_CIUDAD}">Otra ciudad del país (buscar)…</option>
         </select>
         <div id="conv-ciudad-otra" style="display:none">${buscadorDane}</div>`;

    const result = await Swal.fire({
      title: "Convertir a pedido",
      html:
        avisoCarrito +
        `<div style="text-align:left;font-size:14px">
           <label style="font-weight:600;display:block;margin:6px 0 2px">Bodega</label>
           <select id="conv-bodega" class="swal2-input" style="width:100%;margin:0 0 10px">
             <option value="">Seleccionar…</option>${optsBodega}
           </select>
           <label style="font-weight:600;display:block;margin:6px 0 2px">Ciudad de entrega</label>
           ${campoCiudad}
         </div>`,
      showCancelButton: true,
      confirmButtonText: "Continuar",
      cancelButtonText: "Cancelar",
      focusConfirm: false,
      didOpen: () => {
        // El catálogo DANE es local: se filtra en el momento, sin pedirle nada
        // al servidor. Dos letras es el mínimo que acepta la búsqueda.
        const input = document.getElementById("conv-ciudad-dane") as HTMLInputElement;
        const lista = document.getElementById("conv-ciudad-lista") as HTMLDataListElement;
        if (!input || !lista) return;
        if (!usarBuscadorDane) {
          const select = document.getElementById("conv-ciudad") as HTMLSelectElement;
          const caja = document.getElementById("conv-ciudad-otra") as HTMLElement;
          select?.addEventListener("change", () => {
            const otra = select.value === OTRA_CIUDAD;
            if (caja) caja.style.display = otra ? "block" : "none";
            if (otra) input.focus();
          });
        } else if (ciudadCliente) {
          input.value = ciudadCliente;
        }
        const pintar = () => {
          const texto = (input.value || "").trim();
          if (texto.length < 2) {
            lista.innerHTML = "";
            return;
          }
          lista.innerHTML = buscarMunicipio(texto)
            .slice(0, 20)
            .map((m) => `<option value="${this.escape(m.nombre + ", " + m.departamento)}"></option>`)
            .join("");
        };
        input.addEventListener("input", pintar);
        pintar();
      },
      preConfirm: () => {
        const bodegaId = (document.getElementById("conv-bodega") as HTMLSelectElement)?.value || "";
        const elegida = usarBuscadorDane
          ? OTRA_CIUDAD
          : (document.getElementById("conv-ciudad") as HTMLSelectElement)?.value || "";
        const textoDane = ((document.getElementById("conv-ciudad-dane") as HTMLInputElement)?.value || "").trim();
        if (!bodegaId) {
          Swal.showValidationMessage("Selecciona una bodega");
          return false;
        }
        if (elegida !== OTRA_CIUDAD) {
          if (!elegida) {
            Swal.showValidationMessage("Selecciona una ciudad");
            return false;
          }
          return { bodegaId, ciudad: elegida, ciudadDane: null };
        }
        if (!textoDane) {
          Swal.showValidationMessage("Escriba la ciudad de entrega");
          return false;
        }
        const municipio = this.municipioDe(textoDane);
        // Sin la bandera de ciudades (ticket 1031) se sigue aceptando el texto.
        if (!municipio && !usarBuscadorDane) {
          Swal.showValidationMessage("Escoja el municipio de la lista");
          return false;
        }
        return { bodegaId, ciudad: municipio ? municipio.nombre : textoDane, ciudadDane: municipio };
      },
    });

    if (!result.isConfirmed || !result.value) return false;

    const { bodegaId, ciudad, ciudadDane } = result.value as { bodegaId: string; ciudad: string; ciudadDane: MunicipioDane | null };
    const bodega = bodegas.find((b) => b.idBodega === bodegaId);
    if (!bodega) {
      Swal.fire("Error", "Bodega no válida.", "error");
      return false;
    }

    // Líneas listas para el carrito (config/overrides intactos). NO se cargan al
    // CartSingletonService aquí: `crear-ventas.newPedido()` limpia el carrito al
    // iniciar (localStorage 'carrito' + clearCart), así que las llevamos en el
    // contexto y `crear-ventas` las carga DESPUÉS de esa limpieza.
    const itemsCtx = items.map((item) => {
      const cfg: any = item.configuracion || {};
      return {
        producto: item.producto,
        // El template del carrito lee configuracion.adiciones/preferencias.length sin
        // safe-navigation → garantizar que sean arrays (algunos ítems no los traen).
        configuracion: {
          ...cfg,
          producto: cfg.producto || item.producto,
          adiciones: Array.isArray(cfg.adiciones) ? cfg.adiciones : [],
          preferencias: Array.isArray(cfg.preferencias) ? cfg.preferencias : [],
          tarjetas: Array.isArray(cfg.tarjetas) ? cfg.tarjetas : [],
        },
        cantidad: item.cantidad || cfg.cantidad || 1,
        _precioManualOverride: item._precioManualOverride,
        _ivaManualOverride: item._ivaManualOverride,
        // openspec/changes/add-order-line-discount: el descuento por línea de la
        // cotización debe sobrevivir la conversión — antes se perdía en silencio
        // (el cliente aceptaba un precio con descuento y el pedido facturaba el
        // precio lleno). El vendedor sigue pudiendo editarlo en el carrito.
        descuentoLinea: item.descuentoLinea,
        // Ticket 1097: el combo llega al pedido como estaba en la cotización
        // (en una sola línea o abierto) y así sale en sus documentos.
        combo: item.combo,
      };
    });

    // El cliente DEBE existir en `clients` antes de navegar: crear-ventas lo
    // busca por documento y, si no lo encuentra, muestra "No encontrado" y
    // descarta este contexto en silencio (el carrito nunca cargaría).
    //
    // Cotizaciones nacidas del CRM (D-111) traen una COPIA de los datos del
    // lead, que aún no es cliente — cotizar no promueve. Aquí sí: el cliente
    // aceptó y vamos a pedir. Para cotizaciones normales el cliente ya existe y
    // esto es un no-op (asegurarCliente es idempotente).
    const documento = await this.leadToSales.asegurarCliente(cot.cliente);
    if (!documento) return false;

    // Cliente para la venta asistida (el checkout lo lee de sessionStorage).
    try {
      sessionStorage.setItem("cliente", JSON.stringify(cot.cliente));
      // Ticket 1659: la ficha del cliente de la cotización, para que crear-ventas desempate si hay
      // varias fichas con el mismo documento (igual que al retomar un borrador, ticket 1434).
      const cd = (cot.cliente as any)?.cd;
      if (typeof cd === "string" && cd) {
        sessionStorage.setItem(CotizacionConvertService.FICHA_CLIENTE_KEY, JSON.stringify({ documento: String(documento), cd }));
      }
    } catch { /* noop */ }

    // Contexto para que crear-ventas cargue el carrito, setee bodega/ciudad y salte
    // al paso del carrito. (newPedido NO borra estas claves de sessionStorage.)
    try {
      // Ticket 1597: el descuento global de la cotización también viaja al pedido.
      const descGlobal = Math.min(100, Math.max(0, Number(cot.descGlobal) || 0));
      sessionStorage.setItem("cotizacionVentaCtx", JSON.stringify({ bodega, ciudad, ciudadDane, items: itemsCtx, descGlobal }));
    } catch { /* noop */ }

    // Marcador para sellar la cotización cuando el pedido se cree.
    try {
      sessionStorage.setItem("cotizacionOrigen", JSON.stringify({ id: cot.id, nro: cot.nroCotizacion }));
    } catch { /* noop */ }

    this.router.navigate(["/ventas/crear-ventas"], { queryParams: { documento } });
    return true;
  }

  /**
   * El municipio DANE que corresponde a lo escrito: «Rionegro, Antioquia» (la
   * opción del buscador) o el nombre solo cuando no se repite en otro departamento.
   */
  private municipioDe(texto: string): MunicipioDane | null {
    const n = (v: string) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const buscado = n(texto);
    const exacto = MUNICIPIOS_COLOMBIA.find((m) => n(`${m.nombre}, ${m.departamento}`) === buscado);
    if (exacto) return exacto;
    const porNombre = MUNICIPIOS_COLOMBIA.filter((m) => n(m.nombre) === buscado);
    return porNombre.length === 1 ? porNombre[0] : null;
  }

  /** Escapa texto para insertar en el HTML del modal. */
  private escape(s: any): string {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
