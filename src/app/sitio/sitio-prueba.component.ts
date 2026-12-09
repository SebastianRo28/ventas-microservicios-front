import { Component, OnDestroy } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Subject, Subscription, debounceTime, distinctUntilChanged, switchMap, of, catchError } from 'rxjs';
import { mensajeError } from '../core/auth.service';
import { environment } from '../../environments/environment';
import { EstadoSlug, PruebaPeticion, SitioService, erroresDe } from './sitio.service';

const INDUSTRIAS = ['Retail y comercio', 'Manufactura', 'Construcción', 'Servicios profesionales', 'Tecnología', 'Salud', 'Educación',
  'Transporte y logística', 'Agroindustria', 'Minería y energía', 'Restaurantes y hotelería', 'Otra'];

/** "Prueba gratis": creates the company in a 14-day trial and e-mails the link to set the password. */
@Component({
  selector: 'app-sitio-prueba',
  template: `
    <section class="st-sec st-form-page">
      <div class="st-wrap st-split">
        <aside class="st-split__side">
          <span class="st-eyebrow">Prueba gratuita</span>
          <h1>Crea tu cuenta y prueba Nexo RH {{ (sitio.catalogo$ | async)?.diasPrueba ?? 14 }} días</h1>
          <ul class="st-checks st-checks--col">
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Todos los módulos: planillas, asistencia, documentos, SST y más</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Sin tarjeta y sin compromiso</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Datos de ejemplo para explorar desde el primer minuto</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Te ayudamos a cargar a tu equipo, sin costo</li>
          </ul>
          <p class="st-muted">¿Prefieres que te la mostremos? <a routerLink="/agenda-una-demo">Agenda una demo</a>.</p>
        </aside>

        <div class="st-card st-form-card">
          <div *ngIf="listo; else formulario" class="st-done" role="status">
            <span class="st-done__ico"><app-icon name="checkcircle" [size]="34"></app-icon></span>
            <h2>¡Tu cuenta está en camino!</h2>
            <p>{{ listo.mensaje }}</p>
            <p class="st-muted">Tu enlace de acceso será <b>{{ listo.enlace.replace('http://', '').replace('https://', '') }}</b>. Si no ves el correo, revisa la carpeta de spam o promociones.</p>
          </div>

          <ng-template #formulario>
            <form (ngSubmit)="enviar()" novalidate>
              <h2 class="st-form-card__title">Datos de tu empresa</h2>
              <div class="st-fields">
                <label class="st-field st-field--full">Nombre de la empresa*
                  <input class="st-input" name="empresa" [(ngModel)]="f.empresa" (ngModelChange)="empresa$.next($event)" autocomplete="organization" maxlength="120" required
                         [attr.aria-invalid]="!!err['empresa']" [attr.aria-describedby]="err['empresa'] ? 'e-empresa' : null">
                  <small *ngIf="err['empresa']" id="e-empresa" class="st-err">{{ err['empresa'] }}</small>
                </label>
                <label class="st-field">Razón social*
                  <input class="st-input" name="razonSocial" [(ngModel)]="f.razonSocial" maxlength="160" required [attr.aria-invalid]="!!err['razonSocial']">
                  <small *ngIf="err['razonSocial']" class="st-err">{{ err['razonSocial'] }}</small>
                </label>
                <label class="st-field">RUC*
                  <input class="st-input" name="ruc" [(ngModel)]="f.ruc" inputmode="numeric" maxlength="11" required [attr.aria-invalid]="!!err['ruc']">
                  <small *ngIf="err['ruc']" class="st-err">{{ err['ruc'] }}</small>
                </label>
                <label class="st-field">N.° de colaboradores*
                  <input class="st-input" name="colaboradores" type="number" min="1" [(ngModel)]="f.colaboradores" inputmode="numeric" required [attr.aria-invalid]="!!err['colaboradores']">
                  <small *ngIf="err['colaboradores']" class="st-err">{{ err['colaboradores'] }}</small>
                </label>
                <label class="st-field">Rubro
                  <select class="st-input" name="industria" [(ngModel)]="f.industria"><option value="">Elige un rubro</option><option *ngFor="let i of industrias">{{ i }}</option></select>
                </label>
                <label class="st-field st-field--full">Enlace de tu empresa*
                  <span class="st-slug">
                    <input class="st-input" name="slug" [(ngModel)]="f.slug" (ngModelChange)="slugManual = true; slug$.next($event)" maxlength="30" autocapitalize="off" spellcheck="false"
                           [attr.aria-invalid]="!!err['slug'] || estadoSlug === 'taken' || estadoSlug === 'reserved' || estadoSlug === 'invalid'" aria-describedby="slug-ayuda">
                    <span class="st-slug__dom">.{{ dominio }}</span>
                  </span>
                  <small id="slug-ayuda" class="st-hint" [class.st-err]="estadoSlug && estadoSlug !== 'available'" [class.st-ok]="estadoSlug === 'available'">
                    {{ err['slug'] || textoSlug }}
                  </small>
                </label>
              </div>

              <h2 class="st-form-card__title">Tus datos</h2>
              <div class="st-fields">
                <label class="st-field">Nombres*
                  <input class="st-input" name="nombres" [(ngModel)]="f.nombres" autocomplete="given-name" maxlength="80" required [attr.aria-invalid]="!!err['nombres']">
                  <small *ngIf="err['nombres']" class="st-err">{{ err['nombres'] }}</small>
                </label>
                <label class="st-field">Apellidos*
                  <input class="st-input" name="apellidos" [(ngModel)]="f.apellidos" autocomplete="family-name" maxlength="80" required [attr.aria-invalid]="!!err['apellidos']">
                  <small *ngIf="err['apellidos']" class="st-err">{{ err['apellidos'] }}</small>
                </label>
                <label class="st-field">Correo de trabajo*
                  <input class="st-input" name="correo" type="email" [(ngModel)]="f.correo" autocomplete="email" maxlength="254" required [attr.aria-invalid]="!!err['correo']">
                  <small *ngIf="err['correo']" class="st-err">{{ err['correo'] }}</small>
                </label>
                <label class="st-field">Celular*
                  <input class="st-input" name="celular" type="tel" [(ngModel)]="f.celular" autocomplete="tel" maxlength="20" required [attr.aria-invalid]="!!err['celular']">
                  <small *ngIf="err['celular']" class="st-err">{{ err['celular'] }}</small>
                </label>
                <label class="st-field st-field--full">Cargo
                  <input class="st-input" name="cargo" [(ngModel)]="f.cargo" autocomplete="organization-title" maxlength="80">
                </label>
              </div>

              <!-- Trap for bots: people never see or fill it. -->
              <input class="st-trap" name="web" [(ngModel)]="f.web" tabindex="-1" autocomplete="off" aria-hidden="true">

              <label class="st-check st-check--block">
                <input type="checkbox" name="datosEjemplo" [(ngModel)]="f.datosEjemplo">
                <span>Cargar datos de ejemplo para explorar la plataforma <small>(colaboradores, marcaciones y planillas ficticias)</small></span>
              </label>
              <label class="st-check st-check--block" [class.is-err]="!!err['acepto']">
                <input type="checkbox" name="acepto" [(ngModel)]="f.acepto">
                <span *ngIf="sitio.catalogo$ | async as c">Acepto los
                  <a *ngIf="c.terminosUrl; else tTxt" [href]="c.terminosUrl" target="_blank" rel="noopener">términos del servicio</a><ng-template #tTxt>términos del servicio</ng-template>
                  y la
                  <a *ngIf="c.privacidadUrl; else pTxt" [href]="c.privacidadUrl" target="_blank" rel="noopener">política de privacidad</a><ng-template #pTxt>política de privacidad</ng-template>
                  de Nexo RH.</span>
              </label>
              <small *ngIf="err['acepto']" class="st-err">{{ err['acepto'] }}</small>

              <div *ngIf="error" class="st-alert" role="alert"><app-icon name="alert" [size]="18"></app-icon><span>{{ error }}</span></div>
              <button type="submit" class="st-btn st-btn--primary st-btn--block st-btn--lg" [disabled]="enviando">{{ enviando ? 'Creando tu cuenta…' : 'Crear mi cuenta gratis' }}</button>
            </form>
          </ng-template>
        </div>
      </div>
    </section>
  `
})
export class SitioPruebaComponent implements OnDestroy {
  readonly industrias = INDUSTRIAS;
  readonly dominio = environment.dominio;
  f: PruebaPeticion = {
    empresa: '', razonSocial: '', ruc: '', slug: '', nombres: '', apellidos: '', correo: '', celular: '', cargo: '', colaboradores: null,
    industria: '', datosEjemplo: true, acepto: false, web: '',
  };
  err: Record<string, string> = {};
  error = '';
  enviando = false;
  listo: { mensaje: string; correo: string; enlace: string } | null = null;
  estadoSlug: EstadoSlug | null = null;
  /** Once the person edits the link, the company name no longer rewrites it. */
  slugManual = false;
  readonly empresa$ = new Subject<string>();
  readonly slug$ = new Subject<string>();
  private subs = new Subscription();

