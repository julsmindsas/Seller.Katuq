import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { BaseService } from '../base.service';

export interface ComercioPublico { nombre: string; logo: string; color: string; whatsapp: string; correo: string; }
export interface PasarelaPublica { id: string; nombre: string; }
export interface ReciboCliente { paymentId: string; valor: number; fecha: string; formaPago: string; }
export interface DocumentoCliente {
  id: string; clase: 'factura' | 'pedido'; numero: string; factura: string; fecha: string; vence: string | null; total: number; pagado: number; saldo: number; enRevision: number; porPagar: number;
  estado: 'pendiente' | 'abonada' | 'vencida' | 'pagada' | 'anulada'; tienePdf: boolean; tieneXml: boolean; recibos: ReciboCliente[]; facturaSolicitada?: boolean;
  envio?: { estado: string; guia: string; transportadora: string; rastreo: string };
}
export interface CuentaCliente {
  nivel: 'documento' | 'cuenta'; comercio: ComercioPublico; cliente: { nombre: string; documento: string }; documentos: DocumentoCliente[]; porPagar: number;
  cotizaciones: Array<{ numero: string; fecha: string; vence: string; total: number; estado: string; token: string }>;
  pago: { enLinea: PasarelaPublica[]; abonos: boolean; minimo: number; metodos: Array<{ id: string; nombre: string; texto: string }> };
  modulos: { activo: boolean; pedidos?: boolean; cotizaciones?: boolean; facturas?: boolean; solicitudes?: boolean }; puedeEntrar: string[];
}
export type EstadoPago = 'abierto' | 'pendiente' | 'aprobado' | 'rechazado' | 'anulado' | 'cancelado' | 'por_revisar';
export interface ResultadoPago {
  id: string; comercio: ComercioPublico; estado: EstadoPago; valor: number; concepto: string; pasarela: string; medio: string; referencia: string; motivo: string; fecha: string; recibo: string; volver: string;
  pedido: { numero: string; fecha: string; entrega: string; productos: Array<{ nombre: string; cantidad: number }> } | null;
  pagar: { url?: string; sesion?: string; pruebas?: boolean } | null; escoger?: PasarelaPublica[];
}
export type AplicarPago = Array<{ id: string; valor: number }>;

interface Respuesta<T> { success: boolean; data: T; }
const RUTA = '/v1/mi-cuenta';

/** Cuenta del cliente y resultado del pago en línea (tickets 1282, 1731 y 1648). Público: manda la firma del enlace. */
@Injectable({ providedIn: 'root' })
export class CuentaClienteService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  ver(token: string): Observable<CuentaCliente> { return this.leer(`/${token}`); }
  pedirCodigo(token: string, contacto: number): Observable<{ enviadoA: string }> { return this.enviar(`/${token}/codigo`, { contacto }); }
  entrar(token: string, codigo: string): Observable<{ token: string; minutos: number }> { return this.enviar(`/${token}/entrar`, { codigo }); }
  pagar(token: string, pasarela: string, aplicar: AplicarPago): Observable<{ url: string; id: string }> { return this.enviar(`/${token}/pagar`, { pasarela, aplicar }); }
  comprobante(token: string, datos: { metodo: string; aplicar: AplicarPago; referencia: string; fecha: string; archivo: string; llave: string }): Observable<{ recibido: boolean; valor: number }> { return this.enviar(`/${token}/comprobante`, datos); }
  solicitar(token: string, datos: { tipo: string; id?: string; mensaje?: string; datos?: Record<string, string>; archivo?: string }): Observable<{ enviada: boolean }> { return this.enviar(`/${token}/solicitudes`, datos); }
  resultado(id: string, transaccion = ''): Observable<ResultadoPago> { return this.leer(`/pago/${encodeURIComponent(id)}${transaccion ? `?transaccion=${encodeURIComponent(transaccion)}` : ''}`); }
  escogerPasarela(id: string, pasarela: string): Observable<{ url: string }> { return this.enviar(`/pago/${encodeURIComponent(id)}/pasarela`, { pasarela }); }

  urlFactura(token: string, id: string, tipo: 'pdf' | 'xml'): string { return `${environment.urlApi}${RUTA}/${token}/factura/${tipo}?id=${encodeURIComponent(id)}`; }
  urlRecibo(token: string, paymentId: string): string { return `${environment.urlApi}${RUTA}/${token}/recibo/${encodeURIComponent(paymentId)}`; }

  private leer<T>(ruta: string): Observable<T> { return this.getSinLoader<Respuesta<T>>(RUTA + ruta).pipe(map((r) => r.data)); }
  private enviar<T>(ruta: string, cuerpo: unknown): Observable<T> { return this.postSinLoader<Respuesta<T>>(RUTA + ruta, cuerpo).pipe(map((r) => r.data)); }
}
