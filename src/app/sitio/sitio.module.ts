import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../shared/shared.module';
import { SitioDemoComponent } from './sitio-demo.component';
import { SitioInicioComponent } from './sitio-inicio.component';
import { SitioLayoutComponent } from './sitio-layout.component';
import { SitioPruebaComponent } from './sitio-prueba.component';

const routes: Routes = [
  {
    path: '', component: SitioLayoutComponent, children: [
      { path: '', component: SitioInicioComponent },
      { path: 'prueba-gratis', component: SitioPruebaComponent },
      { path: 'agenda-una-demo', component: SitioDemoComponent },
      { path: '**', redirectTo: '' },
    ],
  },
];

/** Commercial site (www.{domain}): home with plans, free trial sign-up and "book a demo". */
@NgModule({
  declarations: [SitioLayoutComponent, SitioInicioComponent, SitioPruebaComponent, SitioDemoComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class SitioModule {}
