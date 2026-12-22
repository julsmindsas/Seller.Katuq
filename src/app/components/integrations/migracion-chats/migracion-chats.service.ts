import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from 'src/app/shared/services/base.service';

export type OrigenMigracion = 'hibot' | 'b2chat' | 'otro';

export interface EntradaMigracion {
  origen: OrigenMigracion;
  contactos: any[];
  etiquetas: any[];
  rapidas: any[];
  existentes: 'omitir' | 'completar';
  confirmar: boolean;
}

export interface ResumenMigracion {
  origen: OrigenMigracion;
  confirmado: boolean;
  contactos: {
    enArchivo: number;
    nuevos: number;
    yaExisten: number;
    repetidosEnArchivo: number;
    sinTelefonoNiCorreo: number;
    telefonoInvalido: number;
    accionExistentes: 'omitir' | 'completar';
  };
  etiquetasDeContacto: { nuevas: string[]; yaExisten: number; noCaben: number };
  etiquetasDeChat: { nuevas: string[]; yaExisten: number; noCaben: number };
  respuestasRapidas: { nuevas: string[]; yaExisten: number; conTextoDistinto: number; noCaben: number; invalidas: number; largas: number };
  muestra: { nombre: string; celular: string; correo: string; etiquetas: string[] }[];
  nota: string;
  loteId?: string;
  hecho?: { fichasCreadas: number; fichasCompletadas: number; etiquetasContacto: number; etiquetasChat: number; respuestasRapidas: number };
}

/** Importar contactos, etiquetas y respuestas rápidas de HiBot o B2Chat (tickets 1301 y 1700). Nunca envía mensajes. */
@Injectable({ providedIn: 'root' })
export class MigracionChatsService extends BaseService {
  revisarOImportar(e: EntradaMigracion): Observable<ResumenMigracion> {
    return this.post<ResumenMigracion>('/v1/messaging/atencion/migracion', e);
  }
}
