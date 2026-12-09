import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { FichaComponent } from './ficha.component';
import { FichaSunatComponent } from './ficha-sunat.component';
import { FichaCuentaComponent } from './ficha-cuenta.component';

/** The collaborator record is shown in Administrativo (Ficha) and in Mi Portal (Mi ficha). */
@NgModule({
  declarations: [FichaComponent, FichaSunatComponent, FichaCuentaComponent],
  imports: [SharedModule],
  exports: [FichaComponent, FichaSunatComponent, FichaCuentaComponent],
})
export class FichaModule {}
