import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { MiPanelComponent } from './mi-panel.component';

const routes: Routes = [{ path: '', component: MiPanelComponent }];

/** Mi panel de ventas (D-890). */
@NgModule({
  declarations: [MiPanelComponent],
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes), TranslateModule],
})
export class MiPanelModule {}
