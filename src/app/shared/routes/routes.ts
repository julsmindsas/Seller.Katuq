import { Routes } from "@angular/router";
import { AuthGuard } from "../guards/auth.guard"; // Importar el guard
import { AdminGuard } from "../guard/admin.guard"; // Importar AdminGuard
import { SubscriptionGuard } from "../guards/subscription.guard"; // Importar SubscriptionGuard
import { InicioGuard } from "../guards/inicio.guard";
import { KuvoGuard } from "../../components/kuvo/kuvo.guard";
import { CentroAyudaGuard } from "../../components/centro-de-ayuda/centro-ayuda.guard";
import { PlataformaUiGuard } from "../../components/plataforma/servicios/plataforma-ui.guard";
import { ConsolaWhatsappGuard } from "../services/messaging/consola-whatsapp-acceso";
import { TiktokMensajesGuard } from "../../components/notificaciones/meta-inbox/tiktok-mensajes.guard";
import { BandejaUnicaGuard } from "../../components/notificaciones/bandeja/bandeja-unica.guard";
import { SinAccesoComponent } from "../components/sin-acceso/sin-acceso.component";
import { vistaBandejaMatcher } from "./comunicaciones.rutas";

import { MensajerosIndependientesGuard } from "../../components/mensajeros-independientes/mensajeros-independientes.guard";

