import { Component, OnInit } from '@angular/core';
import { AlmacenServidorService } from '../../../shared/services/almacen-servidor.service';
import Swal from 'sweetalert2';
import { ServiciosService } from '../../../shared/services/servicios.service';
import { esIdea } from './idea-estado';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import type { CompanyFeatureFlag } from '../../../shared/services/company-features.service';

// Mis Ideas con estados propios, maestro-detalle y «A mí también me sirve» (D-627, tickets 1442 y 1443).
// Nace APAGADA: con la bandera apagada esta pantalla es la de siempre. El nombre se castea mientras
// la bandera no esté en el catálogo del front (COMPANY_FEATURE_FLAGS); el servidor ya la tiene.
const BANDERA_MIS_IDEAS: CompanyFeatureFlag = 'misIdeasV2';

@Component({
  selector: 'app-mis-ideas',
  templateUrl: './mis-ideas.component.html',
  styleUrls: ['./mis-ideas.component.scss']
})
export class MisIdeasComponent implements OnInit {

  tasks: any;
  comments: any[] = [];
  newComment: string = '';
  selectedFiles: File[] = [];
  imagePreviews: string[] = [];
  expandedTickets: boolean[] = [];
  selectedStatus: string = '';
  filteredTasks: any[] = [];
  searchText: string = '';
  dateFilter: string = 'all';
  originalTasks: any[] = []; // Store the original data
  isLoading: boolean = true;
  showCommentSuccess: boolean = false;

  constructor(
    private ticketService: ServiciosService,
    private almacen: AlmacenServidorService,
    private features: CompanyFeaturesService
  ) {}

  /** Con la bandera prendida se muestra el rediseño (`app-mis-ideas-maestro`) y esta vista no carga nada. */
  get v2(): boolean {
    return this.features.isEnabled(BANDERA_MIS_IDEAS);
  }

  ngOnInit(): void {
    if (this.v2) {
      this.isLoading = false;
      return;
    }
    const currentCompany = JSON.parse(sessionStorage.getItem('currentCompany') || '{}');
    this.isLoading = true;

    this.ticketService.getTickets().subscribe({
      next: (ticket: any) => {
        this.originalTasks = ticket.result
          .filter((task: any) => {
            return (
              task.tienda === currentCompany.nomComercial &&
              esIdea(task) // solo ideas, con la misma regla del servidor (D-713)
            );
          })
          .sort((a: any, b: any) => 
            new Date(b.fechaRegistro).getTime() - new Date(a.fechaRegistro).getTime()
          );
        
        // Initialize filtered tasks with all tasks
        this.tasks = [...this.originalTasks];
        this.filterIdeas();
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error al obtener ideas:', error);
        this.isLoading = false;
      }
    });
  }

  toggleTicket(index: number): void {
    this.expandedTickets[index] = !this.expandedTickets[index];
  }

  filterIdeas(): void {
    // Start with all original tasks
    let filteredResults = [...this.originalTasks];

    // Filter by status if selected
    if (this.selectedStatus) {
      filteredResults = filteredResults.filter(idea => this.estadoIdea(idea) === this.selectedStatus);
    }

    // Filter by date range
    filteredResults = this.applyDateFilter(filteredResults);

    // Filter by search text if provided
    if (this.searchText && this.searchText.trim() !== '') {
      const searchLower = this.searchText.toLowerCase().trim();
      filteredResults = filteredResults.filter((idea: any) => {
        // Search in asunto, ticketComments and other relevant fields
        return (
          (idea.asunto && idea.asunto.toLowerCase().includes(searchLower)) ||
          (idea.nombreUsuarioReporta && idea.nombreUsuarioReporta.toLowerCase().includes(searchLower)) ||
          (idea.ticketComments && idea.ticketComments.some((comment: any) =>
            !comment.esNota && comment.contenido && comment.contenido.toLowerCase().includes(searchLower))
          )
        );
      });
    }

    // Update filtered tasks
    this.filteredTasks = filteredResults;
  }

  // Las notas internas del equipo de soporte no se le muestran al comercio.
  // Se filtran solo al pintar: el arreglo original se conserva para que comentar
  // desde aquí no las borre al reenviar el registro completo.
  comentariosVisibles(idea: any): any[] {
    return (idea?.ticketComments || []).filter((comment: any) => !comment?.esNota);
  }

  // Apply date filtering based on selected option
  applyDateFilter(ideas: any[]): any[] {
    if (!this.dateFilter || this.dateFilter === 'all') {
      return ideas;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay()); // Start of current week (Sunday)
    
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1); // Start of current month

