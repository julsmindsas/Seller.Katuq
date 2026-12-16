import { Component, OnInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { FormGroup, FormBuilder, Validators, FormControl } from '@angular/forms';
import { AlmacenServidorService } from '../../../shared/services/almacen-servidor.service';
import Swal from 'sweetalert2';
import { NgbModalConfig, NgbModal, ModalDismissReasons } from '@ng-bootstrap/ng-bootstrap';
import { Router } from '@angular/router';
import { UtilsService } from '../../../shared/services/utils.service';
import { Subscription } from 'rxjs';
import { Location } from '@angular/common';
import { MaestroService } from '../../../shared/services/maestros/maestro.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-edit-profile',
  templateUrl: './edit-profile.component.html',
  styleUrls: ['./edit-profile.component.scss']
})
export class EditProfileComponent implements OnInit, OnDestroy {

  public editP: FormGroup;
  public name = '';
  public namestorage = '';
  public email = '';
  public file: File;
  public img = '';
  public empre = '';
  public adm = '';
  public fecha = Date.now();
  public fechact = new Date(this.fecha);
  public kaiPrompt: string = ''; // Nueva propiedad para el prompt de KAI
  public kaiPromptPlaceholder: string = ''; // Nueva propiedad para el placeholder dinámico


  public fileLogo;;
  public logo;
  public data: any;
  esCart = false;
  public setPreference: boolean = false
  private user: any

  closeResult: string;


  @ViewChild('subirfoto') subirfoto: ElementRef;
  @ViewChild('emaila') emaila: ElementRef;
  @ViewChild('emailn') emailn: ElementRef;
  @ViewChild('cemailn') cemailn: ElementRef;
  @ViewChild('addLogo') addLogo: ElementRef;

  cargando = false;
  public formCountry: FormGroup
  public settingsCountry: FormGroup
  private sus: Subscription
  private susf: Subscription;

  UserLogged: any;

  constructor(private fb: FormBuilder,
    private storage: AlmacenServidorService,
    private service: MaestroService,
    private utils: UtilsService,
    private router: Router,
    config: NgbModalConfig,
    private modalService: NgbModal,
    private location: Location,
    private translate: TranslateService
  ) {

  }

  ngOnInit(): void {

    this.cargando = true;

    this.UserLogged = JSON.parse(localStorage.getItem('user')!);

    this.cargarDatos();
  }

  async cargarDatos() {

    this.name = this.UserLogged.name.split(' ')[0] + ' ' + this.UserLogged.name.split(' ')[1];
    this.empre = this.UserLogged.company;
    this.adm = this.UserLogged.rol;
    this.namestorage = this.name;
    this.email = this.UserLogged.email;
    this.img = this.UserLogged.image;
    this.kaiPrompt = this.UserLogged.kaiPrompt || ''; // Cargar prompt existente o inicializar vacío

    // Construir el placeholder dinámico más explícito
    this.kaiPromptPlaceholder = 'usuarios.editProfile.kaiPlaceholder';

  }

  //*********************************** Foto de perfil ***************************************************/

  async uploadImage() {

    this.file = this.subirfoto.nativeElement.files[0];
    if (!this.file) return;

    this.storage.upload('Perfil/' + `${this.namestorage}` + '/' + `${this.file.name}`, this.file).then((guardado) => {
      {
        const data = guardado.url;

        const item = {
          "identificacion": this.UserLogged.nit,
          "image": data
        };

        this.service.updateUser(item).subscribe((res: any) => {

          if (res.error) {
            Swal.fire({
              icon: "error",
              title: this.translate.instant('usuarios.editProfile.photoErrorTitle'),
              text: this.translate.instant('usuarios.editProfile.photoErrorText'),
              showConfirmButton: false,
              timer: 1500
            });

          } else {

            this.UserLogged = JSON.parse(localStorage.getItem('user')!);

            this.UserLogged.image = data;

            localStorage.setItem('user', JSON.stringify(this.UserLogged));
            Swal.fire({
              icon: 'success',
              title: this.translate.instant('usuarios.editProfile.photoChanged'),
              showConfirmButton: false,
              timer: 1700
            });
            setTimeout(() => {
              // No es necesario recargar toda la data, solo la imagen si es necesario
              this.img = data; // Actualizar directamente la imagen en el componente
            }, 100);
          }

        });
      }
    }, (error: any) => {
      Swal.fire({
        icon: "error",
        title: this.translate.instant('usuarios.editProfile.photoErrorTitle'),
        text: this.storage.mensajeDe(error),
        showConfirmButton: true
      });
    });
  }

  //*********************************** Prompt KAI ***************************************************/
  saveKaiPrompt() {
    const item = {
      "identificacion": this.UserLogged.nit,
      "kaiPersonalitityUserPrompt": this.kaiPrompt
    };

    this.service.updateUser(item).subscribe({
      next: (res: any) => {
        if (res.error) {
          Swal.fire({
            icon: "error",
            title: this.translate.instant('usuarios.editProfile.kaiSaveErrorTitle'),
            text: this.translate.instant('usuarios.editProfile.kaiSaveErrorText'),
            showConfirmButton: true
          });
        } else {
          // Actualizar localStorage. D-502: releer el user justo antes de guardar y cambiar solo
          // el prompt; la copia leída al montar devolvía el `tema` anterior.
          let actual: any = null;
          try {
            actual = JSON.parse(localStorage.getItem('user') || 'null');
          } catch {
            actual = null;
          }
          if (!actual) return; // la sesión terminó mientras se guardaba: no revivirla con la copia vieja
          this.UserLogged = actual;
          this.UserLogged.kaiPersonalitityUserPrompt = this.kaiPrompt;
          localStorage.setItem('user', JSON.stringify(this.UserLogged));

          Swal.fire({
            icon: 'success',
            title: this.translate.instant('usuarios.editProfile.kaiSavedTitle'),
            text: this.translate.instant('usuarios.editProfile.kaiSavedText'),
            showConfirmButton: false,
            timer: 1700
          });
        }
      },
      error: (err) => {
        console.error('Error updating KAI prompt:', err);
        Swal.fire({
          icon: "error",
          title: this.translate.instant('usuarios.editProfile.connectionErrorTitle'),
          text: this.translate.instant('usuarios.editProfile.connectionErrorText'),
          showConfirmButton: true
        });
      }
    });
  }


  private getDismissReason(reason: any): string {

    if (reason === ModalDismissReasons.ESC) {
      return 'by pressing ESC';
    } else if (reason === ModalDismissReasons.BACKDROP_CLICK) {
      return 'by clicking on a backdrop';
    } else {
      return `with: ${reason}`;
    }
  }

  reloadPage() {
    this.location.go(this.location.path());
    window.location.reload();
  }

  savePreferences(): void {

    Swal.fire({
      icon: 'success',
      title: this.translate.instant('usuarios.editProfile.preferencesSaved'),
      showConfirmButton: false,
      timer: 1500
    });
  }

  get getcontrolPreferences(): FormControl {
    return this.settingsCountry?.get('defaultPreference') as FormControl
  }

  get getcontrolFilialCountry(): FormControl {
    return this.settingsCountry?.get('filialDefault') as FormControl
  }

  ngOnDestroy(): void {
    this.sus?.unsubscribe()
    this.susf?.unsubscribe()
  }

}
