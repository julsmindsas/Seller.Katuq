import { Component } from '@angular/core';
import { TourService } from '../../shared/services/tour.service';

/** Ayuda de Ventas TAT (ticket 1542): qué hace cada pantalla, lista de arranque y recorrido guiado. */
@Component({
  selector: 'app-tat-ayuda',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina">
  <header class="cfg-cabeza"><div class="cfg-cabeza__textos"><span class="cfg-eyebrow">Ventas TAT</span><h1 class="cfg-titulo">Cómo funciona</h1>
    <p class="cfg-sub">Venta tienda a tienda: preventa y autoventa, cobro de cartera, devoluciones y liquidación.</p></div>
    <div class="cfg-acciones"><button class="cfg-btn" type="button" (click)="recorrido()">Ver recorrido guiado</button></div></header>
  <section class="cfg-card" id="tat-pasos"><p class="cfg-card__titulo">Para arrancar (administrador)</p>
    <ol class="tat-lista">
      <li class="tat-cuadro">1. En <strong>Configurar rutas → Aviso legal</strong> confirma que tienes las autorizaciones firmadas de ubicación y datos personales.</li>
      <li class="tat-cuadro">2. Crea los <strong>roles</strong> (vendedor, repartidor, supervisor) dándoles las pantallas «Mi ruta», «Reparto de ruta» o «Tablero de rutas».</li>
      <li class="tat-cuadro">3. Crea la <strong>ruta</strong>: zonas, días, modo (preventa, autoventa o mixta), responsables y, si vende del carro, su bodega de vehículo.</li>
      <li class="tat-cuadro">4. Carga el <strong>plan de visitas</strong> desde Excel (plantilla en la pestaña Plan) o tienda por tienda.</li>
      <li class="tat-cuadro">5. Ajusta las <strong>reglas</strong> (radio de llegada, pedido mínimo, crédito) y los <strong>motivos</strong> de no venta y devolución.</li>
      <li class="tat-cuadro">6. Prueba un día con un vendedor y revisa la liquidación antes de abrirlo a todos.</li>
    </ol></section>
  <section class="cfg-card" id="tat-dia"><p class="cfg-card__titulo">El día del vendedor</p>
    <ol class="tat-lista">
      <li class="tat-cuadro">Iniciar jornada → «Llegué» en cada tienda (se guarda tu ubicación solo en ese momento) → tomar pedido, cobrar o registrar «no hubo venta» → «Salí».</li>
      <li class="tat-cuadro">Con vehículo: carga el carro por la mañana y cuenta el sobrante al final. El supervisor aprueba la liquidación.</li>
      <li class="tat-cuadro">Si la señal falla, no repitas: el servidor reconoce el mismo toque y no duplica cobros ni cargues. Reintenta cuando vuelva la señal.</li>
    </ol></section>
</div>`,
})
export class AyudaComponent {
  constructor(private tour: TourService) {}
  recorrido(): void {
    this.tour.startTour('ventas-tat', {
      steps: [
        { element: '#tat-pasos', title: 'Lista de arranque', description: 'Estos seis pasos dejan la operación lista. El aviso legal es el primero.' },
        { element: '#tat-dia', title: 'El día del vendedor', description: 'Iniciar jornada, llegar, vender o cobrar, salir y terminar el día.' },
      ],
    });
  }
}
