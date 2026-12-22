import { NgModule } from '@angular/core';
import { Router, RouterModule, Routes, UrlTree } from '@angular/router';
import { ListaConfiguracionComponent } from './lista-configuracion.component';
import { ImplementadorConfiguracionComponent } from './implementador.component';
import { Injectable } from '@angular/core';
import { CanActivate } from '@angular/router';
import { esOperadorKatuq } from '../centro-de-ayuda/centro-ayuda-comun';

/** La vista por comercio es solo del equipo de Katuq (el servidor lo exige de nuevo). */
@Injectable({ providedIn: 'root' })
export class ImplementadorGuard implements CanActivate {
  constructor(private readonly router: Router) {}
  canActivate(): boolean | UrlTree { return esOperadorKatuq() ? true : this.router.createUrlTree(['/lista-de-configuracion']); }
}

const routes: Routes = [
  { path: '', component: ListaConfiguracionComponent, data: { title: 'Lista de configuración' } },
  { path: 'comercios', component: ImplementadorConfiguracionComponent, canActivate: [ImplementadorGuard], data: { title: 'Configuración por comercio' } },
];

/** Ticket 1620: lista de configuración del comercio y vista del implementador. Lazy. */
@NgModule({ imports: [RouterModule.forChild(routes)] })
export class ListaConfiguracionModule {}
