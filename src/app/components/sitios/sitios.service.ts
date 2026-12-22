import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { BaseService } from "../../shared/services/base.service";
import { BloqueSitio, TemaSitio } from "../sitio-render/sitio-render.component";
import { AsesorTienda, FichaProducto } from "./editor/paneles/fichas/fichas-datos";
import { InfoCategoria } from "./editor/paneles/categorias/categorias-datos";

/**
 * Configuración de venta del sitio. Vive aparte de los bloques porque el
 * checkout es del sitio entero: la bodega que despacha y el costo del envío
 * valen igual para todo lo que se compre en esa página.
 */
export interface TiendaSitio {
  habilitada: boolean;
  /** Business code de la bodega ("BOD-001"), nunca el id de Firestore. */
  bodegaId: string;
  /**
   * "fijo": una tarifa pareja. "zonas": el costo sale del maestro de zonas de
   * cobro según la ciudad del comprador — el mismo que usa la venta asistida.
   */
  envio: { modo: "fijo" | "zonas"; costo: number; gratisDesde: number; texto: string };
  pagoEnLinea: boolean;
  contraEntrega: boolean;
  /** Formas de pago manuales del maestro (transferencia, Nequi...). */
  otrasFormasPago: { cd: string; nombre: string; instrucciones?: string; qr?: string }[];
  /**
   * D-517: pago a cuotas en el checkout. Apagados por omisión; además del interruptor, el
   * servidor exige la bandera del comercio y el proveedor conectado en Integraciones.
   */
  pagoCuotas?: { addi: boolean; sistecredito: boolean };
  /** Venta cruzada (afines + sugerencias del carrito). Encendida por defecto. */
  ventaCruzada?: boolean;
  /** Ticket 1231: pedir opinión también a pedidos de venta asistida, POS y WhatsApp. Apagado por defecto. */
  resenasOtrosCanales?: boolean;
  /** Ticket 1229: categorías que no van al catálogo de Google Shopping y Meta. */
  feedCategoriasExcluidas?: string[];
  /** Al agregar: abrir el cajón (true) o solo confirmar con un aviso (por defecto). */
  abrirCarritoAlAgregar?: boolean;
  /** Pedir la configuración (opciones, fecha de entrega, ocasión) antes de agregar al carrito. Apagado por defecto. */
  configuracionObligatoria?: boolean;
  /** Ticket 1254: landing sin menú ni pie completo, un solo objetivo. */
  modoConversion?: boolean;
  /** Ticket 1241: KAI, asesor de compra en la tienda. */
  asesorKai?: boolean;
  /** D-686: Opttia en el sitio. La llave solo existe si el comercio lo configuró. */
  opttia?: OpttiaDelSitio;
  /** Ticket 1225: cupo de pedidos por día, hora de corte (HH:mm) y días sin entregas (YYYY-MM-DD). */
  entregas?: { cupoDiario: number; horaCorte: string; diasBloqueados: string[] };
  /** Categorías del maestro que no salen en el sitio (menú, baldosas, pie, filtros). */
  categoriasOcultas?: string[];
  /** Ticket 1214: categorías de nombre interno que el comercio decidió mostrar (por defecto, ocultas). */
  categoriasMostradas?: string[];
  /** Ticket 1221: frases con condiciones de venta que el comercio confirmó que cumple. */
  promesasConfirmadas?: string[];
  minimoCompra: number;
  /** Ticket 1244: pedido mínimo de quien compra con su lista de precios. */
  minimoMayorista?: number;
  /** Ticket 1242: cuánto se encarga KAI de la web. */
  kai?: { autonomia: "sugerir" | "aprobar" | "automatico"; pausado: boolean; reporteSemanal: boolean };
  /** Ticket 1235: productos que se cotizan con un asesor en vez de ir al carrito. */
  cotizables?: { id: string; titulo: string }[];
  textoCotizar?: string;
  asesoresCotizacion?: string[];
  mensajeConfirmacion: string;

  /**
   * Recoger en tienda: puntos donde el comprador puede pasar por su pedido.
   * Sin puntos, el checkout ni siquiera muestra la opción.
   */
  /** D-691: cuenta del comprador — crear cuenta y pedir un tipo de cliente. Apagada si falta. */
  cuenta?: { registro: boolean; solicitud: boolean; tipos: { id: string; nombre: string }[] };
  retiroEnTienda?: {
    activo: boolean;
    texto: string;
    puntos: {
      id: string;
      nombre: string;
      direccion: string;
      ciudad: string;
      horario: string;
      telefono: string;
      /** Business code de la bodega que despacha ese punto. Vacío = la de la tienda. */
      bodegaId: string;
    }[];
  };

  /**
   * Cupones de descuento. La regla vive aquí, pero el descuento lo calcula
   * SIEMPRE el servidor: los códigos nunca bajan al navegador del comprador.
   */
  cupones?: CuponSitio[];
  /** Promociones que se aplican solas (D-315). Las calcula el servidor. */
  promociones?: PromocionSitio[];
  /** Los correos que la tienda le manda al comprador, personalizados (D-317). */
  correos?: CorreosTienda;
  /**
   * Diseño nuevo (PLAN-V2 T06, Tienda › Atención): horario y tiempo de respuesta reales del WhatsApp, para el botón
   * «Asesor» del encabezado. null la borra (el servidor conserva una clave que no llega).
   */
  atencion?: {
    horario?: { activo: boolean; dias: number[]; desde: string; hasta: string } | null;
    tiempoRespuesta?: string;
    fueraDeHorario?: string;
  } | null;
  /** Diseño nuevo (PLAN-V2 T08, Tienda › Fichas de producto): «Ideal para», datos, pasos y preguntas por producto. */
  fichas?: FichaProducto[];
  /** Diseño nuevo (PLAN-V2 T08): quién responde las preguntas y «Pregúntale al técnico». */
  asesores?: AsesorTienda[];
  /**
   * Diseño nuevo (tanda N2, Tienda › Nombres de categorías): el nombre curado de cada categoría del maestro (DISENO §3.0).
   * Lista vacía la borra (el servidor conserva una clave que no llega).
   */
  categoriasInfo?: InfoCategoria[];
  /**
   * Diseño nuevo (foto genérica, Tienda › Nombres de categorías): la foto que la página muestra en los productos sin foto
   * cuya categoría no tiene la suya. Una URL subida por el editor; "" la quita (el servidor conserva una clave que no llega).
   */
  fotoGenerica?: string;
}

/** Un correo de la tienda: si sale y qué dice. Vacío = el texto de siempre. */
/** D-686: Opttia en el sitio (`tienda.opttia`). El servidor normaliza y recorta todo. */
export interface OpttiaDelSitio {
  activo: boolean;
  nombre: string;
  saludo: string;
  puede: { asesorar: boolean; cerrarVenta: boolean; soporte: boolean; tickets: boolean; whatsapp: boolean; archivos: boolean };
  preguntasFrecuentes: { p: string; r: string }[];
}

export interface CorreoMomento {
  activo: boolean;
  asunto: string;
  titulo: string;
  mensaje: string;
}

export interface CorreosTienda {
  diseno: { color: string; pie: string; responderA: string };
  momentos: { [momento: string]: CorreoMomento };
}

/** Lo que dice un correo por defecto, y cuándo sale. */
export interface TextoCorreo {
  nombre: string;
  cuando: string;
  asunto: string;
  titulo: string;
  mensaje: string;
}

/** Una promoción automática: 2x1, porcentaje o por volumen. */
export interface PromocionSitio {
  id: string;
  nombre: string;
  tipo: "nxm" | "porcentaje" | "volumen";
  activa: boolean;
  /** Fechas ISO "2026-12-01"; vacías = sin límite. */
  desde: string;
  hasta: string;
  alcance: { tipo: "todo" | "categorias" | "productos"; valores: string[] };
  /** nxm: lleva N, paga M. */
  lleva?: number;
  paga?: number;
  /** porcentaje y volumen: % de descuento. */
  valor?: number;
  /** volumen: desde cuántas unidades. */
  desdeUnidades?: number;
}

