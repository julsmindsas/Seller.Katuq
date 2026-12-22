import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { abrirSesiones } from '../../../sesiones/sesiones-modal.component';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../services/firebase/auth.service';

interface User {
  name: string;
  image?: string;
  company?: string;
  rol?: string;
}

interface MenuItem {
  path: string;
  icon: string;
  label: string;
}

@Component({
  selector: 'app-my-account',
  templateUrl: './my-account.component.html',
  styleUrls: ['./my-account.component.scss']
})
export class MyAccountComponent implements OnInit {

  public openAccount: boolean = false;
  user?: User;

  // "Mi Cuenta" - Always visible to all users
  accountMenuItem: MenuItem = {
    path: 'usuarios/editarUsuario',
    icon: 'user',
    label: 'shell.account.menu.account'
  };

  // Menu items that require authorization
  menuItems: MenuItem[] = [
    {
      path: 'empresas',
      icon: 'briefcase',
      label: 'shell.account.menu.companySettings'
    },
    {
      path: 'usuarios',
      icon: 'users',
      label: 'shell.account.menu.users'
    },
    {
      path: 'rol',
      icon: 'shield',
      label: 'shell.account.menu.roles'
    },
    {
      path: 'rol/rol',
      icon: 'shield',
      label: 'shell.account.menu.roles'
    }
  ];

  // «Lleva Katuq en tu celular» (ticket 1525). Solo iOS: no hay ficha de Google Play publicada.
  readonly enlaceAppStore = 'https://apps.apple.com/co/app/katuq/id6816179479';
  mostrarAppMovil = false;
  qrAppMovil: string | null = null;

  // Only authorized items will be shown
  authorizedMenuItems: MenuItem[] = [];

  // Authorized paths from localStorage
  private authorizedPaths: string[] = [];

  /** Ticket 1506: «Sesiones y tiempo conectado». */
  verSesiones(): void {
    this.openAccount = false;
    abrirSesiones(this.modal);
  }

  constructor(
    private router: Router,
    private authService: AuthService,
    private modal: NgbModal
  ) {
    try {
      const userData = localStorage.getItem('user');
      this.user = userData ? JSON.parse(userData) : undefined;
    } catch (error) {
      console.error('Error parsing user from localStorage', error);
      this.user = undefined;
    }

    // Get authorized paths from localStorage
    try {
      const authorizedMenuItems = JSON.parse(
        localStorage.getItem('authorizedMenuItems') || '[]'
      );
      this.authorizedPaths = authorizedMenuItems.map((item: any) => {
        if (item.path === 'rol/rol') {
          return 'rol';
        }
        return item.path;
      });

    } catch (error) {
      console.error('Error parsing authorizedMenuItems from localStorage', error);
      this.authorizedPaths = [];
    }
  }

  ngOnInit() {
    // Filter menu items based on authorized paths
    this.authorizedMenuItems = this.menuItems.filter(
      item => this.authorizedPaths.includes(item.path)
    );
  }

  logOut() {
    this.authService.SignOut()
  };

  // Abre o cierra el QR de la app. El QR se genera una sola vez en el navegador (librería qrcode,
  // la misma de las encuestas y del editor de sitios); si falla, queda el enlace.
  async alternarAppMovil() {
    this.mostrarAppMovil = !this.mostrarAppMovil;
    if (!this.mostrarAppMovil || this.qrAppMovil) return;
    try {
      const QRCode = await import('qrcode');
      this.qrAppMovil = await QRCode.toDataURL(this.enlaceAppStore, {
        width: 280, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#211F3A', light: '#FFFFFF' },
      });
    } catch {
      this.qrAppMovil = null;
    }
  }

  // For Mobile Device
  toggleAccount() {
    this.openAccount = !this.openAccount;
  }

}
