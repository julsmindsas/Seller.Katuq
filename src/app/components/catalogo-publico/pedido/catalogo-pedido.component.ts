import { Component, Input, OnDestroy, OnInit } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { environment } from "src/environments/environment";
import { CatalogoPublicoService, CategoriaV3, CiudadV3, EstadoPedidoV3, InfoCatalogoV3, ResultadoPedidoV3, TarjetaV3, TotalesV3 } from "../catalogo-publico.service";

interface LineaV3 { producto: TarjetaV3; cantidad: number; }
type Vista = "catalogo" | "carrito" | "checkout" | "listo";

const HORAS_CARRITO = 72;
const PASOS = ["Cliente", "Productos", "Envío y facturación", "Resumen y pago"];

/**
 * KCAT-E2 / E6 · Catálogo por link que RECIBE PEDIDOS (resultado «pedido»).
 *
 * El navegador solo manda ids, cantidades, ciudad y los datos del comprador: precios, IVA, domicilio, existencias y el
 * pedido mínimo los calcula el servidor (`/cart/validate`, `/checkout`). El carrito vive en localStorage 72 h y se
 * revalida contra el servidor cada vez que cambia. Sin consentimiento no se manda nada a terceros: solo eventos propios
 * sin datos personales.
 */
@Component({
  selector: "app-catalogo-pedido",
  templateUrl: "./catalogo-pedido.component.html",
  styleUrls: ["./catalogo-pedido.component.scss"],
})
export class CatalogoPedidoComponent implements OnInit, OnDestroy {
  @Input() token = "";
  @Input() info!: InfoCatalogoV3;

  vista: Vista = "catalogo";
  readonly pasos = PASOS;
  paso = 1;

  // Catálogo
  productos: TarjetaV3[] = [];
  total = 0;
  pagina = 1;
  porPagina = 24;
  cargando = true;
  error = "";
  q = "";
  categoria = "";
  orden = "destacado";
  soloStock = false;
  exposicion = "";
  categorias: CategoriaV3[] = [];
  favoritos = new Set<string>();
  soloFavoritos = false;
  sinIva = false;

  // Carrito
  lineas: LineaV3[] = [];
  totales: TotalesV3 | null = null;
  avisos: { tipo: string; mensaje: string; productoId?: string }[] = [];
  validando = false;

  // Checkout
  nombre = ""; telefono = ""; email = ""; documento = "";
  modoEntrega: "domicilio" | "recoge" = "domicilio";
  ciudades: CiudadV3[] = [];
  ciudadSel = "";
  direccion = ""; barrio = ""; notas = ""; regalo = false; mensajeRegalo = "";
  medioId = ""; metodo: "online" | "offline" | "whatsapp" = "offline";
  enviando = false; errorEnvio = ""; duplicado = false;

  // Resultado
  resultado: ResultadoPedidoV3 | null = null;
  estadoPedido: EstadoPedidoV3 | null = null;
  ultimoPedido: { nro: string; token: string } | null = null;
  ultimaCompra: { id: string; cantidad: number }[] = [];
  aviso = "";

  private sesion = "";
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private buscar: ReturnType<typeof setTimeout> | null = null;
  private utm: Record<string, string> = {};
  /** KCAT-E2.12: link por comercial (`?v=correo`); el servidor lo valida contra los usuarios de la empresa. */
  private vendedor = "";

  constructor(private service: CatalogoPublicoService) {}

  // ── Ciclo de vida ──────────────────────────────────────────────────────────

