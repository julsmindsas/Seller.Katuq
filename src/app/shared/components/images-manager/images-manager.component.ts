import { Component, Output, EventEmitter, Input } from '@angular/core';
import { AlmacenServidorService, TareaDeSubida } from '../../services/almacen-servidor.service';
import Swal from 'sweetalert2';
import { TranslateService } from '@ngx-translate/core';

interface UploadFile {
  file: File;
  task: TareaDeSubida;
  progress: number;
  url: string | null;
}

@Component({
  selector: 'app-images-manager',
  templateUrl: './images-manager.component.html',
  styleUrls: ['./images-manager.component.scss']
})
export class ImagesManagerComponent {
  files: UploadFile[] = [];
  overallProgress: number = 0;

  @Output() filesUploaded = new EventEmitter<{ name: string; url: string }[]>();
  @Input() initialFiles: { name: string; url: string }[] = []; // Archivos iniciales
  @Output() fileDeleted = new EventEmitter<string>();

  constructor(private storage: AlmacenServidorService, private translate: TranslateService) { }

  uploadFiles(event: Event): void {
    const target = event.target as HTMLInputElement;
    const selectedFiles = target.files;

    if (selectedFiles) {
      const nombresArchivos = Array.from(selectedFiles).map((file) => file.name).join(', ');
      Swal.fire({
        title: this.translate.instant('asistentes.imagesManager.confirmarSubidaDeArchivos'),
        text: this.translate.instant('asistentes.imagesManager.seguroSubirArchivos', { archivos: nombresArchivos }),
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: this.translate.instant('asistentes.imagesManager.siSubirArchivos'),
        cancelButtonText: this.translate.instant('asistentes.imagesManager.noCancelar'),
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
      }).then((result) => {
        if (result.isConfirmed) {
          Array.from(selectedFiles).forEach((file) => this.startUpload(file));
          this.monitorOverallProgress();
        }
      });
    }
  }

  private startUpload(file: File): void {
    // Carpeta donde el servidor admite los documentos de marca (PDF, texto, Office) además de imágenes.
    const filePath = `Conocimiento/${new Date().getTime()}_${file.name}`;
    const task = this.storage.upload(filePath, file);
    const uploadFile: UploadFile = { file, task, progress: 0, url: null };

    task.percentageChanges().subscribe({
      next: (percentage) => {
        if (percentage != null) {
          uploadFile.progress = percentage;
        }
      },
      error: (error) => {
        // El que falló sale de la lista: si se queda, el avance total nunca llega a 100.
        this.files = this.files.filter((f) => f !== uploadFile);
        Swal.fire(this.translate.instant('comun.error'), this.translate.instant('asistentes.imagesManager.errorAlSubirArchivo', { archivo: file.name, mensaje: this.storage.mensajeDe(error) }), 'error');
      },
    });

    task.then((guardado) => {
      uploadFile.url = guardado.url;
      Swal.fire(this.translate.instant('comun.exito'), this.translate.instant('asistentes.imagesManager.archivoSubido', { archivo: file.name }), 'success');
      this.emitUrls();
    }, () => undefined);

    this.files.push(uploadFile);
  }

  private emitUrls(): void {
    const uploadedFiles = this.files
      .filter(file => file.url !== null)
      .map(file => ({ name: file.file.name, url: file.url as string }));
    this.filesUploaded.emit(uploadedFiles);
  }

  private monitorOverallProgress(): void {
    const updateProgress = () => {
      const totalProgress = this.files.reduce((sum, file) => sum + file.progress, 0);
      this.overallProgress = this.files.length ? totalProgress / this.files.length : 0;
    };

    const interval = setInterval(() => {
      updateProgress();

      if (!this.files.length || this.files.every(file => file.progress === 100)) {
        clearInterval(interval);
      }
    }, 500);
  }
}
