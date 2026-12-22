import { Injectable } from "@angular/core";
import { CanActivate, Router, UrlTree } from "@angular/router";
import { ToastrService } from "ngx-toastr";
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";

/**
 * «Qué vender» se muestra solo a la empresa con la bandera `estudioNegocio`. Esto decide qué se MUESTRA:
 * el servidor responde 403 `FEATURE_DISABLED` sin la bandera.
 */
@Injectable({ providedIn: "root" })
export class EstudioNegocioGuard implements CanActivate {
  constructor(
    private readonly features: CompanyFeaturesService,
    private readonly router: Router,
    private readonly toastr: ToastrService
  ) {}

  canActivate(): boolean | UrlTree {
    if (this.features.isEnabled("estudioNegocio")) return true;
    this.toastr.info("Esta función todavía no está activa para tu empresa.", "Qué vender");
    return this.router.createUrlTree(["/sitios"]);
  }
}