export interface CuponSitio {
  codigo: string;
  tipo: "porcentaje" | "monto";
  valor: number;
  activo: boolean;
  minimoCompra: number;
  /** Ticket 1218: fecha ISO desde la que sirve. Vacío = desde ya. */
  desde?: string;
  /** Fecha ISO "2026-12-31". Vacío = no vence. */
  vence: string;
  /** 0 = sin tope. */
  usosMaximos: number;
  usos: number;
  soloPrimeraCompra: boolean;
  aplicaAEnvio: boolean;
}

/** Lo que propone la IA: solo lo validado por el servidor. */
export interface PropuestaDiseno {
  tema: Partial<TemaSitio>;
  orden: string[];
  ocultar: string[];
  portada: { titulo: string; subtitulo: string; cta: string } | null;
  anuncio: string;
  razones: string[];
}

/** Una categoría de la empresa tal como la pinta la página publicada. */
export interface CategoriaSitio {
  nombre: string;
  total: number;
  imagen: string;
}

/** KCAT-E5: el tema y el modo de presentación de un sitio (`GET /v1/sites/:id/presentacion`). */
/** KCAT-E4.1 */
export interface EmbudoCatalogo {
  dias: number;
  vendedor: string;
  pasos: { paso: string; rotulo: string; total: number; sobreAnterior: number | null; sobreInicio: number | null }[];
  conversion: number;
  topProductos: { productoId: string; vistas: number; alCarrito: number; nombre?: string }[];
  vendedores: string[];
  truncado: boolean;
}

/** KCAT-E4.6 */
export interface ComisionVendedor {
  vendedor: string;
  pedidos: number;
  total: number;
  pagado: number;
  comision?: number;
}

export interface PresentacionSitio {
  tema: { key: string; sector: string; density: string; sectionOrder: string[] };
  tieneCatalogo: boolean;
  /** KCAT-E3.7: lo publicado en la página web y sus alertas (null si no se pudo revisar). */
  publicados: {
    publicados: number;
    sinPrecio: { total: number; ejemplos: { id: string; titulo: string }[] };
    sinFoto: { total: number; ejemplos: { id: string; titulo: string }[] };
  } | null;
  modo: {
    detectado: string;
    configurado: string;
    efectivo: string;
    conteos: { productos: number; categorias: number };
  };
  temas: { id: string; nombre: string; sector: string; descripcion: string }[];
  modos: string[];
}

/** Lo que el panel de tienda necesita saber de la empresa para configurarse. */
/** Ticket 1232: temporada del calendario comercial colombiano. */
export interface TemporadaComercial {
  id: string;
  nombre: string;
  desde: string;
  hasta: string;
  anio: number;
}

export interface VentaConfig {
  pasarela: { configurada: boolean; proveedor: string | null };
  zonas: number;
  /** Ticket 1215: nombre público, instrucciones y si se puede ofrecer en la web. */
  formasPago: { cd: string; nombre: string; categoria: string; nombrePublico?: string; instrucciones?: string; qr?: string; disponibleWeb?: boolean; interna?: boolean }[];
  /** Ticket 1213: si la empresa tiene razón social y NIT (solo si están, no los valores). */
  datosLegales?: { razonSocial: boolean; nit: boolean } | null;
  /** D-517: bandera del comercio y estado de cada proveedor de pago a cuotas. */
  cuotas?: CuotasVentaConfig;
}

/** Proveedores de pago a cuotas de la tienda (D-517). */
export type ProveedorCuotas = "addi" | "sistecredito";

/** Estado de un proveedor a cuotas: si está conectado y con qué credenciales. */
export interface EstadoProveedorCuotas {
  configurada: boolean;
  entorno: "staging" | "production" | null;
}

export interface CuotasVentaConfig {
  /** `storeInstallmentPayments` del comercio. Apagada, el editor no muestra los interruptores. */
  bandera: boolean;
  addi: EstadoProveedorCuotas;
  sistecredito: EstadoProveedorCuotas;
}

/**
 * D-518 (F2-41·4): reglas propias del comercio para un proveedor a cuotas. Solo pueden
 * ser más estrictas que el proveedor; una categoría permitida incluye sus subcategorías
 * (rutas del árbol, "Tecnología > Audio"). Sin categorías, aplica a todo el catálogo.
 */
export interface ReglasCuotas {
  montoMinimo: number | null;
  montoMaximo: number | null;
  categoriasPermitidas: string[];
}

/** Un proveedor a cuotas visto desde «Cómo te pagan»: conexión, rango del proveedor y reglas. */
export interface ProveedorReglasCuotas {
  configurada: boolean;
  entorno?: "staging" | "production";
  /** Rango del proveedor (Addi: su configuración; Sistecrédito: el mínimo del convenio). null si no respondió. */
  rango?: { minimo: number | null; maximo: number | null } | null;
  reglas?: ReglasCuotas;
}

export interface ReglasCuotasRespuesta {
  bandera: boolean;
  proveedores: { addi?: ProveedorReglasCuotas; sistecredito?: ProveedorReglasCuotas };
  /** Rutas del árbol de categorías del comercio, en orden, con su nivel (1 = raíz). */
  categorias: { ruta: string; nivel: number }[];
}

/**
 * Identificadores de medición. Solo ids, nunca un fragmento de código: el
 * servidor arma las etiquetas y abre la política de seguridad para los
 * dominios que hagan falta.
 */
/** Ticket 1399 (KLAN-E2): lo que el comercio configura una vez para todos sus sitios. Los tokens nunca vuelven, solo si están puestos. */
export interface RastreoComercio {
  metaPixel?: string; ga4?: string; googleAds?: string; googleAdsConversion?: string; gtm?: string; tiktokPixel?: string; clarity?: string;
  metaVerificacion?: string; googleVerificacion?: string;
  consentimiento: boolean;
  canales: { landing?: boolean; catalogoWeb?: boolean; catalogoLink?: boolean };
  metaConversionsPuesto: boolean; ga4SecretoPuesto: boolean; tiktokEventsPuesto: boolean;
  ultimaPrueba: { fecha: string; partes: { proveedor: string; ok: boolean; detalle?: string; evento?: string }[] } | null;
}
export interface RegistroRastreo { fecha: string; sitio: string; evento: string; pedido?: string; completo: boolean; partes: { proveedor: string; ok: boolean; estado: number; intentos: number; omitido?: string }[] }
export interface AlertaRastreo { tipo: string; sitio: string; detalle: string; siteId: string }
export interface CifrasRastreo { visitas: number; visitantes: number; clics: number; leads: number; pedidos: number; valor: number; ticket: number; conversion: number }
export interface PanelRastreo {
  periodo: { desde: string; hasta: string; dias: number };
  actual: CifrasRastreo; anterior: CifrasRastreo; comparacion: Record<string, number | null>;
  serie: ({ dia: string } & CifrasRastreo)[];
  desglose: { dimension: string; etiqueta: string; filas: ({ clave: string } & CifrasRastreo)[] };
}
/** Ticket 1398 (KLAN-E4.4): prueba A/B de una landing. */
export interface PruebaAB { variable: "titulo" | "boton"; textoB: string; activo: boolean }
export interface EstadoAB {
  config: PruebaAB | null;
  versiones: { A: { visitas: number; contactos: number; pedidos: number; conversion: number }; B: { visitas: number; contactos: number; pedidos: number; conversion: number } };
  confianza: number; ganador: "" | "A" | "B"; mensaje: string; muestraSugerida: number;
}
/** Ticket 1398 (E4.7): lo que propone KAI para una campaña. */
export interface UtmCanal { canal: string; utm_source: string; utm_medium: string; utm_campaign: string }
export interface PropuestaCampana {
  objetivo: string; tipo: string; nombreCampana: string; titulares: string[]; subtitulo: string; boton: string;
  productos: { id: string; titulo: string }[]; faq: { pregunta: string; respuesta: string }[]; utm: UtmCanal[];
}
/** Ticket 1398 (L7): un live publicado y lo vendido de cada producto. */
export interface ResumenLive { id: string; titulo: string; desde: string; hasta: string; estado: string; productos: { productoId: string; precioLive: number; cupo: number; vendidos: number }[] }
/** Ticket 1398 (L9): resumen del programa de referidos de una landing. */
export interface ResumenReferidos { codigos: number; amigos: number; premiados: number; premiosUsados: number; top: { codigo: string; nombre: string; amigos: number; premios: number }[] }
/** Ticket 1397 (KLAN-E3). */
export interface ResumenVisibilidadIA { medido: boolean; fecha?: string; tasaMencion?: number; tasaCita?: number; cambioMencion?: number | null; cambioCita?: number | null; serie?: { fecha: string; tasaMencion: number; tasaCita: number }[]; sugerencias?: string[] }
export interface RendimientoBuscador { conectado: boolean; disponible?: boolean; motivo?: string; error?: string; propiedad?: string; desde?: string; hasta?: string; total?: { clics: number; impresiones: number }; paginas?: { pagina: string; clics: number; impresiones: number; ctr: number; posicion: number }[] }

