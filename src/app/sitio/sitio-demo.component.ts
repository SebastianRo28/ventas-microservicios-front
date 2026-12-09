import { Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { mensajeError } from '../core/auth.service';
import { DemoPeticion, SitioService, erroresDe } from './sitio.service';

/** "Agenda una demo": a lead for the sales team, answered within 24 business hours. */
@Component({
  selector: 'app-sitio-demo',
  template: `
    <section class="st-sec st-form-page">
      <div class="st-wrap st-split">
        <aside class="st-split__side">
          <span class="st-eyebrow">Demo personalizada</span>
          <h1>Te mostramos Nexo RH con los casos de tu empresa</h1>
          <p class="st-lead">30 minutos por videollamada, sin compromiso. Revisamos cómo resolver tu planilla, tu control de asistencia y tus documentos, y respondemos tus preguntas.</p>
          <ul class="st-checks st-checks--col">
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Te escribimos en menos de 24 horas hábiles</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Recibes una propuesta según tu número de colaboradores</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Te acompañamos en la implementación</li>
          </ul>
          <p class="st-muted">¿Prefieres explorar por tu cuenta? <a routerLink="/prueba-gratis">Crea tu prueba gratis</a>.</p>
        </aside>

        <div class="st-card st-form-card">
          <div *ngIf="listo; else formulario" class="st-done" role="status">
            <span class="st-done__ico"><app-icon name="checkcircle" [size]="34"></app-icon></span>
            <h2>¡Solicitud recibida!</h2>
            <p>{{ listo }}</p>
            <a routerLink="/" class="st-btn st-btn--ghost">Volver al inicio</a>
          </div>
          <ng-template #formulario>
            <form (ngSubmit)="enviar()" novalidate>
              <h2 class="st-form-card__title">Cuéntanos sobre tu empresa</h2>
              <div class="st-fields">
                <label class="st-field">Nombre y apellido*
                  <input class="st-input" name="nombre" [(ngModel)]="f.nombre" autocomplete="name" maxlength="160" [attr.aria-invalid]="!!err['nombre']">
                  <small *ngIf="err['nombre']" class="st-err">{{ err['nombre'] }}</small>
                </label>
                <label class="st-field">Empresa*
                  <input class="st-input" name="empresa" [(ngModel)]="f.empresa" autocomplete="organization" maxlength="160" [attr.aria-invalid]="!!err['empresa']">
                  <small *ngIf="err['empresa']" class="st-err">{{ err['empresa'] }}</small>
                </label>
                <label class="st-field">Correo de trabajo*
                  <input class="st-input" name="correo" type="email" [(ngModel)]="f.correo" autocomplete="email" maxlength="254" [attr.aria-invalid]="!!err['correo']">
                  <small *ngIf="err['correo']" class="st-err">{{ err['correo'] }}</small>
                </label>
                <label class="st-field">Celular
                  <input class="st-input" name="celular" type="tel" [(ngModel)]="f.celular" autocomplete="tel" maxlength="20" [attr.aria-invalid]="!!err['celular']">
                  <small *ngIf="err['celular']" class="st-err">{{ err['celular'] }}</small>
                </label>
                <label class="st-field">Cargo
                  <input class="st-input" name="cargo" [(ngModel)]="f.cargo" autocomplete="organization-title" maxlength="80">
                </label>
                <label class="st-field">Colaboradores
                  <select class="st-input" name="colaboradores" [(ngModel)]="f.colaboradores">
                    <option value="">Elige un rango</option>
                    <option *ngFor="let r of rangos" [value]="r">{{ r === '500+' ? 'Más de 500' : r }}</option>
                  </select>
                </label>
                <label class="st-field st-field--full">¿Qué te gustaría ver? <span class="st-muted">(opcional)</span>
                  <textarea class="st-input st-textarea" name="mensaje" [(ngModel)]="f.mensaje" rows="3" maxlength="1000"
                            placeholder="Por ejemplo: planilla con turnos rotativos, marcación en varias sedes…"></textarea>
                </label>
              </div>
              <input class="st-trap" name="web" [(ngModel)]="f.web" tabindex="-1" autocomplete="off" aria-hidden="true">
              <label class="st-check st-check--block" [class.is-err]="!!err['acepto']">
                <input type="checkbox" name="acepto" [(ngModel)]="f.acepto">
                <span *ngIf="sitio.catalogo$ | async as c">Acepto que Nexo RH use estos datos para contactarme, según su
                  <a *ngIf="c.privacidadUrl; else pTxt" [href]="c.privacidadUrl" target="_blank" rel="noopener">política de privacidad</a><ng-template #pTxt>política de privacidad</ng-template>.</span>
              </label>
              <small *ngIf="err['acepto']" class="st-err">{{ err['acepto'] }}</small>
              <div *ngIf="error" class="st-alert" role="alert"><app-icon name="alert" [size]="18"></app-icon><span>{{ error }}</span></div>
              <button type="submit" class="st-btn st-btn--primary st-btn--block st-btn--lg" [disabled]="enviando">{{ enviando ? 'Enviando…' : 'Agendar mi demo' }}</button>
            </form>
          </ng-template>
        </div>
      </div>
    </section>
  `
})
export class SitioDemoComponent {
  readonly rangos = ['1-20', '21-50', '51-200', '201-500', '500+'];
  f: DemoPeticion = { nombre: '', empresa: '', correo: '', celular: '', cargo: '', colaboradores: '', mensaje: '', acepto: false, web: '' };
  err: Record<string, string> = {};
  error = '';
  enviando = false;
  listo: string | null = null;

  constructor(public sitio: SitioService, title: Title) { title.setTitle('Agenda una demo · Nexo RH'); }

  enviar(): void {
    if (this.enviando) return;
    this.err = {};
    this.error = '';
    if (!this.f.acepto) { this.err['acepto'] = 'Debes aceptar la política de privacidad.'; return; }
    this.enviando = true;
    this.sitio.demo(this.f).subscribe({
      next: (r) => { this.enviando = false; this.listo = r.mensaje; window.scrollTo({ top: 0, behavior: 'smooth' }); },
      error: (e) => {
        this.enviando = false;
        this.err = erroresDe(e);
        this.error = Object.keys(this.err).length ? 'Revisa los campos marcados.' : e?.status === 429
          ? 'Hiciste varios intentos seguidos. Espera unos minutos y vuelve a intentarlo.' : mensajeError(e);
      },
    });
  }
}