  constructor(public sitio: SitioService, title: Title) {
    title.setTitle('Prueba gratis · Nexo RH');
    const consulta = (valor: string, empresa: string) => this.sitio.slug(valor, empresa).pipe(catchError(() => of(null)));
    // Suggest a free link from the company name while the person has not typed one.
    this.subs.add(this.empresa$.pipe(debounceTime(400), distinctUntilChanged(), switchMap((e) => !this.slugManual && e.trim().length >= 3 ? consulta('', e) : of(null)))
      .subscribe((r) => { if (r && !this.slugManual) { this.f.slug = r.slug; this.estadoSlug = r.estado; } }));
    this.subs.add(this.slug$.pipe(debounceTime(350), distinctUntilChanged(), switchMap((s) => s.trim() ? consulta(s.trim().toLowerCase(), '') : of(null)))
      .subscribe((r) => { this.estadoSlug = r?.estado ?? null; delete this.err['slug']; }));
  }
  ngOnDestroy(): void { this.subs.unsubscribe(); }

  get textoSlug(): string {
    const url = `${this.f.slug || 'tuempresa'}.${this.dominio}`;
    switch (this.estadoSlug) {
      case 'available': return `Disponible: entrarás en ${url}`;
      case 'taken': return 'Ese enlace ya está en uso. Prueba con otro.';
      case 'reserved': return 'Ese enlace está reservado. Prueba con otro.';
      case 'invalid': return 'Usa de 3 a 30 letras minúsculas, números o guiones.';
      default: return `Será la dirección de tu plataforma: ${url}`;
    }
  }

  enviar(): void {
    if (this.enviando) return;
    this.err = {};
    this.error = '';
    if (!this.f.acepto) { this.err['acepto'] = 'Debes aceptar los términos y la política de privacidad.'; return; }
    this.enviando = true;
    this.sitio.prueba({ ...this.f, slug: this.f.slug.trim().toLowerCase(), ruc: this.f.ruc.trim() }).subscribe({
      next: (r) => { this.enviando = false; this.listo = r; window.scrollTo({ top: 0, behavior: 'smooth' }); },
      error: (e) => {
        this.enviando = false;
        this.err = erroresDe(e);
        this.error = Object.keys(this.err).length ? 'Revisa los campos marcados.' : e?.status === 429
          ? 'Hiciste varios intentos seguidos. Espera unos minutos y vuelve a intentarlo.' : mensajeError(e);
        setTimeout(() => (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus());
      },
    });
  }
}
