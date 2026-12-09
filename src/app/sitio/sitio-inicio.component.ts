import { Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { CatalogoSitio, ModuloSitio, PlanSitio, SitioService, soles } from './sitio.service';
import { mensual } from '../core/tarifas';

const ICONO_MODULO: Record<string, string> = {
  PAYROLL: 'coins', ATTENDANCE: 'clock', DOCS: 'filesig', ASSETS: 'laptop', WHISTLEBLOWER: 'shield', SERVICE_DESK: 'chat', COMP: 'barchart',
  HEADCOUNT: 'users', SST: 'clipcheck', COMMS: 'megaphone', SURVEYS: 'pie',
};

/** Home of the commercial site: value, modules, Nexo AI, how it works, plans with a price calculator, payment and FAQ. */
@Component({
  selector: 'app-sitio-inicio',
  template: `
    <!-- Hero -->
    <section class="st-hero">
      <div class="st-wrap st-hero__in">
        <div class="st-hero__copy">
          <span class="st-eyebrow">Software de RR.HH. para empresas peruanas</span>
          <h1>Toda la gestión de tu gente, en un solo lugar</h1>
          <p class="st-lead">Planillas, asistencia desde el celular, vacaciones, documentos y comunicación interna. Tu equipo de RR.HH. deja el Excel y tus colaboradores resuelven sus trámites solos.</p>
          <div class="st-cta">
            <a routerLink="/prueba-gratis" class="st-btn st-btn--primary st-btn--lg">Prueba gratis {{ (sitio.catalogo$ | async)?.diasPrueba ?? 14 }} días</a>
            <a routerLink="/agenda-una-demo" class="st-btn st-btn--ghost st-btn--lg">Agenda una demo</a>
          </div>
          <ul class="st-checks">
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Sin tarjeta para probar</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Todos los módulos incluidos en la prueba</li>
            <li><app-icon name="check" [size]="16" [stroke]="2.4"></app-icon>Pagas solo por tus colaboradores</li>
          </ul>
        </div>
        <!-- Illustration: a simplified screen of the platform -->
        <div class="st-mock" aria-hidden="true">
          <div class="st-mock__bar"><span></span><span></span><span></span></div>
          <div class="st-mock__body">
            <div class="st-mock__kpis">
              <div><small>Asistencia hoy</small><b>48 / 50</b></div>
              <div><small>Neto a pagar</small><b>S/ 182 450</b></div>
              <div><small>Vacaciones</small><b>6 por aprobar</b></div>
            </div>
            <div class="st-mock__chart">
              <span *ngFor="let h of barras" [style.height.%]="h"></span>
            </div>
            <div class="st-mock__rows">
              <div><i class="is-ok"></i>Rosa Quispe marcó su entrada · 08:02</div>
              <div><i class="is-info"></i>Boletas de marzo enviadas a 50 colaboradores</div>
              <div><i class="is-warn"></i>Carlos Vega pidió 5 días de vacaciones</div>
            </div>
          </div>
          <div class="st-mock__ai"><app-icon name="sparkle" [size]="16"></app-icon>¿Cómo cierro la planilla de marzo?</div>
        </div>
      </div>
    </section>

    <!-- Benefits -->
    <section class="st-sec">
      <div class="st-wrap">
        <div class="st-grid3">
          <article class="st-card st-benefit">
            <span class="st-ico"><app-icon name="calculator" [size]="22"></app-icon></span>
            <h3>Planilla sin hojas de cálculo</h3>
            <p>Ingresos, descuentos, AFP u ONP y aportes del empleador calculados con la asistencia del mes. Boletas listas para que cada persona las vea en su portal.</p>
          </article>
          <article class="st-card st-benefit">
            <span class="st-ico"><app-icon name="location" [size]="22"></app-icon></span>
            <h3>Asistencia desde el celular</h3>
            <p>Tu equipo marca entrada y salida desde el navegador, con su ubicación y, si quieres, una selfie. Turnos, tardanzas y horas extras sin perseguir a nadie.</p>
          </article>
          <article class="st-card st-benefit">
            <span class="st-ico"><app-icon name="users" [size]="22"></app-icon></span>
            <h3>Un portal para cada colaborador</h3>
            <p>Boletas, vacaciones, permisos, documentos y un muro con reconocimientos. Menos consultas a RR.HH. y un equipo mejor informado.</p>
          </article>
        </div>
      </div>
    </section>

    <!-- Modules -->
    <section id="funciones" class="st-sec st-sec--alt">
      <div class="st-wrap">
        <div class="st-sec__head">
          <span class="st-eyebrow">Funciones</span>
          <h2>Elige los módulos que tu empresa necesita</h2>
          <p>Empieza con lo esencial y suma módulos cuando los necesites. En la prueba gratuita tienes todos.</p>
        </div>
        <div class="st-modules" *ngIf="sitio.catalogo$ | async as c">
          <article *ngFor="let m of c.modulos" class="st-module">
            <span class="st-ico st-ico--sm"><app-icon [name]="icono(m.codigo)" [size]="18"></app-icon></span>
            <div><h3>{{ m.nombre }}</h3><p>{{ m.descripcion }}</p></div>
          </article>
        </div>
      </div>
    </section>

    <!-- Nexo AI -->
    <section class="st-sec">
      <div class="st-wrap st-ai">
        <div>
          <span class="st-eyebrow">Nexo AI</span>
          <h2>Un asistente que conoce la plataforma</h2>
          <p>Pregúntale cómo registrar un permiso, cerrar la planilla o configurar un turno, y te guía paso a paso. Está disponible para todos los usuarios, en cada pantalla.</p>
        </div>
        <div class="st-chat" aria-hidden="true">
          <div class="st-chat__me">¿Cómo apruebo las vacaciones de mi equipo?</div>
          <div class="st-chat__ai"><app-icon name="sparkle" [size]="15"></app-icon><span>Entra a <b>Administrativo › Asistencia › Solicitudes</b>, abre la solicitud y elige <b>Aprobar</b>. El colaborador recibe un aviso en su portal.</span></div>
        </div>
      </div>
    </section>

    <!-- How it works -->
    <section class="st-sec st-sec--alt">
      <div class="st-wrap">
        <div class="st-sec__head"><span class="st-eyebrow">Cómo empezar</span><h2>En marcha en días, no en meses</h2></div>
        <ol class="st-steps">
          <li><span>1</span><h3>Crea tu cuenta</h3><p>En un minuto tienes tu plataforma, con datos de ejemplo para explorarla.</p></li>
          <li><span>2</span><h3>Carga a tu equipo</h3><p>Importa a tus colaboradores desde Excel. Si quieres, lo hacemos contigo sin costo.</p></li>
          <li><span>3</span><h3>Contrata cuando estés listo</h3><p>Elige plan y módulos, y paga con tarjeta o por transferencia. No pierdes nada de lo que configuraste.</p></li>
        </ol>
      </div>
    </section>

    <!-- Plans -->
    <section id="planes" class="st-sec" *ngIf="sitio.catalogo$ | async as c">
      <div class="st-wrap">
        <div class="st-sec__head">
          <span class="st-eyebrow">Planes y precios</span>
          <h2>Pagas por colaborador, cada mes</h2>
          <p>El plan define la base de la plataforma y los módulos se suman al precio por colaborador. Mientras más grande tu equipo, menos pagas por persona. Precios en soles, más IGV.</p>
        </div>
        <div class="st-plans">
          <article *ngFor="let p of c.planes" class="st-card st-plan" [class.is-rec]="p.recomendado">
            <span *ngIf="p.recomendado" class="st-plan__tag">Recomendado</span>
            <h3>{{ p.nombre }}</h3>
            <div class="st-plan__price"><b>{{ soles(p.precio) }}</b><span>por colaborador al mes</span>
              <small>Desde el colaborador 101, {{ soles(p.precio * c.tramos[1].factor) }} · mínimo {{ soles(p.minimo) }} al mes</small></div>
            <ul>
              <li><app-icon name="check" [size]="15" [stroke]="2.4"></app-icon>{{ p.limiteEmpresas === 1 ? '1 empresa' : 'Hasta ' + p.limiteEmpresas + ' empresas' }}</li>
              <li><app-icon name="check" [size]="15" [stroke]="2.4"></app-icon>Hasta {{ p.limiteAdmins }} administradores</li>
              <li><app-icon name="check" [size]="15" [stroke]="2.4"></app-icon>{{ p.limiteAlmacenamientoGb }} GB para documentos</li>
              <li><app-icon name="check" [size]="15" [stroke]="2.4"></app-icon>Portal del colaborador y Nexo AI</li>
              <li *ngFor="let x of p.incluye"><app-icon name="check" [size]="15" [stroke]="2.4"></app-icon>{{ x }}</li>
            </ul>
            <a routerLink="/prueba-gratis" class="st-btn st-btn--block" [ngClass]="p.recomendado ? 'st-btn--primary' : 'st-btn--ghost'">Probar gratis</a>
          </article>
        </div>

        <!-- Volume tiers -->
        <div class="st-card st-tramos">
          <div>
            <h3>Pagas menos por persona mientras más crece tu equipo</h3>
            <p>Cada colaborador paga según el tramo en el que está, como los tramos del impuesto a la renta: nunca pagas más por crecer. Aplica al plan y a los módulos.</p>
          </div>
          <table>
            <thead><tr><th>Colaboradores</th><th>Precio</th><th>Pro, por colaborador</th></tr></thead>
            <tbody>
              <tr *ngFor="let t of c.tramos">
                <td>{{ t.hasta ? t.desde + ' a ' + t.hasta : 'Desde ' + t.desde }}</td>
                <td>{{ t.factor === 1 ? 'Precio completo' : (t.factor * 100 | number: '1.0-0') + ' %' }}</td>
                <td>{{ soles(precioPro(c) * t.factor) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Calculator -->
        <div class="st-card st-calc">
          <div class="st-calc__form">
            <h3>Calcula tu inversión mensual</h3>
            <label class="st-field">Colaboradores
              <input class="st-input" type="number" min="1" max="100000" [(ngModel)]="colaboradores" name="colaboradores" inputmode="numeric">
            </label>
            <label class="st-field">Plan
              <select class="st-input" [(ngModel)]="plan" name="plan">
                <option *ngFor="let p of c.planes" [ngValue]="p.codigo">{{ p.nombre }} · {{ soles(p.precio) }}</option>
              </select>
            </label>
            <fieldset class="st-field">
              <legend>Módulos</legend>
              <div class="st-calc__mods">
                <label *ngFor="let m of c.modulos" class="st-check">
                  <input type="checkbox" [checked]="elegidos.has(m.codigo)" (change)="alternar(m)"><span>{{ m.nombre }}</span><small>+{{ soles(m.precio) }}</small>
                </label>
              </div>
            </fieldset>
          </div>
          <div class="st-calc__total" aria-live="polite">
            <span>Total estimado al mes</span>
            <b>{{ soles(total(c)) }}</b>
            <small>{{ soles(promedio(c)) }} por colaborador en promedio · subtotal {{ soles(subtotal(c)) }} + IGV {{ soles(igv(c)) }}</small>
            <small class="st-calc__note">{{ subtotal(c) <= minimo(c) && (+colaboradores || 0) > 0 ? 'Aplica el mínimo mensual de ' + soles(minimo(c)) + '. ' : '' }}El monto final depende de los colaboradores activos de cada mes.</small>
            <a routerLink="/prueba-gratis" class="st-btn st-btn--primary st-btn--block">Empieza tu prueba gratis</a>
          </div>
        </div>

        <!-- Payment -->
        <div class="st-pay">
          <div><app-icon name="card" [size]="22"></app-icon><div><b>Tarjeta con cobro automático</b><span>Registras tu tarjeta una vez y cada factura se paga sola.</span></div></div>
          <div><app-icon name="building" [size]="22"></app-icon><div><b>Transferencia con factura</b><span>Ideal si tu empresa paga a proveedores por transferencia.</span></div></div>
          <div><app-icon name="receipt" [size]="22"></app-icon><div><b>Sin permanencia</b><span>Facturación mensual; cancelas cuando quieras y descargas tus datos.</span></div></div>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section id="preguntas" class="st-sec st-sec--alt">
      <div class="st-wrap st-faq">
        <div class="st-sec__head st-sec__head--left"><span class="st-eyebrow">Preguntas frecuentes</span><h2>Lo que más nos preguntan</h2></div>
        <div class="st-faq__list">
          <details *ngFor="let f of faqs" class="st-faq__item"><summary>{{ f[0] }}</summary><p>{{ f[1] }}</p></details>
        </div>
      </div>
    </section>

    <!-- Final CTA -->
    <section class="st-sec">
      <div class="st-wrap">
        <div class="st-final">
          <h2>Prueba Nexo RH con tu equipo</h2>
          <p>{{ (sitio.catalogo$ | async)?.diasPrueba ?? 14 }} días gratis, con todos los módulos y sin tarjeta.</p>
          <div class="st-cta st-cta--center">
            <a routerLink="/prueba-gratis" class="st-btn st-btn--light st-btn--lg">Crear mi cuenta gratis</a>
            <a routerLink="/agenda-una-demo" class="st-btn st-btn--outline-light st-btn--lg">Prefiero una demo</a>
          </div>
        </div>
      </div>
    </section>
  `
})
export class SitioInicioComponent {
  readonly soles = soles;
  readonly barras = [62, 80, 74, 92, 70, 86, 96];
  colaboradores = 50;
  plan = 'PRO';
  elegidos = new Set<string>(['PAYROLL', 'ATTENDANCE']);
  readonly faqs: [string, string][] = [
    ['¿Necesito una tarjeta para la prueba gratuita?', 'No. Te registras con los datos de tu empresa y tienes 14 días con todos los módulos. Solo eliges cómo pagar cuando decides contratar.'],
    ['¿Qué pasa cuando termina la prueba?', 'Si contratas, sigues trabajando sin perder nada de lo que configuraste. Si no, la cuenta se pausa y puedes contratar después para retomarla.'],
    ['¿Puedo pagar por transferencia?', 'Sí. Al contratar eliges entre tarjeta con cobro automático o transferencia bancaria. En ambos casos recibes tu factura cada mes.'],
    ['¿Cómo se calcula lo que pago?', 'Pagas cada mes por los colaboradores activos: el precio del plan más el de los módulos que elijas, con descuento por volumen desde el colaborador 101 y un mínimo mensual para equipos pequeños, más IGV. El mes en que contratas no se cobra.'],
    ['¿Cómo cargo a mis colaboradores?', 'Con el importador de Excel de la plataforma. Si prefieres, nuestro equipo te ayuda a hacerlo sin costo durante la prueba.'],
    ['¿Mis datos están seguros?', 'Cada empresa tiene sus datos aislados, el acceso se controla por roles y puedes activar el doble factor de autenticación. Puedes descargar toda tu información cuando quieras.'],
    ['¿Funciona en el celular?', 'Sí. Tus colaboradores entran desde el navegador del celular para marcar asistencia, ver sus boletas y pedir vacaciones, sin instalar nada.'],
  ];

  constructor(public sitio: SitioService, title: Title) {
    title.setTitle('Nexo RH · Software de Recursos Humanos para empresas peruanas');
  }

  icono(codigo: string): string { return ICONO_MODULO[codigo] ?? 'gear'; }
  alternar(m: ModuloSitio): void { this.elegidos.has(m.codigo) ? this.elegidos.delete(m.codigo) : this.elegidos.add(m.codigo); }

  private planActual(c: CatalogoSitio): PlanSitio | undefined { return c.planes.find((p) => p.codigo === this.plan); }
  precioPro(c: CatalogoSitio): number { return c.planes.find((p) => p.codigo === 'PRO')?.precio ?? 0; }
  /** Price per collaborator of the first 100 (plan + chosen modules). */
  porColaborador(c: CatalogoSitio): number {
    return (this.planActual(c)?.precio ?? 0) + c.modulos.filter((m) => this.elegidos.has(m.codigo)).reduce((s, m) => s + m.precio, 0);
  }
  minimo(c: CatalogoSitio): number {
    return (this.planActual(c)?.minimo ?? 0) + c.modulos.filter((m) => this.elegidos.has(m.codigo)).reduce((s, m) => s + m.minimo, 0);
  }
  subtotal(c: CatalogoSitio): number {
    const n = Math.max(0, +this.colaboradores || 0);
    return n ? mensual(this.porColaborador(c), this.minimo(c), n, c.tramos) : 0;
  }
  promedio(c: CatalogoSitio): number { const n = Math.max(1, +this.colaboradores || 0); return Math.round(this.subtotal(c) / n * 100) / 100; }
  igv(c: CatalogoSitio): number { return Math.round(this.subtotal(c) * c.igv * 100) / 100; }
  total(c: CatalogoSitio): number { return Math.round((this.subtotal(c) + this.igv(c)) * 100) / 100; }
}
