import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { MarcoComercioComponent } from './marco-comercio.component';

@NgModule({ imports: [CommonModule, TranslateModule], declarations: [MarcoComercioComponent], exports: [MarcoComercioComponent] })
export class MarcoComercioModule {}