export interface AnaliticaSitio {
  ga4: string;
  googleAds: string;
  /** Etiqueta de conversión "AW-123/AbC-D_efG". Sin ella no hay qué optimizar. */
  googleAdsConversion: string;
  metaPixel: string;
  gtm: string;
  tiktokPixel: string;
  /** Ticket 1399 (E2.6): Microsoft Clarity (mapas de calor y grabaciones), solo con consentimiento si el comercio lo exige. */
  clarity?: string;
  /** Verificaciones de propiedad del dominio (etiquetas meta). */
  metaVerificacion: string;
  googleVerificacion: string;
  /** Consent Mode v2 de Google. Encenderlo sin banner apaga la medición. */
  consentimiento: boolean;

  /**
   * Credenciales de la medición desde el servidor.
   *
   * El token de Meta y la clave de GA4 NO viajan hasta aquí: son secretos del
   * comerciante y el servidor los guarda sin devolverlos. El editor solo
   * recibe si están puestos, y los escribe cuando el comerciante pega uno
   * nuevo. Mandar la cadena vacía a propósito es como se quitan.
   */
  metaConversionsPuesto?: boolean;
  ga4SecretoPuesto?: boolean;
  metaConversionsToken?: string;
  ga4ApiSecret?: string;
  /** Código del Administrador de eventos para que la prueba no ensucie datos. */
  metaTestEventCode?: string;
  /** Ticket 1240: Events API de TikTok (el token no vuelve del servidor). */
  tiktokEventsPuesto?: boolean;
  tiktokEventsToken?: string;
  tiktokTestCode?: string;
}

/**
 * Una reseña de un comprador verificado.
 *
 * El comerciante la publica, la oculta o la responde. No puede cambiar ni el
 * texto ni las estrellas: eso la volvería un testimonio escrito por él.
 */
export interface ResenaSitio {
  id: string;
  productoId: string;
  nroPedido: string;
  estrellas: number;
  texto: string;
  autor: string;
  estado: "pendiente" | "publicada" | "oculta";
  compraVerificada: boolean;
  respuesta: string;
  createdAt: string;
}

/** El parte de una plataforma tras el evento de prueba. */
export interface ParteMedicion {
  proveedor: string;
  ok: boolean;
  estado: number;
  detalle: string | null;
}

/**
 * Una página propia del sitio: "Nosotros", "Políticas de devolución".
 *
 * Es el mismo material del inicio (los mismos bloques) con dirección y
 * metadatos propios. Vive dentro del contenido del sitio, no en una colección
 * aparte: una página sin su sitio no significa nada.
 */
export interface PaginaSitio {
  id: string;
  /** Lo que va después del dominio: "nosotros" → tutienda.katuq.com/nosotros */
  ruta: string;
  titulo: string;
  descripcion: string;
  /** Si sale en el menú del pie. Una página de campaña puede no salir. */
  enMenu: boolean;
  /** Si Google la puede indexar. */
  indexable: boolean;
  bloques: BloqueSitio[];
}

export interface ContenidoSitio {
  bloques: BloqueSitio[];
  /** Páginas además del inicio. Vacío en un sitio de una sola página. */
  paginas?: PaginaSitio[];
  tema: TemaSitio;
  /**
   * `bloquearIA` (ticket 1397): los asistentes de IA no leen la página (robots.txt y llms.txt).
   * `hechos` (ticket 1397): la página muestra los pedidos entregados y la calificación que calcula Katuq.
   */
  seo: { titulo: string; descripcion: string; imagen: string; favicon?: string; bloquearIA?: boolean; hechos?: boolean; indexar?: boolean; respuestaDirecta?: string };
  /** Ticket 1397 (RL10): fechas de la campaña (AAAA-MM-DD). Una landing con vigencia no se indexa salvo que el comercio lo pida. */
  vigencia?: { desde?: string; hasta?: string };
  /** Ticket 1398 (E4.4): prueba A/B de una sola variable en la portada. */
  ab?: PruebaAB;
  tienda: TiendaSitio;
  analitica: AnaliticaSitio;
  /** Ticket 1245: redirecciones 301 desde la página anterior (rutas del sitio). */
  redirecciones?: { desde: string; hacia: string }[];
  /** Ticket 1238: enlaces cortos de campaña (`/r/<codigo>`) con sus utm. */
  enlaces?: { codigo: string; nombre: string; destino: string; utm_source: string; utm_medium: string; utm_campaign: string; utm_content: string }[];
}

export interface Sitio {
  id: string;
  nombre: string;
  slug: string;
  tipo: "landing" | "catalogo" | "tienda";
  estado: "borrador" | "publicado";
  draft: ContenidoSitio;
  published: (ContenidoSitio & { publishedAt: string }) | null;
  vistasCount: number;
  /** Ticket 1253 (F5-29·7): «Pedir aprobación» abiertos, para avisar en Mis sitios. */
  approvalRequestsOpen?: number;
  leadsCount: number;
  pedidosCount: number;
  /** Ticket 1397: datos citables que calcula el backend una vez al día (solo lectura). */
  hechos?: { pedidosEntregados: number; calificacion?: { promedio: number; total: number }; fecha: string };
  fechaCreacion: string;
  origen?: string;
  plantillaId?: string;
  /** Ticket 1256: página unida al sitio principal de la marca; su dirección redirige ahí. */
  redirigeA?: { siteId: string; ruta: string };
}

export interface PlantillaSitio {
  id: string;
  sector: string;
  nombre: string;
  descripcion: string;
  tema: TemaSitio;
  bloques: string[];
}

/** Un día de la serie de métricas. Los días sin tráfico llegan en cero. */
export interface DiaMetricas {
  dia: string;
  vista: number;
  lead: number;
  pedido: number;
  clic: number;
  ingresos: number;
}

/** Ticket 1239: una fila de "¿De dónde vienen tus ventas?". */
/** Ticket 1253: una versión publicada del sitio (sin su contenido). */
export interface VersionSitio {
  id: string;
  publicadaEn: string;
  por: string;
  motivo: string;
  secciones: number;
  paginas: number;
  /** Ticket 1253 (F5-29·8): si la publicó una agencia. */
  porAgencia?: { name: string; agencyCompany: string; grantId: string };
  /** Ticket 1253 (F5-29·9): rutas de las páginas que cambió esta publicación («» = Inicio). Ausente = versión anterior al resumen. */
  paginasCambiadas?: string[];
  /** También cambió algo que no es de una página (colores, tienda…). */
  cambioGeneral?: boolean;
}

