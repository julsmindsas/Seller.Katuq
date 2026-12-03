import { Component } from '@angular/core';

import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import {
  consolaWhatsappActiva,
  puedeAdministrarNumeros,
  rolDeLaSesion,
} from '../../../shared/services/messaging/consola-whatsapp-acceso';
import { NavService } from '../../../shared/services/nav.service';

/**
 * Integraciones › Canales de atención (ticket 1660). Reúne la configuración de los chats que estaba repartida:
 * - canales conectados: la ventana de WhatsApp Business (`/integrations?abrir=whatsapp_kapso`) y las redes
 *   (`/integrations/meta`);
 * - Opttia: el bot de pedidos vive en esa misma ventana de WhatsApp Business (antes también se abría desde
 *   «¿Dónde vendes?» › «Pedidos por WhatsApp»);
 * - la consola de WhatsApp (números, plantillas y registro), que salió del buzón;
 * - la configuración de la atención (colas y horarios, mensajes automáticos, motivos de cierre, etiquetas,
 *   respuestas rápidas y reglas), que estaba abajo de la pestaña Equipo de la bandeja;
 * - el consumo y el saldo (el mismo medidor de Configuración › Notificaciones).
 * Los avisos de pedidos se quedan en Configuración › Notificaciones.
 *
 * Solo cambia dónde están y cómo se llega: cada tarjeta abre la pantalla de siempre, que pide lo de siempre.
 */
@Component({
  selector: 'app-canales-atencion',
  templateUrl: './canales-atencion.component.html',
  styleUrls: ['./canales-atencion.component.scss'],
})
export class CanalesAtencionComponent {
  readonly rutas = NavService.RUTAS_COMUNICACIONES;
  /** Abre la ventana de WhatsApp Business del listado de Integraciones (D-500, `?abrir=`). */
  readonly abrirWhatsapp = { abrir: 'whatsapp_kapso' };
  /** Configuración › Notificaciones: solo se enlaza si el rol puede abrirla. */
  readonly avisosVisibles: boolean;

  constructor(
    private readonly features: CompanyFeaturesService,
    nav: NavService,
  ) {
    this.avisosVisibles = nav.pantallaPermitida('/notificaciones');
  }

  /** Consola de WhatsApp (D-707): con sus banderas y para la familia Administrador, como su guard. */
  get consolaVisible(): boolean {
    return consolaWhatsappActiva(this.features) && puedeAdministrarNumeros();
  }

  /** Configuración de la atención: con la bandeja única y para quien coordina (el servidor decide quién edita). */
  get atencionVisible(): boolean {
    return this.features.isEnabled('bandejaUnica') && NavService.coordinaAtencion(rolDeLaSesion());
  }

  /** D-709: con TikTok encendido la tarjeta de redes lo nombra. */
  get tiktok(): boolean {
    return this.features.isEnabled('tiktokMensajes');
  }
}
