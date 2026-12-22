import { Component, OnInit } from "@angular/core";
import { Router } from "@angular/router";
import { ToastrService } from "ngx-toastr";
import Swal from "sweetalert2";
import { CatalogosLinkService } from "../catalogos-link.service";
import { CatalogoLink, EstadoCatalogo } from "../catalogo-link.modelos";
import { ETIQUETA_ESTADO, estadoCatalogo } from "../catalogo-link.reglas";
import { mensajeDeError } from "../catalogo-link.errores";

interface FilaCatalogo {
  catalogo: CatalogoLink;
  estado: EstadoCatalogo;
  productos: number;
}

/** Lista de catálogos por link de la empresa (D-416). */
@Component({
  selector: "app-catalogos-link-lista",
  templateUrl: "./catalogos-link-lista.component.html",
  styleUrls: ["./catalogos-link-lista.component.scss"],
})
export class CatalogosLinkListaComponent implements OnInit {
  filas: FilaCatalogo[] = [];
  cargando = false;
  error = "";

  readonly etiqueta = ETIQUETA_ESTADO;

  constructor(private service: CatalogosLinkService, private router: Router, private toastr: ToastrService) {}

  sugiriendo = false;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = "";
    this.service.listar().subscribe({
      next: (res) => {
        this.cargando = false;
        this.filas = (res.data || []).map((c) => ({
          catalogo: c,
          estado: estadoCatalogo(c),
          productos: (c.productoIds || []).length,
        }));
      },
      error: (err) => {
        this.cargando = false;
        this.error = mensajeDeError(err, "No pudimos traer tus catálogos. Intenta de nuevo en un momento.");
      },
    });
  }

  nuevo(): void {
    this.router.navigate(["/cotizaciones/catalogos/nuevo"]);
  }

  abrir(fila: FilaCatalogo): void {
    this.router.navigate(["/cotizaciones/catalogos", fila.catalogo.id]);
  }

  /** KCAT-E7.7: «Sugerir con Opttia». Opttia propone; el comercio acepta y se crea el catálogo con esos productos. */
  async sugerirConKai(): Promise<void> {
    const r = await Swal.fire({
      title: "Sugerir con Opttia", input: "text", inputLabel: "¿Para qué o para quién es el catálogo?",
      inputPlaceholder: "Ej.: clientes mayoristas de plantas", inputAttributes: { maxlength: "300" },
      showCancelButton: true, confirmButtonText: "Sugerir", cancelButtonText: "Cancelar",
      inputValidator: (v) => (!v || v.trim().length < 5 ? "Cuéntanos un poco más (mínimo 5 letras)." : null),
    });
    if (!r.isConfirmed) return;
    this.sugiriendo = true;
    this.service.sugerir(String(r.value).trim()).subscribe({
      next: async (res) => {
        this.sugiriendo = false;
        const s = res.data;
        const ok = await Swal.fire({
          title: s.nombre, text: `${s.productoIds.length} productos. ${s.razon || ""}`.trim(),
          showCancelButton: true, confirmButtonText: "Crear catálogo", cancelButtonText: "Descartar",
        });
        if (!ok.isConfirmed) return;
        this.service.crear({ nombre: s.nombre, descripcion: s.descripcion, productoIds: s.productoIds }).subscribe({
          next: (c) => this.router.navigate(["/cotizaciones/catalogos", (c.data as CatalogoLink).id]),
          error: (e) => this.toastr.error(mensajeDeError(e, "No pudimos crear el catálogo.")),
        });
      },
      error: (e) => { this.sugiriendo = false; this.toastr.error(mensajeDeError(e, "Opttia no pudo sugerir ahora. Intenta de nuevo.")); },
    });
  }
}