export const content: Routes = [
  {
    // Solicitudes de mensajeros independientes: solo el Super Administrador de la operadora.
    // El guardia evita mostrar la pantalla a los demás; el candado real es del backend (403).
    path: "mensajeros-independientes",
    loadChildren: () =>
      import("../../components/mensajeros-independientes/mensajeros-independientes.module").then(
        (m) => m.MensajerosIndependientesModule,
      ),
    canActivate: [AuthGuard, MensajerosIndependientesGuard],
  },
  {
    // Domicilios: el comercio monta sus entregas (a mano o por archivo), las sigue y administra su
    // integración por API. La pestaña Integración la cierra el backend (403) a quien no es administrador.
    path: "domicilios",
    loadChildren: () =>
      import("../../components/domicilios/domicilios.module").then(
        (m) => m.DomiciliosModule,
      ),
    canActivate: [AuthGuard],
  },
  // Ticket 1637: a donde lleva MenuRolGuard cuando el rol no tiene la pantalla.
  { path: "sin-acceso", component: SinAccesoComponent, canActivate: [AuthGuard] },
  {
    path: "sample-page",
    loadChildren: () =>
      import("../../components/sample/sample.module").then(
        (m) => m.SampleModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "maestros",
    loadChildren: () =>
      import("../../components/maestros/maestros.module").then(
        (m) => m.MaestrosModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // D-890: Mi panel de ventas. No está en el menú de roles: lo abre cualquiera con sesión y el backend filtra por el token.
    path: "mi-panel",
    loadChildren: () =>
      import("../../components/mi-panel/mi-panel.module").then(
        (m) => m.MiPanelModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "usuarios",
    loadChildren: () =>
      import("../../components/usuarios/usuarios.module").then(
        (m) => m.UsuariosModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "productos",
    loadChildren: () =>
      import("../../components/productos/productos.module").then(
        (m) => m.ProductosModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // Creación rápida. Es un módulo aparte y NO reemplaza a crearProductos: se
    // habilita por empresa agregando este path al array `menus` del rol, igual
    // que cualquier otro módulo.
    path: "productos/crear-rapido",
    loadChildren: () =>
      import(
        "../../components/productos/crear-producto-lite/crear-producto-lite.module"
      ).then((m) => m.CrearProductoLiteModule),
    canActivate: [AuthGuard],
  },
  {
    path: "productos/crearProductos",
    loadChildren: () =>
      import(
        "../../components/productos/crear-productos/crear-productos.module"
      ).then((m) => m.ProductosModule),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "usuarios/crearUsuario",
    loadChildren: () =>
      import(
        "../../components/usuarios/crear-usuarios/crear-usuarios.module"
      ).then((m) => m.CrearUsuariosModule),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "rol",
    loadChildren: () =>
      import("../../components/rol/rol.module").then((m) => m.RolModule),
    // canActivate: [AuthGuard] // Agregar el guard
  },
  {
    path: "empresas",
    loadChildren: () =>
      import("../../components/empresas/empresas.module").then(
        (m) => m.EmpresasModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // D-700: métricas de plataforma del superadmin. El servidor es quien autoriza; el guard de UI solo ayuda a navegar.
    path: "plataforma",
    loadChildren: () =>
      import("../../components/plataforma/plataforma.module").then(
        (m) => m.PlataformaModule,
      ),
    canActivate: [AuthGuard, PlataformaUiGuard],
  },
  {
    path: "proceso",
    loadChildren: () =>
      import("../../components/proceso/proceso.module").then(
        (m) => m.ProcesoModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "extras",
    loadChildren: () =>
      import("../../components/extras/extras.module").then(
        (m) => m.ExtrasModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "empresas/crearEmpresa",
    loadChildren: () =>
      import(
        "../../components/empresas/crearEmpresa/crear-empresa/crear-empresa.module"
      ).then((m) => m.CrearEmpresasModule),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // Editar tiene DIRECCIÓN PROPIA. Antes crear y editar compartían la misma
    // URL y lo que las distinguía viajaba en IndexedDB: no se podía recargar ni
    // compartir el enlace de una edición, y si ese almacén fallaba el formulario
    // abría en blanco sobre una empresa real.
    path: "empresas/editar/:id",
    loadChildren: () =>
      import(
        "../../components/empresas/crearEmpresa/crear-empresa/crear-empresa.module"
      ).then((m) => m.CrearEmpresasModule),
    canActivate: [AuthGuard],
  },
  // {
  //   path: 'roles/crearRol',
  //   loadChildren: () => import('../../components/rol/crear-rol/crear-rol.module').then(m => m.CrearRolModule),
  //   canActivate: [AuthGuard] // Agregar el guard
  // },
  {
    path: "formasEntrega",
    loadChildren: () =>
      import("../../components/formas-entrega/formas-entrega.module").then(
        (m) => m.FormasEntregaModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "ventas",
    loadChildren: () =>
      import("../../components/ventas/ventas.module").then(
        (m) => m.VentasModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "cotizaciones",
    loadChildren: () =>
      import("../../components/cotizaciones/cotizaciones.module").then(
        (m) => m.CotizacionesModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "dashboards", // Ruta existente para el dashboard principal
    loadChildren: () =>
      import("../../components/dashboard/dashboard.module").then(
        (m) => m.DashboardModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "pos",
    loadChildren: () =>
      import("../../components/pos/pos.module").then((m) => m.PosModule),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "tiempoentrega",
    loadChildren: () =>
      import("../../components/tiempos-entrega/tiempoentrega.module").then(
        (m) => m.TiempoEntregaModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "categorias",
    loadChildren: () =>
      import("../../components/ecomerce/categorias/categorias.module").then(
        (m) => m.CategoriasModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "ecommerce",
    loadChildren: () =>
      import("../../components/ecomerce/ecommerce.module").then(
        (m) => m.EcommeceModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "kuvo",
    loadComponent: () => import("../../components/kuvo/kuvo.component").then((m) => m.KuvoComponent),
    canActivate: [AuthGuard, KuvoGuard],
  },
  {
    // Builder de landings y tiendas (D-173/D-174). La página que se publica es
    // pública y vive fuera de aquí, en /s/:slug.
    path: "sitios",
    loadChildren: () =>
      import("../../components/sitios/sitios.module").then((m) => m.SitiosModule),
    canActivate: [AuthGuard],
  },
  {
    // Modo agencia (ticket 1253): «Mis comercios» y «Accesos de agencia». Módulo lazy; el servidor decide los permisos.
    path: "agencia",
    loadChildren: () =>
      import("../../components/agencia/agencia.module").then((m) => m.AgenciaModule),
    canActivate: [AuthGuard],
  },
  {
    // «Traer mi tienda» (F5-30): módulo lazy; la bandera storeMigrationImport y el rol los exige
    // MigracionTiendaGuard dentro de la ruta.
    path: "migrar-tienda",
    loadChildren: () =>
      import("../../components/migracion-tienda/migracion-tienda.routing").then(
        (m) => m.MIGRACION_TIENDA_ROUTES,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "produccion",
    loadChildren: () =>
      import("../../components/produccion/produccion.module").then(
        (m) => m.ProduccionModule,
      ),
    canActivate: [AuthGuard, SubscriptionGuard],
    data: { requiresPremium: true },
  },
  {
    path: "despachos",
    loadChildren: () =>
      import("../../components/despachos/despachos.module").then(
        (m) => m.DespachosModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // D-354: sin "Centro de operaciones" en los menús del rol, la pantalla dice "no disponible".
    path: "centro-operaciones",
    loadChildren: () =>
      import("../../components/centro-operaciones/centro-operaciones.module").then(
        (m) => m.CentroOperacionesModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    // D-381: sin "En vivo" en los menús del rol, la pantalla dice "no disponible".
    // `en-vivo/katuq` (toda la plataforma) lo cierra el backend por el token de Julsmind.
    path: "en-vivo",
    loadChildren: () =>
      import("../../components/en-vivo/en-vivo.module").then(
        (m) => m.EnVivoModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "chat",
    loadChildren: () =>
      import("../../components/chat/chat.module").then((m) => m.ChatModule),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "inventario",
    loadChildren: () =>
      import("../../components/inventarios/inventario.module").then(
        (m) => m.InventarioCatalogoModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    // Compras: dominio propio. Separado de inventario porque al recibir escribe
    // el costo del producto, y mezclarlos borronea esa frontera.
    path: "compras",
    loadChildren: () =>
      import("../../components/compras/compras.module").then(
        (m) => m.ComprasModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "lista-precios",
    loadChildren: () =>
      import("../../components/lista-precios/lista-precios.module").then(
        (m) => m.ListaPreciosModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "picking-packing",
    loadChildren: () =>
      import("../../components/picking-packing/picking-packing.module").then(
        (m) => m.PickingPackingModule,
      ),
    canActivate: [AuthGuard],
  },
  {
    path: "tesoreria",
    loadChildren: () =>
      import("../../components/tesoreria/tesoreria.module").then(
        (m) => m.TesoreriaModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Tesorería" },
  },
  {
    path: "cartera",
    loadChildren: () =>
      import("../../components/cartera/cartera.module").then(
        (m) => m.CarteraModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Cartera (CxC)" },
  },
  {
    path: "facturacion-electronica",
    loadChildren: () =>
      import("../../components/facturacion-electronica/facturacion-electronica.module").then(
        (m) => m.FacturacionElectronicaModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Facturación electrónica" },
  },
  {
    path: "contabilidad",
    loadChildren: () =>
      import("../../components/contabilidad/contabilidad.module").then(
        (m) => m.ContabilidadModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Contabilidad" },
  },
  {
    path: "soporte",
    loadChildren: () =>
      import("../../components/soporte/soporte.module").then(
        (m) => m.SoporteModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "misTickets",
    loadChildren: () =>
      import("../../components/soporte/mis-tickets/mis-tickets.module").then(
        (m) => m.MisTicketsModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },
  {
    path: "misIdeas",
    loadChildren: () =>
      import("../../components/soporte/mis-ideas/mis-ideas.module").then(
        (m) => m.MisIdeasModule,
      ),
    canActivate: [AuthGuard], // Agregar el guard
  },

  {
    // D-386 y D-575: el inicio es "En vivo" (Julsmind: "Katuq en vivo"; comercio: su "En vivo").
    path: "welcome",
    loadChildren: () =>
      import("../../welcome/welcome.module").then((m) => m.WelcomeModule),
    canActivate: [AuthGuard, InicioGuard],
  },
  {
    path: "superadmin", // Ruta correcta para superadmin
    loadChildren: () =>
      import("../../components/superadmin/superadmin.module").then(
        (m) => m.SuperadminModule,
      ), // Apuntar al módulo correcto
    canActivate: [AdminGuard], // Usar AdminGuard como estaba previsto
  },
  // ─── Comunicaciones (ticket 1660) ───
  // Las rutas de antes (/notificaciones/...) redirigen aquí; el permiso de cada pantalla sigue siendo el de su
  // buzón (NavService.comunicacionesPermitidas): los roles no cambian. Van ANTES de "integrations", que se
  // tragaría /integrations/canales-de-atencion/...
  //
  // Bandeja, Supervisión, Informes y la configuración de la atención: el MISMO componente desde una sola ruta,
  // para que pasar de una a otra conserve la lista y el chat abierto (ver comunicaciones.rutas.ts). Solo con la
  // bandera `bandejaUnica`; sin ella vuelve al buzón de WhatsApp.
  {
    matcher: vistaBandejaMatcher,
    loadChildren: () =>
      import("../../components/notificaciones/bandeja/bandeja.module").then((m) => m.BandejaModule),
    canActivate: [AuthGuard, BandejaUnicaGuard],
    data: { title: "Chats" },
  },
  {
    path: "comunicaciones/whatsapp",
    loadChildren: () =>
      import("../../components/notificaciones/whatsapp-inbox/whatsapp-inbox.module").then((m) => m.WhatsappInboxModule),
    canActivate: [AuthGuard],
    data: { title: "Chats de WhatsApp" },
  },
  // Pedidos Opttia (antes la pestaña Pedidos del buzón de WhatsApp): el mismo buzón, abierto en esa vista.
  {
    path: "comunicaciones/pedidos-opttia",
    loadChildren: () =>
      import("../../components/notificaciones/whatsapp-inbox/whatsapp-inbox.module").then((m) => m.WhatsappInboxModule),
    canActivate: [AuthGuard],
    data: { title: "Pedidos Opttia", vistaWhatsapp: "pedidos" },
  },
  {
    path: "comunicaciones/instagram/inbox",
    loadChildren: () =>
      import("../../components/notificaciones/meta-inbox/meta-inbox.module").then((m) => m.MetaInboxModule),
    canActivate: [AuthGuard],
    data: { title: "Chats de Instagram" },
  },
  {
    path: "comunicaciones/facebook/inbox",
    loadChildren: () =>
      import("../../components/notificaciones/meta-inbox/meta-inbox.module").then((m) => m.MetaInboxModule),
    canActivate: [AuthGuard],
    data: { title: "Chats de Facebook" },
  },
  // Buzón de TikTok (D-709): solo con la bandera `tiktokMensajes`; sin ella vuelve al buzón de WhatsApp.
  {
    path: "comunicaciones/tiktok/inbox",
    loadChildren: () =>
      import("../../components/notificaciones/meta-inbox/meta-inbox.module").then((m) => m.MetaInboxModule),
    canActivate: [AuthGuard, TiktokMensajesGuard],
    data: { title: "Chats de TikTok" },
  },
  // Consola de WhatsApp (D-707): Números, Plantillas y Registro, ahora en Integraciones › Canales de atención.
  // Con la bandera `whatsappConsola` y solo para la familia Administrador (ConsolaWhatsappGuard).
  {
    path: "integrations/canales-de-atencion/whatsapp",
    loadChildren: () =>
      import("../../components/notificaciones/whatsapp-inbox/consola/whatsapp-consola.module").then((m) => m.WhatsappConsolaModule),
    canActivate: [AuthGuard, ConsolaWhatsappGuard],
    data: { title: "WhatsApp: números y plantillas" },
  },
  // Integraciones › Canales de atención: la configuración de los chats en un solo lugar.
  {
    path: "integrations/canales-de-atencion",
    loadChildren: () =>
      import("../../components/integrations/canales-atencion/canales-atencion.module").then((m) => m.CanalesAtencionModule),
    canActivate: [AuthGuard],
    data: { title: "Canales de atención" },
  },
  {
    path: "integrations",
    loadChildren: () =>
      import("../../components/integrations/integrations.module").then(
        (m) => m.IntegrationsModule,
      ),
    canActivate: [AuthGuard],
    // Freemium permite 1 integración (límite validado en backend)
  },
  {
    path: "flows",
    loadChildren: () =>
      import("../../components/flows/flows.module").then(
        (m) => m.FlowsModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Automatizaciones" },
  },
  {
    path: "dropshipping",
    loadChildren: () =>
      import("../../components/dropshipping/dropshipping.module").then(
        (m) => m.DropshippingModule,
      ),
    canActivate: [AuthGuard, SubscriptionGuard],
    data: { title: "Dropshipping", requiresPremium: true },
  },
  {
    path: "crm",
    loadChildren: () =>
      import("../../components/crm/crm.module").then((m) => m.CrmModule),
    canActivate: [AuthGuard],
    data: { title: "CRM" },
  },
  // Módulo NPS por comercio (D-490): Resultados, Encuestas y Seguimiento. Los datos los
  // limita el servidor por empresa y rol; el menú lo muestra con la bandera `npsModulo`.
  {
    path: "nps",
    loadChildren: () =>
      import("../../components/nps/nps.module").then((m) => m.NpsModule),
    canActivate: [AuthGuard],
    data: { title: "NPS" },
  },
  // Ticket 1320, Fase 2: mesa de ayuda de los clientes finales del comercio (aparte de Soporte).
  {
    path: "mesa-de-ayuda",
    loadComponent: () => import("../../components/mesa-de-ayuda/mesa-ayuda.component").then((m) => m.MesaAyudaComponent),
    canActivate: [AuthGuard],
    data: { title: "Mesa de ayuda" },
  },
  // Ticket 1620: lista completa de configuración del comercio (y, para el equipo de Katuq, por comercio).
  {
    path: "lista-de-configuracion",
    loadChildren: () =>
      import("../../components/lista-configuracion/lista-configuracion.module").then((m) => m.ListaConfiguracionModule),
    canActivate: [AuthGuard],
    data: { title: "Lista de configuración" },
  },
  // Centro de ayuda, fase 1 (D-628): artículos de Katuq y de la empresa, y su administración para Julsmind.
  // Exige la bandera `centroDeAyuda` (CentroAyudaGuard); el servidor responde 403 sin ella.
  {
    path: "centro-de-ayuda",
    loadChildren: () =>
      import("../../components/centro-de-ayuda/centro-ayuda.module").then((m) => m.CentroAyudaModule),
    canActivate: [AuthGuard, CentroAyudaGuard],
    data: { title: "Centro de ayuda" },
  },
  {
    // Agenda de servicios (D-491). Además de la sesión, exige la bandera `serviceAgenda` (AgendaGuard).
    path: "agenda",
    loadChildren: () =>
      import("../../components/agenda/agenda.module").then((m) => m.AgendaModule),
    canActivate: [AuthGuard],
    data: { title: "Agenda" },
  },
  // Ticket 1660: las pantallas de Comunicaciones se mudaron a /comunicaciones y la consola de WhatsApp a
  // Integraciones › Canales de atención. Cada ruta de antes sigue abriendo lo mismo (avisos push, correos,
  // marcadores y la app). Son redirecciones RELATIVAS a propósito: en Angular 14 una absoluta («/...») bota los
  // parámetros de la dirección (`?chat=`, `?lineId=`, `?linea=`). Van ANTES de "notificaciones" (que se tragaría
  // cualquier dirección que empiece así) y sin guard propio: la ruta nueva aplica los de siempre.
  { path: "notificaciones/bandeja", redirectTo: "comunicaciones/bandeja", pathMatch: "full" },
  { path: "notificaciones/whatsapp/inbox", redirectTo: "comunicaciones/whatsapp/inbox", pathMatch: "full" },
  { path: "notificaciones/whatsapp/inbox/:phoneHash", redirectTo: "comunicaciones/whatsapp/inbox/:phoneHash", pathMatch: "full" },
  { path: "notificaciones/whatsapp/consola", redirectTo: "integrations/canales-de-atencion/whatsapp", pathMatch: "full" },
  { path: "notificaciones/whatsapp/consola/:seccion", redirectTo: "integrations/canales-de-atencion/whatsapp/:seccion", pathMatch: "full" },
  { path: "notificaciones/instagram/inbox", redirectTo: "comunicaciones/instagram/inbox", pathMatch: "full" },
  { path: "notificaciones/facebook/inbox", redirectTo: "comunicaciones/facebook/inbox", pathMatch: "full" },
  { path: "notificaciones/tiktok/inbox", redirectTo: "comunicaciones/tiktok/inbox", pathMatch: "full" },
  {
    path: "notificaciones",
    loadChildren: () =>
      import("../../components/notificaciones/notificaciones.module").then(
        (m) => m.NotificacionesModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Notificaciones" },
  },
  {
    path: "marketing",
    loadChildren: () =>
      import("../../modules/marketing/marketing.module").then(
        (m) => m.MarketingModule,
      ),
    canActivate: [AuthGuard],
    data: { title: "Marketing" },
  },
];
