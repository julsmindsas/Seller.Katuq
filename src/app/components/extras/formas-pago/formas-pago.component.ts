import { Component, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { DatatableComponent, ColumnMode } from "@swimlane/ngx-datatable";
import { MaestroService } from 'src/app/shared/services/maestros/maestro.service';
import { DataStoreService } from 'src/app/shared/services/dataStoreService';
import Swal from 'sweetalert2';
import { canalesDeForma, resumenPaginas, textoClasificacion } from 'src/app/shared/utils/forma-pago';
@Component({
  selector: 'app-formas-pago',
  templateUrl: './formas-pago.component.html',
  styleUrls: ['./formas-pago.component.scss']
})
export class FormasPagoComponent implements OnInit {

  constructor(
    private service: MaestroService, 
    private router: Router,
    private dataStore: DataStoreService
  ) { this.cargarDatos() }
  @ViewChild(DatatableComponent, { static: false }) table: DatatableComponent;

  cargando = false;
  rows = [];
  temp = [];
  ColumnMode = ColumnMode;
  isMobile = false;
  ngOnInit(): void {
  }
  async crearFormasPago() {
    await this.dataStore.remove('payEdit');
    this.router.navigateByUrl('extras/formasPago/crearFormasPago');
  };
  cargarDatos() {
    this.cargando = true
    this.service.consultarFormaPago().subscribe((x: any) => {
      const datos = (Array.isArray(x) ? x : []).map((f: any) => ({ ...f, canales: this.canales(f) }));
      this.temp = [...datos];
      this.cargando = false;
      this.rows = datos;
      this.cargando = false
    })

  }
  columns = [
    { field: 'online', header: 'Clasificación' },
    { field: 'nombre', header: 'Nombre' },
    { field: 'posicion', header: 'Posición' },
    { field: 'integracion', header: 'Integración' },
    { field: 'canales', header: 'Se ofrece en' },
    { field: 'activo', header: 'Activo' }
  ];
  updateFilter(event: any) {

    const val = event.target.value.toLowerCase();

    let temp: any;

    if (this.isMobile) {
      temp = this.temp.filter(function (d) {
        const res1 = d.id.toLowerCase().indexOf(val) !== -1 || !val;
        const res3 = d.nombre.toLowerCase().indexOf(val) !== -1 || !val;
        return res1 || res3;
      });
    } else {
      temp = this.temp.filter(function (d) {
        const res = d.id.toLowerCase().indexOf(val) !== -1 || !val;
        const res1 = d.online.toLowerCase().indexOf(val) !== -1 || !val;
        const res2 = d.nombre.toLowerCase().indexOf(val) !== -1 || !val;
        const res3 = d.posicion.toLowerCase().indexOf(val) !== -1 || !val;
        const res4 = d.integracion.toLowerCase().indexOf(val) !== -1 || !val;
        const res5 = d.activo.toLowerCase().indexOf(val) !== -1 || !val;


        return res || res1 || res2 || res3 || res4 || res5
      });
    }

    this.rows = temp;

    this.table.offset = 0;
  }

  async editar(row) {
    // Primero se guarda cuál se edita: al revés, el formulario podía abrir con el medio anterior.
    const { canales, ...forma } = row;
    await this.dataStore.set("payEdit", forma);
    this.router.navigateByUrl("extras/formasPago/crearFormasPago");
  }

  readonly textoClasificacion = textoClasificacion;
  /** Medio cuyo interruptor se está guardando. */
  cambiando: string | null = null;

  /** Ticket 1760: dónde se ofrece cada medio, en texto. */
  private canales(forma: any): string {
    const c = canalesDeForma(forma);
    return [c.web && 'Tienda web', c.link && 'Catálogo por link', c.catalogo && 'Catálogo web'].filter(Boolean).join(', ');
  }

  /** Ticket 1760: enciende o apaga el medio desde la lista. Apagado sale también de las páginas del comercio. */
  alternarActivo(row: any): void {
    if (this.cambiando) return;
    const activo = row.activo !== true;
    this.cambiando = row.cd;
    this.service.editFormaPago({ cd: row.cd, activo }).subscribe({
      next: (res: any) => {
        this.cambiando = null;
        row.activo = activo;
        const texto = resumenPaginas(res);
        if (texto) Swal.fire({ title: activo ? 'Medio activado' : 'Medio desactivado', text: texto, icon: 'info', confirmButtonText: 'Entendido', confirmButtonColor: '#5F3FE0' });
      },
      error: () => {
        this.cambiando = null;
        Swal.fire('No se pudo guardar', 'Intenta de nuevo en un momento.', 'error');
      },
    });
  }

  deletePayMethod(row) {
    Swal.fire({
      title: `¿Eliminar «${row.nombre}»?`,
      text: 'También dejará de ofrecerse en tu página. Si solo quieres pausarlo, usa el interruptor Activo.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.service.deleteFormaPago({ cd: row.cd }).subscribe({
        next: (res: any) => {
          Swal.fire('Eliminado', resumenPaginas(res) || 'El medio de pago se eliminó.', 'success');
          this.cargarDatos();
        },
        error: () => Swal.fire('No se pudo eliminar', 'Intenta de nuevo en un momento.', 'error'),
      });
    });
  }
}