  ngOnInit(): void {
    this.sesion = this.leerLS<string>("sesion") || this.nuevaSesion();
    this.guardarLS("sesion", this.sesion);
    const params = new URLSearchParams(window.location.search);
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach((k) => { const v = params.get(k); if (v) this.utm[k] = v.slice(0, 80); });
    this.vendedor = (params.get("v") || "").slice(0, 150);
    this.favoritos = new Set(this.leerLS<string[]>("fav") || []);
    const c = this.leerLS<{ nombre: string; telefono: string; email: string; documento: string }>("cliente");
    if (c) { this.nombre = c.nombre || ""; this.telefono = c.telefono || ""; this.email = c.email || ""; this.documento = c.documento || ""; }
    this.ultimoPedido = this.leerLS("pedido");
    this.ultimaCompra = this.leerLS<{ id: string; cantidad: number }[]>("ultimaCompra") || [];
    this.medioId = this.info.medios[0]?.paymentMethodId || "";
    this.metodoDeMedio();
    if (!this.info.entrega.domicilio) this.modoEntrega = "recoge";
    this.service.categoriasV3(this.token).subscribe({ next: (r) => (this.categorias = r.data), error: () => undefined });
    this.service.coberturaV3(this.token).subscribe({ next: (r) => (this.ciudades = r.data.ciudades), error: () => undefined });
    this.cargarCarrito(params.get("c"));
    // Producto compartido por WhatsApp (?p=): la vitrina abre filtrada a ese producto; quitando la búsqueda vuelve todo.
    const pid = (params.get("p") || "").slice(0, 150);
    if (pid) {
      this.service.productoV3(this.token, pid).subscribe({ next: (r) => { this.q = r.data.titulo; this.cargarProductos(); }, error: () => this.cargarProductos() });
    } else {
      this.cargarProductos();
    }
    this.evento("catalog_view");
    if (this.ultimoPedido) this.refrescarEstado(this.ultimoPedido.nro, this.ultimoPedido.token);
  }

  ngOnDestroy(): void { if (this.temporizador) clearTimeout(this.temporizador); if (this.buscar) clearTimeout(this.buscar); }

  // ── Almacenamiento local (todo con el token del catálogo en la clave) ──────