    return ideas.filter(idea => {
      const ideaDate = new Date(idea.fechaRegistro);
      ideaDate.setHours(0, 0, 0, 0);

      switch (this.dateFilter) {
        case 'today':
          return ideaDate.getTime() === today.getTime();
        case 'week':
          return ideaDate >= weekStart;
        case 'month':
          return ideaDate >= monthStart;
        default:
          return true;
      }
    });
  }

  // Handle search input changes
  onSearchChange(event: any): void {
    this.searchText = event.target.value;
    this.filterIdeas();
  }

  // Clear search
  clearSearch(): void {
    this.searchText = '';
    this.filterIdeas();
  }

  // Add a new comment to an idea
  async addNewComment(idea: any) {
    if (this.newComment.trim() || this.imagePreviews.length > 0) {
      this.isLoading = true;
      const maxId = idea.ticketComments.length > 0 ? Math.max(...idea.ticketComments.map((c: any) => c.id)) : 0;

      const currentUserEmail = JSON.parse(localStorage.getItem('user') || '{}').email;
      const author = {
        id: '0',
        nombreCompleto: 'Desconocido',
        iniciales: 'UD',
        color: '#808080',
        email: 'anonimo@anonimo.com',
        celular: '0000',
      };

      let adjuntosUrls: string[];
      try {
        adjuntosUrls = await this.subirImagenesAFirebase();
      } catch (error) {
        // Si la subida falla, la pantalla no se queda en «cargando»: avisa y deja reintentar
        this.isLoading = false;
        console.error('Error subiendo los archivos de la idea:', error);
        Swal.fire({ icon: 'error', text: this.almacen.mensajeDe(error) });
        return;
      }

      const newCommentObj = {
        id: maxId + 1,
        contenido: this.newComment,
        fechaCreacion: new Date().toISOString(),
        autor: author,
        ticketId: idea.cd,
        estado: 1,
        respuestas: [],
        ultimaModificacion: new Date().toISOString(),
        version: 1,
        adjuntos: adjuntosUrls,
      };

      idea.ticketComments.push(newCommentObj);
      this.newComment = '';
      this.imagePreviews = [];
      this.selectedFiles = [];
      
      try {
        await this.saveChanges(idea);
        // Show success notification
        this.showCommentSuccess = true;
        setTimeout(() => {
          this.showCommentSuccess = false;
        }, 3000);
      } catch (error) {
        console.error('Error saving comment:', error);
        // Handle error
      } finally {
        this.isLoading = false;
      }
    }
  }

  // Upload images to Firebase
  async subirImagenesAFirebase(): Promise<string[]> {
    const urls = await Promise.all(
      this.selectedFiles.map((file: any, index) => {
        const fileName = `idea_${Date.now()}_${index + 1}.jpg`;
        return this.subirImagenFirebase(file, fileName);
      })
    );
    return urls;
  }

  // Sube por el servidor (almacén nuevo, D-815); la dirección que se guarda es la que él devuelve
  async subirImagenFirebase(file: File, fileName: string): Promise<string> {
    const guardado = await this.almacen.upload(`ideas/${fileName}`, file);
    return guardado.url;
  }

  onFileSelected(event: any) {
    const files = event.target.files;

    if (files && files.length > 0) {
      this.selectedFiles = Array.from(files) as File[];
      this.imagePreviews = [];

      for (const file of this.selectedFiles) {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          this.imagePreviews.push(e.target.result);
        };
        reader.readAsDataURL(file);
      }
    }
  }

  removeImage(index: number) {
    this.imagePreviews.splice(index, 1);
    this.selectedFiles.splice(index, 1);
  }

  saveChanges(idea: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.ticketService.editTicket(idea).subscribe({
        next: (response) => {
          console.log('Idea actualizada:', response);
          resolve(response);
        },
        error: (err) => {
          console.error('Error actualizando la idea:', err);
          reject(err);
        }
      });
    });
  }

  // Filter methods to replace pipe usage
  getIdeasByStatus(status: string): any[] {
    if (!this.filteredTasks) {
      return [];
    }
    return this.filteredTasks.filter(idea => this.estadoIdea(idea) === status);
  }

  /**
   * Ticket 1443: las ideas son tickets y llevan sus estados (Pendiente, Haciendo,
   * Resuelto, Archivado). El filtro y los contadores usaban estados de idea que
   * nadie guarda, y por eso siempre daban 0. Aquí se traduce; no se cambian datos.
   */
  estadoIdea(idea: any): 'evaluando' | 'desarrollo' | 'implementado' | 'rechazado' {
    const s = String(idea?.status || '').toLowerCase();
    if (['evaluando', 'desarrollo', 'implementado', 'rechazado'].includes(s)) return s as any;
    if (s === 'haciendo' || s === 'en proceso') return 'desarrollo';
    if (s === 'resuelto') return 'implementado';
    if (s === 'archivado') return 'rechazado';
    return 'evaluando';
  }

  etiquetaEstadoIdea(idea: any): string {
    return {
      evaluando: 'soporte.misIdeas.enEvaluacion',
      desarrollo: 'soporte.misIdeas.enDesarrollo',
      implementado: 'soporte.misIdeas.implementado',
      rechazado: 'soporte.misIdeas.noViable',
    }[this.estadoIdea(idea)];
  }

  // Method to count ideas by status
  getIdeaCountByStatus(status: string): number {
    return this.getIdeasByStatus(status).length;
  }

  // Open attachment in new tab
  openInNewTab(url: string): void {
    window.open(url, '_blank');
  }

  // Handle image error
  handleImageError(event: Event): void {
    const target = event.target as HTMLImageElement;
    target.src = 'assets/icons/image-placeholder.png';
  }
}