/** D-518 (F5-29·6): borrador sin publicar que se guardó antes de restaurar. */
export interface BorradorGuardado {
  id: string;
  guardadoEn: string;
  por: string;
  motivo: string;
  secciones: number;
  paginas: number;
}

/** D-518 (F5-29·1): por qué no salió la publicación programada. */
export interface ProgramacionFallida {
  fecha: string;
  codigo?: string;
  motivo: string;
}

/** D-518 (F5-29·1): lo que el servidor dice de este usuario sobre el sitio. */
export interface PermisosSitio {
  puedePublicar: boolean;
  esAdministrador: boolean;
}

/** Ticket 1253 (F5-29·4): qué cambiaría en la página pública al restaurar una versión, en palabras. */
export interface ComparacionVersion {
  id: string;
  publicadaEn: string;
  /** Contra qué se comparó: lo publicado hoy o, si el sitio no está publicado, el borrador. */
  contra: 'publicado' | 'borrador';
  iguales: boolean;
  nota: string;
  generales: string[];
  paginas: { ruta: string; nombre: string; estado: 'cambiada' | 'nueva' | 'quitada'; cambios: string[]; mas: number }[];
}

export interface RespuestaVersiones {
  success: boolean;
  message?: string;
  data: VersionSitio[];
  programada?: { fecha: string; por: string } | null;
  ultimaProgramacionFallida?: ProgramacionFallida | null;
  borradores?: BorradorGuardado[];
  puedePublicar?: boolean;
  esAdministrador?: boolean;
  rolesPublicar?: string[];
  /** Páginas del sitio para el filtro del historial («» = Inicio). */
  paginas?: { ruta: string; nombre: string }[];
}

/** Ticket 1253 (F5-29·7): comentario interno o «Pedir aprobación» de un sitio. Nunca sale a la página pública. */
export interface ComentarioSitio {
  id: string;
  kind: 'comment' | 'approval_request';
  status: 'open' | 'resolved';
  text: string;
  target: { kind: 'site' | 'page' | 'section'; pageId?: string; sectionId?: string };
  parentId?: string;
  author: { email: string; name: string; agencyCompany?: string };
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: { email: string; name: string };
}

export interface FilaOrigen {
  fuente?: string;
  utm_campaign?: string;
  cupon?: string;
  vistas: number;
  pedidos: number;
  ventas: number;
  conversion: number | null;
  ticketPromedio: number | null;
}

export interface MetricasSitio {
  /** Cuántos días deja ver el plan (D-319): 1 en el plan gratis. */
  diasPermitidos?: number;
  sitio: { id: string; nombre: string; slug: string; estado: string };
  dias: number;
  totales: {
    vista: number;
    lead: number;
    pedido: number;
    clic: number;
    contactos: number;
    ingresos: number;
  };
  clicsPorDestino: { [destino: string]: number };
  /**
   * De dónde vienen las visitas, contadas por la baliza del navegador (los
   * bots no ejecutan JS). "sin dato" agrupa las vistas de antes de la baliza.
   */
  fuentes: { fuente: string; vistas: number }[];
  dispositivos: { dispositivo: string; vistas: number }[];
  campanas: { campana: string; vistas: number }[];
  /** Ticket 1239: visitas, pedidos y ventas por fuente ("sin dato": pedidos de antes de medir la fuente). */
  porFuente?: FilaOrigen[];
  /** Ticket 1239: lo mismo por campaña (utm_campaign). */
  porCampana?: FilaOrigen[];
  /** Ticket 1238: lo mismo por código de cupón o de influenciador. */
  porCupon?: FilaOrigen[];
  /** Mensajes que atendió el asistente del sitio y en cuántos le faltó el dato, por tema. */
  asistente?: {
    mensajes: number; sinRespuesta: number; temas: { tema: string; veces: number }[];
    /** Mensajes del período que se atendieron sin IA por falta de créditos. */
    sinCupo?: number;
    /** Respuestas con IA del mes de todo el comercio; `limite` -1 es sin tope. */
    cupo?: { usadas: number; limite: number; reinicia: string } | null;
  };
  visitantesUnicos: number;
  /** Null cuando todavía no hay visitas: no es 0%, es que no hay dato. */
  conversion: number | null;
  serie: DiaMetricas[];
  historico: { vistas: number; leads: number; pedidos: number };
  truncado: boolean;
  /** Lo que trajeron de vuelta los recordatorios de pago y de carrito. */
  recuperado?: {
    pagos: number;
    carritos: number;
    valor: number;
    /** Ticket 1230: lo recuperado por cada aviso. */
    porCanal?: { correo?: { ventas: number; valor: number }; whatsapp?: { ventas: number; valor: number } };
  };
}

/** Alguien que le dejó sus datos a la tienda. */
export interface ContactoSitio {
  id: string;
  /** "boletin": se suscribió a las novedades desde el bloque de boletín (D-318). */
  tipo: "contacto" | "avisame-stock" | "carrito-abandonado" | "boletin";
  nombre: string;
  telefono: string;
  correo: string;
  nota: string;
  fecha: string;
  carrito?: { estado: string; total: number; recordado: boolean };
}

export interface KitDeMarca {
  logo: string;
  /** D-689: versiones opcionales del logo. Vacías, todo usa `logo`. */
  logoOscuro?: string;
  logoPie?: string;
  icono?: string;
  colorPrimario: string;
  colorSecundario: string;
  colorTexto: string;
  tipografia: string;
  tono: string;
  sector: string;
  eslogan: string;
  nombreComercial?: string;
  redesSociales?: any[];
  /** Ticket 1389 (E1.8): lo que el catálogo muestra del comercio. Vacío = no se muestra. */
  banner?: string;
  horario?: string;
  whatsapp?: string;
}

export interface MetricasKai {
  dias: number;
  pedidos: number;
  pedidosPagados: number;
  ventas: number;
  pagosRecuperados: number;
  valorRecuperado: number;
  citas: number;
  cotizaciones: number;
  ventasTiendaAsistidas: number;
  truncado: boolean;
  /** Cifras cuya marca aún nadie escribe: se muestran «pendiente», no como 0. */
  pendientes?: string[];
}

interface Respuesta<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: any;
  avisos?: string;
}

/**
 * Producto tal como lo devuelven los endpoints de catálogo: documento completo
 * de `products` con el stock ya resuelto contra `inventory`.
 */
export interface ProductoCatalogo {
  cd: string;
  crearProducto?: {
    titulo?: string;
    imagenesPrincipales?: any[];
    imagenesSecundarias?: any[];
  };
  identificacion?: { referencia?: string };
  precio?: { precioUnitarioConIva?: number };
  disponibilidad?: { cantidadDisponible?: number; inventariable?: boolean };
}

/** Los endpoints de productos responden `products`, no `data`. */
export interface RespuestaProductos {
  success: boolean;
  products: ProductoCatalogo[];
  pagination?: { totalItems: number; totalPages: number; page: number; pageSize: number };
  error?: string;
}

/**
 * Llamadas del editor de sitios.
 *
 * Los headers de sesión y empresa los pone el interceptor
 * (`shared/services/interceptor/http.interceptor.ts`), así que aquí no se
 * arma ninguno a mano.
 */
/** D-691: una solicitud de tipo de cliente pendiente. */
export interface SolicitudTipoCliente {
  clienteCd: string;
  nombre: string;
  email: string;
  telefono: string;
  tipoId: string;
  tipoNombre: string;
  tipoDocumento: string;
  documento: string;
  razonSocial: string;
  mensaje: string;
  creado: string;
}