  private clave(k: string): string { return `kcat-${this.token}-${k}`; }
  private leerLS<T>(k: string): T | null { try { const v = localStorage.getItem(this.clave(k)); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
  private guardarLS(k: string, v: unknown): void { try { localStorage.setItem(this.clave(k), JSON.stringify(v)); } catch { /* modo privado: sigue sin guardar */ } }
  private nuevaSesion(): string { return "s" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); }

  private evento(tipo: string, extra: Record<string, unknown> = {}): void {
    this.service.eventoV3(this.token, { tipo, sessionId: this.sesion, utm: this.utm, vendedor: this.vendedor || undefined, ...extra }).subscribe({ error: () => undefined });
  }

  // ── Catálogo ───────────────────────────────────────────────────────────────

  cargarProductos(): void {
    this.cargando = true; this.error = "";
    this.service.productosV3(this.token, { q: this.q.trim(), categoria: this.categoria, orden: this.orden, soloStock: this.soloStock ? "true" : "", exposicion: this.exposicion, pagina: this.pagina }).subscribe({
      next: (r) => { this.cargando = false; this.productos = r.data.productos; this.total = r.data.total; this.porPagina = r.data.porPagina; },
      error: () => { this.cargando = false; this.error = "No pudimos cargar los productos. Intenta de nuevo."; },
    });
  }

  filtrar(): void { this.pagina = 1; this.cargarProductos(); }
  buscarConRetraso(): void { if (this.buscar) clearTimeout(this.buscar); this.buscar = setTimeout(() => this.filtrar(), 350); }
  irAPagina(n: number): void { this.pagina = n; this.cargarProductos(); window.scrollTo({ top: 0, behavior: "smooth" }); }
  get paginas(): number { return Math.max(1, Math.ceil(this.total / this.porPagina)); }
  elegirCategoria(clave: string): void { this.categoria = this.categoria === clave ? "" : clave; this.filtrar(); }

  get visibles(): TarjetaV3[] { return this.soloFavoritos ? this.productos.filter((p) => this.favoritos.has(p.productoId)) : this.productos; }

  esFavorito(id: string): boolean { return this.favoritos.has(id); }
  /** Compartir un producto por WhatsApp: el enlace pasa por la página con su propia vista previa (título, precio, imagen). */
  compartirProducto(p: TarjetaV3): void {
    const enlace = `${String(environment.urlApi).replace(/\/$/, "")}/v1/catalogos/public/${encodeURIComponent(this.token)}/og?p=${encodeURIComponent(p.productoId)}`;
    const texto = `${p.titulo} — mira este producto: ${enlace}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }

  alternarFavorito(id: string): void {
    if (this.favoritos.has(id)) this.favoritos.delete(id); else this.favoritos.add(id);
    this.guardarLS("fav", [...this.favoritos]);
  }

  precioDe(p: TarjetaV3): number { return this.sinIva && p.precioSinIva ? p.precioSinIva : p.precioConIva; }
  get hayCuotas(): boolean { return this.productos.some((p) => !!p.cuota); }
  get mesesCuotas(): number { return this.productos.find((p) => !!p.cuota)?.cuota?.meses || 12; }
  get hayIva(): boolean { return this.productos.some((p) => !!p.precioSinIva); }

  // ── «Avísame cuando llegue» (E6.4) ─────────────────────────────────────────

  avisoDe: TarjetaV3 | null = null;
  avisoContacto = ""; avisoConsiente = false; avisoEnviando = false; avisoError = ""; avisoListo = "";
  private avisados = new Set<string>();

  abrirAviso(p: TarjetaV3): void { this.avisoDe = p; this.avisoContacto = ""; this.avisoConsiente = false; this.avisoError = ""; this.avisoListo = ""; }
  cerrarAviso(): void { this.avisoDe = null; }
  yaAvisado(id: string): boolean { return this.avisados.has(id); }
  get avisoValido(): boolean {
    const c = this.avisoContacto.trim();
    return this.avisoConsiente && (/^\S+@\S+\.\S+$/.test(c) || /^\+?\d[\d\s-]{6,16}$/.test(c));
  }
  enviarAviso(): void {
    if (!this.avisoDe || !this.avisoValido || this.avisoEnviando) return;
    const id = this.avisoDe.productoId;
    this.avisoEnviando = true; this.avisoError = "";
    this.service.avisameV3(this.token, { productoId: id, contacto: this.avisoContacto.trim(), consentimiento: this.avisoConsiente, sessionId: this.sesion }).subscribe({
      next: () => { this.avisoEnviando = false; this.avisados.add(id); this.avisoListo = "Listo. Te avisaremos apenas vuelva a haber."; this.avisoDe = null; this.aviso = this.avisoListo; },
      error: (e: HttpErrorResponse) => {
        this.avisoEnviando = false;
        this.avisoError = e.status === 429 ? "Hiciste muchos intentos. Espera unos minutos." : e.status === 409 ? "Este producto ya está disponible: puedes pedirlo ahora." : (e.error?.message || "No pudimos guardar tu aviso. Intenta de nuevo.");
        if (e.status === 409) { this.avisoDe = null; this.cargarProductos(); }
      },
    });
  }

  // ── Carrito ────────────────────────────────────────────────────────────────

  private cargarCarrito(compartido: string | null): void {
    const g = this.leerLS<{ lineas: { id: string; cantidad: number }[]; ts: number }>("carrito");
    let items: { id: string; cantidad: number }[] = [];
    if (g && Date.now() - g.ts < HORAS_CARRITO * 3600 * 1000) items = g.lineas;
    if (compartido) {
      // E6.1 · carrito por link: «?c=id:cantidad,id:cantidad». Solo se leen ids y cantidades; el servidor valida todo.
      items = compartido.split(",").slice(0, 40).map((x) => { const [id, c] = x.split(":"); return { id: (id || "").slice(0, 150), cantidad: Math.max(1, Math.min(9999, parseInt(c, 10) || 1)) }; }).filter((x) => /^[A-Za-z0-9_-]+$/.test(x.id));
    }
    items.forEach((it) => this.service.productoV3(this.token, it.id).subscribe({
      next: (r) => { this.lineas.push({ producto: r.data, cantidad: it.cantidad }); this.cambioCarrito(false); },
      error: () => undefined,
    }));
  }

  private persistir(): void { this.guardarLS("carrito", { lineas: this.lineas.map((l) => ({ id: l.producto.productoId, cantidad: l.cantidad })), ts: Date.now() }); }

  cantidadEn(id: string): number { return this.lineas.find((l) => l.producto.productoId === id)?.cantidad || 0; }
  get unidades(): number { return this.lineas.reduce((a, l) => a + l.cantidad, 0); }

  // E6.6: cantidad mínima y múltiplos de empaque. El servidor las revalida; aquí solo se ayuda con el contador.
  pasoDe(p: TarjetaV3): number { return p.multiplo && p.multiplo > 1 ? p.multiplo : 1; }
  minimoDe(p: TarjetaV3): number { return p.minimo && p.minimo > 1 ? p.minimo : this.pasoDe(p); }
  ajustar(p: TarjetaV3, n: number): number { const m = this.pasoDe(p); return Math.min(9999, Math.ceil(Math.max(n, this.minimoDe(p)) / m) * m); }
  /** «Mínimo 6 · de 6 en 6» (vacío si el producto se vende de a una). */
  reglaDe(p: TarjetaV3): string {
    const partes: string[] = [];
    if (p.minimo && p.minimo > 1) partes.push(`Mínimo ${p.minimo}`);
    if (p.multiplo && p.multiplo > 1) partes.push(`de ${p.multiplo} en ${p.multiplo}`);
    return partes.join(' · ');
  }
  /** Precio por unidad de la línea tal como lo calculó el servidor (incluye el precio por volumen); antes del cálculo, el de la tarjeta. */
  precioLinea(l: LineaV3): number {
    const f = this.totales?.lineas.find((x) => x.productoId === l.producto.productoId);
    return f ? f.precioUnitarioConIva : l.producto.precioConIva;
  }
  subtotalLinea(l: LineaV3): number {
    const f = this.totales?.lineas.find((x) => x.productoId === l.producto.productoId);
    return f ? f.subtotalConIva : l.producto.precioConIva * l.cantidad;
  }
  conPrecioPorVolumen(l: LineaV3): boolean { return this.precioLinea(l) < l.producto.precioConIva - 0.5; }

  agregar(p: TarjetaV3, n = 0): void {
    const l = this.lineas.find((x) => x.producto.productoId === p.productoId);
    const sumar = n > 0 ? n : this.pasoDe(p);
    if (l) l.cantidad = this.ajustar(p, l.cantidad + sumar); else this.lineas.push({ producto: p, cantidad: this.ajustar(p, n > 0 ? n : this.minimoDe(p)) });
    this.evento("add_to_cart", { productoId: p.productoId, cantidad: sumar });
    this.aviso = `Agregaste «${p.titulo}»`;
    this.cambioCarrito();
  }

  cambiar(l: LineaV3, delta: number): void {
    const nueva = l.cantidad + delta * this.pasoDe(l.producto);
    l.cantidad = nueva < this.minimoDe(l.producto) ? 0 : this.ajustar(l.producto, nueva);
    if (l.cantidad === 0) this.lineas = this.lineas.filter((x) => x !== l);
    this.cambioCarrito();
  }

  fijar(l: LineaV3, valor: string): void {
    const n = parseInt(valor, 10);
    l.cantidad = this.ajustar(l.producto, Number.isFinite(n) && n > 0 ? n : 1);
    this.cambioCarrito();
  }

  vaciar(): void { this.lineas = []; this.totales = null; this.avisos = []; this.persistir(); }

  private cambioCarrito(persistir = true): void { if (persistir) this.persistir(); this.revalidar(); }

  private get ciudadElegida(): CiudadV3 | undefined { return this.ciudades.find((c) => `${c.cityId}|${c.city}` === this.ciudadSel); }

  revalidar(): void {
    if (!this.lineas.length) { this.totales = null; this.avisos = []; return; }
    this.validando = true;
    const c = this.ciudadElegida;
    this.service.validarCarritoV3(this.token, {
      items: this.lineas.map((l) => ({ productoId: l.producto.productoId, cantidad: l.cantidad })),
      deliveryMode: this.modoEntrega,
      ciudad: c ? { cityId: c.cityId, city: c.city, department: c.department } : undefined,
    }).subscribe({
      next: (r) => {
        this.validando = false; this.totales = r.data.totales; this.avisos = r.data.avisos;
        // E6.6: si el servidor corrige una cantidad (mínimo o empaque), se aplica la sugerida y se vuelve a calcular.
        const ajustes = r.data.avisos.filter((a) => a.tipo === "cantidad" && a.sugerida && a.productoId);
        if (ajustes.length) {
          ajustes.forEach((a) => { const l = this.lineas.find((x) => x.producto.productoId === a.productoId); if (l) l.cantidad = a.sugerida as number; });
          this.persistir(); this.revalidar();
        }
      },
      error: (e: HttpErrorResponse) => {
        this.validando = false;
        if (e.status === 409 && e.error?.productoId) { this.lineas = this.lineas.filter((l) => l.producto.productoId !== e.error.productoId); this.persistir(); this.revalidar(); }
        else this.avisos = [{ tipo: "error", mensaje: e.error?.message || "No pudimos calcular el total." }];
      },
    });
  }

  copiarCarrito(): void {
    const c = this.lineas.map((l) => `${l.producto.productoId}:${l.cantidad}`).join(",");
    const url = `${window.location.origin}${window.location.pathname}?c=${encodeURIComponent(c)}`;
    (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => (this.aviso = "Copiamos el link de tu carrito."), () => (this.aviso = url));
  }

  repetirUltimaCompra(): void {
    this.ultimaCompra.forEach((it) => this.service.productoV3(this.token, it.id).subscribe({
      next: (r) => { const l = this.lineas.find((x) => x.producto.productoId === it.id); if (l) l.cantidad += it.cantidad; else this.lineas.push({ producto: r.data, cantidad: it.cantidad }); this.cambioCarrito(); },
      error: () => (this.aviso = "Algún producto de tu pedido anterior ya no está disponible."),
    }));
    this.vista = "carrito";
  }

  // ── Checkout ───────────────────────────────────────────────────────────────

  irACheckout(): void {
    if (!this.lineas.length) return;
    this.vista = "checkout"; this.paso = 1; this.errorEnvio = "";
    this.evento("checkout_start");
    window.scrollTo({ top: 0 });
  }

  get esModoOnline(): boolean { return this.info.medios.find((m) => m.paymentMethodId === this.medioId)?.tipo === "online"; }
  get medio(): { paymentMethodId: string; nombre: string; tipo: string; instrucciones?: string } | undefined { return this.info.medios.find((m) => m.paymentMethodId === this.medioId); }

  metodoDeMedio(): void { this.metodo = this.esModoOnline ? "online" : "offline"; }

  cambiarEntrega(m: "domicilio" | "recoge"): void { this.modoEntrega = m; this.revalidar(); }

  get paso1Valido(): boolean { return this.nombre.trim().length >= 2 && /^\+?\d[\d\s-]{6,14}$/.test(this.telefono.trim()) && /^\S+@\S+\.\S+$/.test(this.email.trim()); }
  get paso2Valido(): boolean { return !!this.totales && this.avisos.every((a) => a.tipo !== "stock") && this.totales.pedidoMinimo.cumple; }
  get paso3Valido(): boolean { return this.modoEntrega === "recoge" || (!!this.ciudadElegida && this.direccion.trim().length >= 6); }

  siguiente(): void {
    if (this.paso === 1 && !this.paso1Valido) { this.errorEnvio = "Revisa tu nombre, celular y correo."; return; }
    if (this.paso === 2 && !this.paso2Valido) { this.errorEnvio = this.totales && !this.totales.pedidoMinimo.cumple ? `El pedido mínimo es ${this.moneda(this.totales.pedidoMinimo.requerido)}.` : "Revisa las existencias de tu carrito."; return; }
    if (this.paso === 3 && !this.paso3Valido) { this.errorEnvio = "Elige tu ciudad y escribe la dirección."; return; }
    this.errorEnvio = ""; this.paso = Math.min(4, this.paso + 1);
    if (this.paso === 4) this.revalidar();
  }
  atras(): void { this.errorEnvio = ""; if (this.paso === 1) this.vista = "carrito"; else this.paso -= 1; }

  moneda(n: number): string { return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n || 0); }

  confirmar(confirmarDuplicado = false): void {
    if (this.enviando) return;
    this.enviando = true; this.errorEnvio = ""; this.duplicado = false;
    const c = this.ciudadElegida;
    const notas = [this.notas.trim(), this.regalo && this.mensajeRegalo.trim() ? `Mensaje de regalo: ${this.mensajeRegalo.trim()}` : ""].filter(Boolean).join(" · ");
    this.guardarLS("cliente", { nombre: this.nombre, telefono: this.telefono, email: this.email, documento: this.documento });
    this.service.checkoutV3(this.token, {
      items: this.lineas.map((l) => ({ productoId: l.producto.productoId, cantidad: l.cantidad })),
      cliente: { nombre: this.nombre.trim(), telefono: this.telefono.trim(), email: this.email.trim(), documento: this.documento.trim() },
      entrega: { modo: this.modoEntrega, ciudad: c ? { cityId: c.cityId, city: c.city, department: c.department } : undefined, direccion: this.direccion.trim(), barrio: this.barrio.trim(), notas },
      paymentMethodId: this.medioId, checkoutMethod: this.metodo, utm: this.utm, vendedor: this.vendedor || undefined, sessionId: this.sesion, confirmarDuplicado,
      urlRetorno: window.location.href.split("?")[0].replace("http://", "https://"),
    }).subscribe({
      next: (r) => {
        this.enviando = false; this.resultado = r.data;
        this.ultimaCompra = this.lineas.map((l) => ({ id: l.producto.productoId, cantidad: l.cantidad })); this.guardarLS("ultimaCompra", this.ultimaCompra);
        this.ultimoPedido = { nro: r.data.nroPedido, token: r.data.trackingToken }; this.guardarLS("pedido", this.ultimoPedido);
        this.vaciar(); this.vista = "listo"; window.scrollTo({ top: 0 });
        this.refrescarEstado(r.data.nroPedido, r.data.trackingToken);
        if (r.data.pago?.url) window.location.href = r.data.pago.url;
        else if (r.data.whatsappUrl) window.open(r.data.whatsappUrl, "_blank", "noopener");
      },
      error: (e: HttpErrorResponse) => {
        this.enviando = false;
        if (e.status === 409 && e.error?.codigo === "POSIBLE_DUPLICADO") { this.duplicado = true; this.errorEnvio = e.error.message; return; }
        this.errorEnvio = e.status === 429 ? "Hiciste muchos intentos. Espera unos minutos." : (e.error?.message || "No pudimos crear tu pedido. Intenta de nuevo.");
        if (e.status === 410) this.errorEnvio = "Este catálogo ya no está disponible.";
        if (e.error?.codigo === "SIN_EXISTENCIAS" || e.error?.codigo === "PEDIDO_MINIMO") { this.paso = 2; this.revalidar(); }
      },
    });
  }

  // ── Seguimiento del pedido ─────────────────────────────────────────────────

  refrescarEstado(nro: string, token: string): void {
    this.service.pedidoV3(this.token, nro, token).subscribe({
      next: (r) => {
        this.estadoPedido = r.data;
        if (this.temporizador) clearTimeout(this.temporizador);
        if (r.data.estadoPago === "PENDIENTE" && this.vista === "listo") this.temporizador = setTimeout(() => this.refrescarEstado(nro, token), 20000);
      },
      error: () => { this.estadoPedido = null; },
    });
  }

  // E6.8: comprobante de transferencia
  subiendoComprobante = false;
  errorComprobante = "";
  alElegirComprobante(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const f = input.files && input.files[0];
    input.value = "";
    if (!f || !this.ultimoPedido) return;
    this.errorComprobante = "";
    if (f.size > 3 * 1024 * 1024) { this.errorComprobante = "El archivo pesa más de 3 MB. Toma la foto de nuevo o envía un PDF más liviano."; return; }
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { this.errorComprobante = "Solo se aceptan fotos (JPG, PNG, WEBP) o PDF."; return; }
    const lector = new FileReader();
    lector.onload = () => {
      this.subiendoComprobante = true;
      const { nro, token } = this.ultimoPedido as { nro: string; token: string };
      this.service.subirComprobanteV3(this.token, nro, token, { nombre: f.name, base64: String(lector.result) }).subscribe({
        next: () => { this.subiendoComprobante = false; this.aviso = "Recibimos tu comprobante. El comercio lo revisará."; this.refrescarEstado(nro, token); },
        error: (e) => { this.subiendoComprobante = false; this.errorComprobante = e.status === 429 ? "Ya enviaste varios comprobantes. Escríbele al comercio." : (e.error?.message || "No pudimos enviar el comprobante. Intenta de nuevo."); },
      });
    };
    lector.readAsDataURL(f);
  }

  verMiPedido(): void { if (!this.ultimoPedido) return; this.vista = "listo"; this.resultado = null; this.refrescarEstado(this.ultimoPedido.nro, this.ultimoPedido.token); }
  volverAlCatalogo(): void { this.vista = "catalogo"; window.scrollTo({ top: 0 }); }

  contactoWhatsapp(): string { return this.info.whatsapp ? `https://wa.me/${this.info.whatsapp}` : ""; }
  etiquetaEstado(e: string): string { return e === "PRE-APROBADO" ? "Pre-aprobado" : e === "RECHAZADO" ? "Rechazado" : "Pendiente de aprobación"; }
}
