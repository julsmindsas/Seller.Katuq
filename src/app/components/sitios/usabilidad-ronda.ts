import Swal from "sweetalert2";
import { SitiosService } from "./sitios.service";

/**
 * Ticket 1251 (TX-38): medición de una ronda de pruebas de usabilidad del editor.
 *
 * Solo se activa si el enlace trae `?ronda=<código>` (por ejemplo `?ronda=R1-B02`), lo entrega quien dirige la ronda.
 * Antes de medir nada se pide el consentimiento de la persona en pantalla; si dice que no, no se registra nada.
 * Se guardan solo pasos de una lista cerrada, el tiempo en que ocurrieron y el código de un error: nunca textos,
 * nombres, correos ni el contenido de la página. Sin el parámetro, esta clase no hace nada.
 */
const RE_RONDA = /^[A-Za-z0-9]{1,12}(-[A-Za-z0-9]{1,12}){0,2}$/;
const CLAVE_CONSENTIMIENTO = "kq_ronda_consentimiento";

export class UsabilidadRonda {
  private activa = false;
  private ronda = "";
  private sesion = "";
  private t0 = 0;
  private cola: { paso: string; ms: number; codigo?: string }[] = [];
  private ultimoPaso = "";
  private reloj: any = null;

  constructor(private service: SitiosService, private sitioId: string) {}

  /** Lee el enlace, pide el consentimiento y, si lo da, empieza a medir. */
  async iniciar(): Promise<void> {
    let ronda = "";
    try { ronda = new URLSearchParams(window.location.search).get("ronda") || ""; } catch { return; }
    if (!RE_RONDA.test(ronda)) return;
    // Un consentimiento por pestaña y por código: no se vuelve a preguntar al recargar.
    const previo = sessionStorage.getItem(CLAVE_CONSENTIMIENTO);
    let acepto = previo === `${ronda}:si`;
    if (previo !== `${ronda}:si` && previo !== `${ronda}:no`) {
      const r = await Swal.fire({
        title: "Prueba de uso del editor",
        text: "Estás en una prueba para mejorar el editor. Mediremos cuánto tardas en cada paso y si algo falla. No guardamos tu contenido, tus datos personales ni lo que escribes. ¿Aceptas?",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Sí, acepto",
        cancelButtonText: "No, gracias",
        confirmButtonColor: "#5F3FE0",
      });
      acepto = !!r.isConfirmed;
      sessionStorage.setItem(CLAVE_CONSENTIMIENTO, `${ronda}:${acepto ? "si" : "no"}`);
    }
    if (!acepto) return;
    this.ronda = ronda;
    this.sesion = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    this.t0 = Date.now();
    this.activa = true;
    this.marcar("abrio_editor");
    this.reloj = setInterval(() => this.enviar(), 20000);
  }

  /** Anota un paso. Un mismo paso seguido no se repite; el tiempo corre desde que se abrió el editor. */
  marcar(paso: string, codigo?: string): void {
    if (!this.activa) return;
    if (paso === this.ultimoPaso && paso !== "error") return;
    this.ultimoPaso = paso;
    this.cola.push({ paso, ms: Date.now() - this.t0, ...(codigo ? { codigo } : {}) });
    if (paso === "publico" || paso === "abandono") this.enviar();
  }

  private enviar(): void {
    if (!this.activa || !this.cola.length) return;
    const eventos = this.cola.splice(0, 40);
    this.service.registrarUsabilidad({ consentimiento: true, ronda: this.ronda, sesion: this.sesion, sitioId: this.sitioId, eventos })
      .subscribe({ error: () => { /* es medición: nunca estorba al editor */ } });
  }

  /** Al salir del editor: lo que queda se manda y, si no publicó, queda «abandono». */
  terminar(publico: boolean): void {
    if (!this.activa) return;
    if (!publico) this.marcar("abandono");
    this.enviar();
    if (this.reloj) clearInterval(this.reloj);
    this.activa = false;
  }
}