@Injectable({ providedIn: "root" })
export class SitiosService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  listar(): Observable<Respuesta<Sitio[]>> {
    return this.get<Respuesta<Sitio[]>>("/v1/sites/all");
  }

  // ── Ticket 1399 (KLAN-E2): rastreo por comercio ──
  rastreoLeer(): Observable<Respuesta<RastreoComercio>> {
    return this.get<Respuesta<RastreoComercio>>("/v1/sites/rastreo");
  }
  rastreoGuardar(cuerpo: Record<string, unknown>): Observable<Respuesta<RastreoComercio>> {
    return this.put<Respuesta<RastreoComercio>>("/v1/sites/rastreo", cuerpo);
  }
  rastreoProbar(testCode: string): Observable<Respuesta<{ partes: { proveedor: string; ok: boolean; detalle?: string; evento?: string }[] }>> {
    return this.post<Respuesta<{ partes: { proveedor: string; ok: boolean; detalle?: string; evento?: string }[] }>>("/v1/sites/rastreo/prueba", { testCode });
  }
  rastreoRegistro(): Observable<Respuesta<RegistroRastreo[]>> {
    return this.get<Respuesta<RegistroRastreo[]>>("/v1/sites/rastreo/registro");
  }
  rastreoAlertas(): Observable<Respuesta<AlertaRastreo[]>> {
    return this.get<Respuesta<AlertaRastreo[]>>("/v1/sites/rastreo/alertas");
  }
  rastreoPanel(id: string, dias: number, desglose: string): Observable<Respuesta<PanelRastreo>> {
    return this.get<Respuesta<PanelRastreo>>(`/v1/sites/${id}/rastreo/panel?dias=${dias}&desglose=${desglose}`);
  }

  // ── Ticket 1398 (KLAN-E4): prueba A/B y campañas recurrentes ──
  abEstado(id: string): Observable<Respuesta<EstadoAB>> {
    return this.get<Respuesta<EstadoAB>>(`/v1/sites/${id}/ab`);
  }
  abAplicar(id: string, ganador: "A" | "B"): Observable<Respuesta<{ aplicada: string; mensaje: string }>> {
    return this.post<Respuesta<{ aplicada: string; mensaje: string }>>(`/v1/sites/${id}/ab/aplicar`, { ganador });
  }
  campanaRecurrente(id: string, desplazarDias: number, sufijoCampana: string): Observable<Respuesta<{ id: string; nombre: string; slug: string }>> {
    return this.post<Respuesta<{ id: string; nombre: string; slug: string }>>(`/v1/sites/${id}/campana-recurrente`, { desplazarDias, sufijoCampana });
  }

  // ── Ticket 1398 (KLAN-E4): tipos de landing (reserva, referidos, en vivo) ──
  landingTipos(): Observable<Respuesta<{ id: string; nombre: string; pista: string }[]>> {
    return this.get<Respuesta<{ id: string; nombre: string; pista: string }[]>>(`/v1/sites/landing-tipos`);
  }
  landingAplicarTipo(id: string, tipo: string, reemplazar: boolean): Observable<Respuesta<{ tipo: string; secciones: number; mensaje: string }>> {
    return this.post<Respuesta<{ tipo: string; secciones: number; mensaje: string }>>(`/v1/sites/${id}/landing-tipo`, { tipo, reemplazar });
  }

  /** Ticket 1398 (E4.7): KAI propone una campaña desde un objetivo (no escribe nada). */
  kaiCampanaProponer(objetivo: string): Observable<Respuesta<{ propuesta: PropuestaCampana; mensaje: string }>> {
    return this.post<Respuesta<{ propuesta: PropuestaCampana; mensaje: string }>>("/v1/sites/kai/campana/proponer", { objetivo });
  }

  /** Ticket 1398 (E4.7): el comercio aprobó: crea el borrador de la landing (no publica). */
  kaiCampanaBorrador(propuesta: PropuestaCampana, titularElegido: number): Observable<Respuesta<{ id: string; slug: string; nombre: string; estado: string; titular: string; avisos: string[]; utm: UtmCanal[] }>> {
    return this.post<Respuesta<{ id: string; slug: string; nombre: string; estado: string; titular: string; avisos: string[]; utm: UtmCanal[] }>>("/v1/sites/kai/campana/borrador", { propuesta, titularElegido });
  }

  /** Ticket 1398 (L7): cada live publicado con lo vendido por producto. */
  envivoResumen(id: string): Observable<Respuesta<{ lives: ResumenLive[] }>> {
    return this.get<Respuesta<{ lives: ResumenLive[] }>>(`/v1/sites/${id}/envivo`);
  }

  /** Ticket 1398 (L9): cuántos códigos de referidos hay, cuántos amigos compraron y cuántos premios se dieron. */
  referidosResumen(id: string): Observable<Respuesta<ResumenReferidos>> {
    return this.get<Respuesta<ResumenReferidos>>(`/v1/sites/${id}/referidos`);
  }

  // ── Ticket 1397 (KLAN-E3): SEO y visibilidad en IA ──
  seoRespuestaDirecta(id: string, ia: boolean): Observable<Respuesta<{ texto: string; origen: string; palabras: number }>> {
    return this.post<Respuesta<{ texto: string; origen: string; palabras: number }>>(`/v1/sites/${id}/seo/respuesta-directa`, { ia });
  }
  seoPreguntas(id: string, ia: boolean): Observable<Respuesta<{ preguntas: { pregunta: string; respuesta: string; origen: string }[] }>> {
    return this.post<Respuesta<{ preguntas: { pregunta: string; respuesta: string; origen: string }[] }>>(`/v1/sites/${id}/seo/preguntas`, { ia });
  }
  seoValidar(id: string): Observable<Respuesta<{ ok: boolean; errores: string[]; avisos: string[] }>> {
    return this.get<Respuesta<{ ok: boolean; errores: string[]; avisos: string[] }>>(`/v1/sites/${id}/seo/validar`);
  }
  seoBuscador(id: string): Observable<Respuesta<RendimientoBuscador>> {
    return this.get<Respuesta<RendimientoBuscador>>(`/v1/sites/${id}/seo/search-console`);
  }
  visibilidadLeer(): Observable<Respuesta<{ prompts: { texto: string }[]; minimo: number; maximo: number; resumen: ResumenVisibilidadIA; motoresDisponibles: string[] }>> {
    return this.get<Respuesta<{ prompts: { texto: string }[]; minimo: number; maximo: number; resumen: ResumenVisibilidadIA; motoresDisponibles: string[] }>>("/v1/sites/seo/visibilidad");
  }
  visibilidadSugerir(): Observable<Respuesta<{ prompts: { texto: string }[] }>> {
    return this.post<Respuesta<{ prompts: { texto: string }[] }>>("/v1/sites/seo/visibilidad/sugerir", {});
  }
  visibilidadGuardar(prompts: { texto: string }[]): Observable<Respuesta<{ prompts: { texto: string }[]; avisoMinimo: string | null }>> {
    return this.put<Respuesta<{ prompts: { texto: string }[]; avisoMinimo: string | null }>>("/v1/sites/seo/visibilidad/prompts", { prompts });
  }
  visibilidadMedir(): Observable<Respuesta<{ resumen: ResumenVisibilidadIA }>> {
    return this.post<Respuesta<{ resumen: ResumenVisibilidadIA }>>("/v1/sites/seo/visibilidad/medir", {});
  }

  obtener(id: string): Observable<Respuesta<Sitio>> {
    return this.get<Respuesta<Sitio>>(`/v1/sites/${id}`);
  }

  /** Propuesta de diseño con IA (vía KAI) sobre el contenido tal como está en el editor. */
  disenarConIA(id: string, contenido: ContenidoSitio, indicaciones: string): Observable<Respuesta<PropuestaDiseno>> {
    return this.post<Respuesta<PropuestaDiseno>>(`/v1/sites/${id}/disenar-ia`, { contenido, indicaciones });
  }

  /**
   * Dispara un evento de prueba contra las plataformas de pauta configuradas.
   *
   * Existe porque hasta ahora la única forma de saber si un píxel quedó bien
   * puesto era pautar y esperar días. El código de prueba hace que el evento
   * entre a la pestaña de pruebas de la plataforma y no a las métricas reales.
   */
  probarMedicion(
    id: string,
    testCode?: string
  ): Observable<Respuesta<{ partes: ParteMedicion[] }>> {
    return this.post<Respuesta<{ partes: ParteMedicion[] }>>(
      `/v1/sites/${id}/medicion/prueba`,
      { testCode: testCode || "" }
    );
  }

  /**
   * Borradores de las páginas legales, escritos con la configuración real de
   * la tienda. Solo devuelve: el comerciante decide si las guarda y qué ajusta.
   */
  paginasLegales(
    id: string,
    paginas?: string[]
  ): Observable<Respuesta<{ paginas: PaginaSitio[]; yaExisten: string[] }>> {
    return this.post<Respuesta<{ paginas: PaginaSitio[]; yaExisten: string[] }>>(
      `/v1/sites/${id}/paginas/legales`,
      { paginas: paginas || [] }
    );
  }

  /** Las reseñas de la tienda, para moderarlas. */
  /** Lo que dice cada correo de la tienda si el comercio no lo cambia. */
  correosPredeterminados(): Observable<Respuesta<{ momentos: { [m: string]: TextoCorreo }; variables: string[] }>> {
    return this.get<Respuesta<{ momentos: { [m: string]: TextoCorreo }; variables: string[] }>>(
      `/v1/sites/correos/predeterminados`
    );
  }

  /** El correo con lo que se está editando, con un pedido de ejemplo. */
  vistaPreviaCorreo(id: string, momento: string, correos: CorreosTienda): Observable<Respuesta<{ asunto: string; html: string }>> {
    return this.post<Respuesta<{ asunto: string; html: string }>>(`/v1/sites/${id}/correos/vista-previa`, { momento, correos });
  }

  /** Manda el correo de ejemplo al correo de quien está editando. */
  pruebaCorreo(id: string, momento: string, correos: CorreosTienda): Observable<Respuesta<{ enviadoA: string }>> {
    return this.post<Respuesta<{ enviadoA: string }>>(`/v1/sites/${id}/correos/prueba`, { momento, correos });
  }

  resenas(id: string): Observable<Respuesta<{ resenas: ResenaSitio[] }>> {
    return this.get<Respuesta<{ resenas: ResenaSitio[] }>>(`/v1/sites/${id}/resenas`);
  }

  /**
   * Publica, oculta o responde una reseña. El texto y las estrellas NO se
   * pueden cambiar: el servidor los ignora aunque se manden.
   */
  moderarResena(
    id: string,
    resenaId: string,
    cambios: { estado?: "pendiente" | "publicada" | "oculta"; respuesta?: string }
  ): Observable<Respuesta<null>> {
    return this.put<Respuesta<null>>(`/v1/sites/${id}/resenas`, { resenaId, ...cambios });
  }

  /** Categorías reales (nombre, total, foto) para la previa y el panel de tienda. */
  categorias(id: string): Observable<Respuesta<CategoriaSitio[]>> {
    return this.get<Respuesta<CategoriaSitio[]>>(`/v1/sites/${id}/categorias`);
  }

  /** KCAT-E5: tema del borrador y modo de presentación del catálogo (detectado, elegido y conteos). */
  presentacion(id: string): Observable<Respuesta<PresentacionSitio>> {
    return this.get<Respuesta<PresentacionSitio>>(`/v1/sites/${id}/presentacion`);
  }

  /** KCAT-E4.1: embudo, productos más vistos y vendedores de un sitio o catálogo por link. */
  embudo(id: string, dias = 30, vendedor = ""): Observable<Respuesta<EmbudoCatalogo>> {
    const v = vendedor ? `&vendedor=${encodeURIComponent(vendedor)}` : "";
    return this.get<Respuesta<EmbudoCatalogo>>(`/v1/sites/${id}/embudo?dias=${dias}${v}`);
  }

  /** KCAT-E4.6: ventas y comisión por vendedor (el porcentaje no se guarda: solo se calcula). */
  comisiones(id: string, dias = 30, porcentaje?: number): Observable<Respuesta<{ vendedores: ComisionVendedor[] }>> {
    const p = porcentaje !== undefined && porcentaje !== null && !isNaN(porcentaje) ? `&porcentaje=${porcentaje}` : "";
    return this.get<Respuesta<{ vendedores: ComisionVendedor[] }>>(`/v1/sites/${id}/comisiones?dias=${dias}${p}`);
  }

  /** KCAT-E4.4: «Redactar con KAI». Devuelve una sugerencia; no guarda nada. */
  redactar(campo: "bienvenida" | "descripcion_catalogo" | "descripcion_producto", datos: { catalogo?: string; productoId?: string; instruccion?: string }): Observable<Respuesta<{ texto: string }>> {
    return this.post<Respuesta<{ texto: string }>>(`/v1/sites/redactar`, { campo, ...datos });
  }

  /** KCAT-E5: `""` = como estaba, `auto` = según el tamaño, o un modo fijo. Solo el borrador. */
  cambiarModo(id: string, modo: string): Observable<Respuesta<{ modo: string }>> {
    return this.put<Respuesta<{ modo: string }>>(`/v1/sites/${id}/presentacion`, { modo });
  }

  /** KCAT-E5: cambia el tema del borrador sin perder bloques, textos ni colores de Mi marca. */
  cambiarTema(id: string, plantillaId: string, reordenar: boolean): Observable<Respuesta<any>> {
    return this.post<Respuesta<any>>(`/v1/sites/${id}/cambiar-tema`, { plantillaId, reordenar });
  }

  /** Qué está pasando en una página: visitas, contactos, pedidos e ingresos. */
  metricas(id: string, dias = 30): Observable<Respuesta<MetricasSitio>> {
    return this.get<Respuesta<MetricasSitio>>(`/v1/sites/${id}/metricas?dias=${dias}`);
  }

  /** Bloque «KAI» de «Cómo va» (F4-40·B16): solo lectura, empresa de la sesión. */
  metricasKai(dias = 30): Observable<Respuesta<MetricasKai>> {
    return this.get<Respuesta<MetricasKai>>(`/v1/sites/kai/metricas?dias=${dias}`);
  }

  /** Quién le dejó sus datos a la tienda: formulario, Avísame y carritos. */
  contactos(id: string): Observable<Respuesta<{ contactos: ContactoSitio[] }>> {
    return this.get<Respuesta<{ contactos: ContactoSitio[] }>>(`/v1/sites/${id}/contactos`);
  }

  crear(body: {
    nombre: string;
    tipo?: string;
    slug?: string;
    contenido?: Partial<ContenidoSitio>;
  }): Observable<Respuesta<Sitio>> {
    return this.post<Respuesta<Sitio>>("/v1/sites/create", body);
  }

  /**
   * Guarda el borrador. Publicar es un acto aparte.
   *
   * Responde con el borrador **ya normalizado por el servidor**, no con un "ok"
   * a secas: al guardar se descarta lo que no pasa el saneador, y el editor
   * tiene que reflejarlo o el comerciante seguiría viendo un botón que en la
   * página publicada no existe.
   */
  guardar(body: {
    id: string;
    nombre?: string;
    slug?: string;
    tipo?: string;
    /** Dominio del comerciante ("mitienda.com"). Vacío = quitarlo. */
    dominioPropio?: string;
    contenido?: Partial<ContenidoSitio>;
  }): Observable<
    Respuesta<{ nombre: string; slug: string; dominioPropio?: string; draft: ContenidoSitio }>
  > {
    return this.put<
      Respuesta<{ nombre: string; slug: string; dominioPropio?: string; draft: ContenidoSitio }>
    >("/v1/sites/edit", body);
  }

  publicar(id: string): Observable<Respuesta<{ slug: string; publishedAt: string }>> {
    return this.post<Respuesta<{ slug: string; publishedAt: string }>>(
      `/v1/sites/${id}/publish`,
      {}
    );
  }

  /** ¿El DNS del dominio propio ya apunta a nuestros servidores? */
  dominioEstado(dominio: string): Observable<
    Respuesta<{
      dominio: string; subdominio?: boolean; raiz: boolean; www: boolean; raizApuntaOtroLado: boolean; listo: boolean;
    }>
  > {
    return this.get<any>(`/v1/sites/dominio-estado?dominio=${encodeURIComponent(dominio)}`);
  }

  /** Borra la página para siempre (borrador y publicado). */
  eliminar(id: string): Observable<Respuesta<null>> {
    return this.delete<Respuesta<null>>(`/v1/sites/${id}`);
  }

  /** Ticket 1254: copia en borrador de una página, con dirección propia. */
  /** Ticket 1256: une la página `id` al sitio `destinoId` de la misma marca (301 desde la dirección vieja). */
  unir(id: string, destinoId: string): Observable<Respuesta<{ url: string; ruta: string }>> {
    return this.post<Respuesta<{ url: string; ruta: string }>>(`/v1/sites/${encodeURIComponent(id)}/unir`, { destinoId });
  }

  duplicar(id: string): Observable<Respuesta<{ id: string; nombre: string; slug: string }>> {
    return this.post<Respuesta<{ id: string; nombre: string; slug: string }>>(`/v1/sites/${encodeURIComponent(id)}/duplicar`, {});
  }

  despublicar(id: string): Observable<Respuesta<null>> {
    return this.post<Respuesta<null>>(`/v1/sites/${id}/unpublish`, {});
  }

  slugDisponible(
    slug: string,
    siteId?: string
  ): Observable<Respuesta<{ slug: string; disponible: boolean; motivo?: string }>> {
    const sufijo = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
    return this.get<Respuesta<{ slug: string; disponible: boolean; motivo?: string }>>(
      `/v1/sites/slug-disponible/${encodeURIComponent(slug)}${sufijo}`
    );
  }

  plantillas(sector?: string): Observable<Respuesta<PlantillaSitio[]>> {
    const sufijo = sector ? `?sector=${encodeURIComponent(sector)}` : "";
    return this.get<Respuesta<PlantillaSitio[]>>(`/v1/sites/templates${sufijo}`);
  }

  /** Primera propuesta. Sin `guardar` solo previsualiza. */
  generar(body: {
    sector?: string;
    /** Descripción en una línea: va al SEO de la página. */
    objetivo?: string;
    /** Objetivo de una lista corta: elige la variante de textos de la plantilla. */
    objetivoId?: string;
    templateId?: string;
    productoIds?: string[];
    nombre?: string;
    slug?: string;
    tipo?: string;
    guardar?: boolean;
    /** Que KAI escriba los textos (opt-in; si falla, sale la plantilla). */
    conIA?: boolean;
  }): Observable<
    Respuesta<{
      contenido: ContenidoSitio;
      plantillaId: string;
      id?: string;
      slug?: string;
    }>
  > {
    return this.post<any>("/v1/sites/generar", body);
  }

  /**
   * Editar la página con IA (bandera `landingPrompt`): manda lo que pide el comercio y la página tal como
   * está en el editor (sin guardar); vuelve la página cambiada. El servidor NO guarda nada. En una página del diseño
   * nuevo vuelve una PROPUESTA (`modo: "propuesta"`): lo que cambiaría, lo que no y por qué, y la página como quedaría.
   */
  editarConIA(body: {
    siteId: string;
    instruccion: string;
    historial: { rol: 'comercio' | 'ia'; texto: string }[];
    /** `tienda`: solo en el diseño nuevo, las claves que lee la edición por operaciones (`tiendaParaIA`). */
    contenido: { bloques: any[]; tema: any; tienda?: any };
    /** Fotos, capturas o páginas de un PDF ya reducidas a JPEG (data URL), hasta 3. */
    referencias?: string[];
    /** «¿Dónde?» del chat: el id de la sección señalada. Sin él, el pedido es de toda la página. */
    lugar?: string;
  }): Observable<
    Respuesta<{
      bloques: any[];
      tema: any;
      aplicados: number;
      ignorados: number;
      mensaje: string;
      cambios?: { icono: string; texto: string; colores?: string[] }[];
      referenciasMiradas?: number;
      /** Diseño nuevo: la edición por operaciones devuelve una propuesta. */
      modo?: 'propuesta';
      tiendaCambios?: { [clave: string]: any };
      rechazos?: { texto: string; motivo: string }[];
      avisos?: string[];
      operaciones?: any[];
    }>
  > {
    // Sin la pantalla de carga global: el chat muestra su propio avance ("Mirando tu imagen…").
    return this.postSinLoader<any>("/v1/onboarding/pagina-con-ia/editar", body);
  }

  /**
   * Página con IA desde una descripción (bandera `landingPrompt`): el servidor interpreta el
   * texto, arma la página en BORRADOR y responde con su id. En producción tarda unos 5 segundos (medido el 9-oct).
   * PLAN-V2 T27: con la bandera `siteDesignV2`, la página nace con el diseño nuevo y trae `disenoNuevo` y los
   * `pendientes` que el comercio completa en el editor (sin la bandera, no vienen).
   */
  crearConDescripcion(body: { descripcion: string; nombre?: string }): Observable<
    Respuesta<{ id: string; nombre: string; slug: string; tipo: string; estado: string; disenoNuevo?: boolean; pendientes?: string[] }>
  > {
    return this.post<any>("/v1/onboarding/pagina-con-ia", body);
  }

  /**
   * Config real para el panel de tienda: si hay pasarela PROPIA (sin ella el
   * pago en línea entra a la cuenta de la plataforma, no a la del comercio),
   * cuántas zonas de cobro existen y las formas de pago activas del maestro.
   */
  ventaConfig(): Observable<Respuesta<VentaConfig>> {
    return this.get<Respuesta<VentaConfig>>("/v1/sites/venta-config");
  }

  /** D-518 (F2-41·4): rango de cada proveedor a cuotas, reglas del comercio y árbol de categorías. */
  reglasCuotas(): Observable<Respuesta<ReglasCuotasRespuesta>> {
    return this.get<Respuesta<ReglasCuotasRespuesta>>("/v1/sites/pago-cuotas/reglas");
  }

  /** D-518 (F2-41·4): guarda las reglas del comercio para un proveedor (solo administradores). */
  guardarReglasCuotas(proveedor: ProveedorCuotas, reglas: ReglasCuotas): Observable<Respuesta<{ reglas: ReglasCuotas }>> {
    return this.put<Respuesta<{ reglas: ReglasCuotas }>>(`/v1/sites/pago-cuotas/reglas/${proveedor}`, reglas);
  }

  /** Ticket 1232: próximas temporadas comerciales de Colombia con su ventana sugerida. */
  temporadas(): Observable<Respuesta<TemporadaComercial[]>> {
    return this.get<Respuesta<TemporadaComercial[]>>("/v1/sites/temporadas");
  }

  /** Ticket 1232: enlace a la vista previa del borrador tal como se verá en una fecha. */
  vistaEnFecha(id: string, fecha: string): Observable<Respuesta<{ url: string }>> {
    return this.get<Respuesta<{ url: string }>>(`/v1/sites/${encodeURIComponent(id)}/vista-en-fecha?fecha=${encodeURIComponent(fecha)}`);
  }

  /** Ticket 1253: historial de versiones publicadas, publicación programada y quién publica. */
  versiones(id: string): Observable<RespuestaVersiones> {
    return this.get<RespuestaVersiones>(`/v1/sites/${encodeURIComponent(id)}/versiones`);
  }

  /** Ticket 1253 (F5-29·7): comentarios internos del sitio y «Pedir aprobación». */
  comentarios(id: string): Observable<{ success: boolean; data: ComentarioSitio[] }> {
    return this.get(`/v1/sites/${encodeURIComponent(id)}/comments`);
  }
  comentar(id: string, cuerpo: { text: string; kind?: 'comment' | 'approval_request'; parentId?: string; target?: { kind: 'site' | 'page'; pageId?: string } }): Observable<{ success: boolean; data: ComentarioSitio }> {
    return this.post(`/v1/sites/${encodeURIComponent(id)}/comments`, cuerpo);
  }
  resolverComentario(id: string, cid: string): Observable<{ success: boolean; data: ComentarioSitio }> {
    return this.post(`/v1/sites/${encodeURIComponent(id)}/comments/${encodeURIComponent(cid)}/resolve`, {});
  }

  /** Ticket 1251 (TX-38): eventos de una sesión de ronda de usabilidad (solo con consentimiento). */
  registrarUsabilidad(cuerpo: { consentimiento: true; ronda: string; sesion: string; sitioId?: string; eventos: { paso: string; ms: number; codigo?: string }[] }): Observable<unknown> {
    return this.postSinLoader('/v1/sites/usabilidad', cuerpo);
  }

  /** Ticket 1253 (F5-29·4): qué cambiaría al restaurar esa versión, frente a lo publicado. Solo lectura. */
  compararVersion(id: string, vid: string): Observable<Respuesta<ComparacionVersion>> {
    return this.get<Respuesta<ComparacionVersion>>(`/v1/sites/${encodeURIComponent(id)}/versiones/${encodeURIComponent(vid)}/comparar`);
  }

  /** D-518 (F5-29·6): devuelve al borrador uno guardado antes de restaurar (no publica). */
  recuperarBorrador(id: string, vid: string): Observable<Respuesta<null>> {
    return this.post<Respuesta<null>>(`/v1/sites/${encodeURIComponent(id)}/versiones/${encodeURIComponent(vid)}/al-borrador`, {});
  }

  restaurarVersion(id: string, vid: string): Observable<Respuesta<{ slug: string; publishedAt: string }>> {
    return this.post<any>(`/v1/sites/${encodeURIComponent(id)}/versiones/${encodeURIComponent(vid)}/restaurar`, {});
  }

  programarPublicacion(id: string, cuerpo: { fecha?: string; cancelar?: boolean }): Observable<Respuesta<{ fecha: string; por: string }>> {
    return this.post<any>(`/v1/sites/${encodeURIComponent(id)}/programar`, cuerpo);
  }

  guardarRolesPublicar(id: string, rolesPublicar: string[]): Observable<Respuesta<any>> {
    return this.put<any>("/v1/sites/edit", { id, rolesPublicar });
  }

  /** Ticket 1247: enlace privado del borrador (72 h) para verlo en el celular o compartirlo. */
  vistaCompartible(id: string): Observable<Respuesta<{ url: string; horas: number }>> {
    return this.get<Respuesta<{ url: string; horas: number }>>(`/v1/sites/${encodeURIComponent(id)}/vista-compartible`);
  }

  /**
   * PLAN-V2 T04: la ruta firmada de la Vista fiel del borrador guardado (vence en 15 minutos y solo se deja incrustar
   * en este editor). `pagina` es la ruta de una página propia; vacía, el inicio. La ruta va sin servidor: el editor la
   * carga del mismo backend al que le habla.
   */
  vistaFiel(id: string, pagina = ""): Observable<Respuesta<{ ruta: string; minutos: number }>> {
    const consulta = pagina ? `?pagina=${encodeURIComponent(pagina)}` : "";
    return this.get<Respuesta<{ ruta: string; minutos: number }>>(`/v1/sites/${encodeURIComponent(id)}/vista-fiel${consulta}`);
  }

  /**
   * Genera (o rota, que es la forma de revocar) el link de acceso personal de
   * un cliente a las tiendas publicadas: con él, el cliente ve los precios de
   * SU lista en toda la tienda.
   */
  generarAccesoCliente(clienteCd: string): Observable<
    Respuesta<{
      cliente: string;
      categoria: string | null;
      links: { sitio: string; slug: string; url: string }[];
      aviso?: string;
    }>
  > {
    return this.post<any>("/v1/sites/acceso-cliente", { clienteCd });
  }

  /** D-691: tipos de cliente de la empresa (los mismos de los precios por tipo). */
  tiposDeCliente(): Observable<{ id: string; nombre: string; activo?: boolean }[]> {
    return this.get<any>("/v1/tipos-precios/active");
  }

  /** D-691: solicitudes de tipo de cliente que llegaron desde la tienda y están por revisar. */
  solicitudesDeTipo(): Observable<Respuesta<SolicitudTipoCliente[]>> {
    return this.get<any>("/v1/sites/solicitudes-tipo");
  }

  resolverSolicitudDeTipo(clienteCd: string, accion: "aprobar" | "rechazar"): Observable<Respuesta<unknown>> {
    return this.post<any>(`/v1/sites/solicitudes-tipo/${encodeURIComponent(clienteCd)}`, { accion });
  }

  kitDeMarca(): Observable<Respuesta<KitDeMarca>> {
    return this.get<Respuesta<KitDeMarca>>("/v1/companies/brand-kit");
  }

  guardarKitDeMarca(kit: Partial<KitDeMarca>): Observable<Respuesta<KitDeMarca>> {
    return this.put<Respuesta<KitDeMarca>>("/v1/companies/brand-kit", kit);
  }

  /**
   * Sube una imagen y devuelve su URL. Va por `/v1/media/upload`, que escribe
   * en Storage con el Admin SDK: el navegador no tiene sesión de Firebase Auth
   * y subir directo daría 403.
   */
  /**
   * Busca productos del comercio para el selector. Reusa el buscador que ya
   * existe (`/v1/productos/search/quick`), que filtra por empresa, inyecta el
   * stock real desde `inventory` y exige dos caracteres como mínimo.
   */
  buscarProductos(termino: string, pagina = 1): Observable<RespuestaProductos> {
    const params = [
      `q=${encodeURIComponent(termino)}`,
      "searchBy=general",
      "limit=24",
      `page=${pagina}`,
    ].join("&");
    return this.get<RespuestaProductos>(`/v1/productos/search/quick?${params}`);
  }

  /** Resuelve los productos ya elegidos, para mostrarlos al abrir el selector. */
  productosPorIds(ids: string[]): Observable<RespuestaProductos> {
    return this.post<RespuestaProductos>("/v1/productos/by-ids", { ids });
  }

  /** Igual que `subirImagen`, sin la pantalla de carga global (el chat "Con IA" muestra su propio avance). */
  subirImagenEnSegundoPlano(
    archivo: File,
    carpeta = "Sitios"
  ): Observable<{ success: boolean; url?: string; path?: string; error?: string; ancho?: number; alto?: number }> {
    const datos = new FormData();
    datos.append("file", archivo);
    datos.append("carpeta", carpeta);
    return this.postSinLoader<{ success: boolean; url?: string; path?: string; error?: string; ancho?: number; alto?: number }>(
      "/v1/media/upload",
      datos
    );
  }

  /**
   * Retoque con IA del editor de fotos (D-878): quitar el fondo, borrar lo pintado o ampliar. Devuelve la foto
   * nueva sin guardarla; se sube con `subirImagen` cuando la persona la acepta.
   */
  retocarFoto(accion: "fondo" | "borrar" | "ampliar", foto: Blob, mascara?: Blob): Observable<{ success: boolean; imagen?: string; restantes?: number; error?: string }> {
    const datos = new FormData();
    datos.append("accion", accion);
    datos.append("file", foto, "foto.jpg");
    if (mascara) datos.append("mascara", mascara, "mascara.png");
    return this.postSinLoader<{ success: boolean; imagen?: string; restantes?: number; error?: string }>("/v1/media/foto-ia", datos);
  }

  subirImagen(
    archivo: File,
    carpeta = "Sitios"
  ): Observable<{ success: boolean; url?: string; path?: string; error?: string; ancho?: number; alto?: number }> {
    const datos = new FormData();
    datos.append("file", archivo);
    datos.append("carpeta", carpeta);
    return this.post<{ success: boolean; url?: string; path?: string; error?: string; ancho?: number; alto?: number }>(
      "/v1/media/upload",
      datos
    );
  }
}
