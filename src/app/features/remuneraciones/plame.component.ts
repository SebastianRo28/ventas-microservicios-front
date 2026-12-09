import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { soles } from '../../core/format';
import { UiStateService } from '../../core/ui-state.service';

interface ConceptoPlame { codigo: string; nombre: string; monto: number; trabajadores: number; }
interface SuspensionPlame { tipo: number; nombre: string; dias: number; trabajadores: number; }
interface ObservacionPlame { nivel: 'Error' | 'Aviso'; colaborador: string; mensaje: string; }
interface ArchivoPlame { nombre: string; descripcion: string; registros: number; }
interface ResumenPlame {
  periodo: string; ruc: string; cerrado: boolean; trabajadores: number; formativos: number; ingresos: number;
  essaludNexo: number; onpNexo: number; conceptos: ConceptoPlame[]; suspensiones: SuspensionPlame[];
  observaciones: ObservacionPlame[]; archivos: ArchivoPlame[];
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * Remuneraciones › PLAME: the import files of the SUNAT PDT PLAME (form 0601) for a period — income, taxes and
 * deductions (.rem), working hours (.jor), days not worked or subsidised (.snl) and trainees (.for) — built from the
 * period's payslips and the settlements of those who left that month.
 */
@Component({
  selector: 'app-plame',
  template: `
    <app-page-header title="PLAME" [crumbs]="['Remuneraciones']">
      <button type="button" class="nx-btn nx-btn--primary" [disabled]="!r || bloqueado || descargando" (click)="descargar()"><app-icon name="download" [size]="16"></app-icon>{{ descargando ? 'Generando…' : 'Descargar archivos' }}</button>
    </app-page-header>

    <div class="nx-row nx-mb-16 nx-cts__filtros">
      <label class="nx-field nx-field--inline">Período
        <select class="nx-select nx-select--sm" [(ngModel)]="mes" (ngModelChange)="cargar()"><option *ngFor="let m of meses; let i = index" [ngValue]="i + 1">{{ m }}</option></select>
      </label>
      <label class="nx-field nx-field--inline">Año
        <select class="nx-select nx-select--sm" [(ngModel)]="anio" (ngModelChange)="cargar()"><option *ngFor="let a of anios" [ngValue]="a">{{ a }}</option></select>
      </label>
    </div>

    <div *ngIf="cargando && !r && !sinPlanilla" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>

    <div *ngIf="sinPlanilla" class="nx-card nx-empty">
      <app-icon name="file" [size]="28"></app-icon>
      <p><b>{{ sinPlanilla }}</b></p>
      <p class="nx-muted">Procesa la planilla del período en Remuneraciones › Procesos y vuelve aquí para generar los archivos del PLAME.</p>
    </div>

    <ng-container *ngIf="r">
      <div class="nx-grid nx-grid--4 nx-mb-16">
        <div class="nx-card nx-stat"><span>Trabajadores</span><b>{{ r.trabajadores }}</b></div>
        <div class="nx-card nx-stat"><span>Ingresos declarados</span><b class="nx-stat__text">{{ fmt(r.ingresos) }}</b></div>
        <div class="nx-card nx-stat"><span>Personal en formación</span><b>{{ r.formativos }}</b></div>
        <div class="nx-card nx-stat"><span>Planilla</span><b class="nx-stat__text">{{ r.cerrado ? 'Cerrada' : 'Sin cerrar' }}</b></div>
      </div>

      <div *ngFor="let o of errores" class="nx-banner nx-banner--warning nx-banner--compact nx-mb-12 nx-plame__error" role="alert">
        <app-icon name="alert" [size]="18"></app-icon><span class="nx-grow"><b>{{ o.colaborador }}:</b> {{ o.mensaje }}</span>
      </div>
      <div *ngIf="avisos.length" class="nx-banner nx-banner--warning nx-mb-16" role="note">
        <app-icon name="alert" [size]="18"></app-icon>
        <div class="nx-grow"><b>Revisa antes de declarar</b>
          <ul class="nx-plame__lista"><li *ngFor="let o of avisos"><b>{{ o.colaborador }}:</b> {{ o.mensaje }}</li></ul></div>
      </div>

      <div class="nx-card nx-mb-16">
        <h3 class="nx-section__title nx-mt-0">Archivos</h3>
        <table class="nx-table" aria-label="Archivos de importación">
          <thead><tr><th>Archivo</th><th>Contenido</th><th class="nx-num">Registros</th></tr></thead>
          <tbody><tr *ngFor="let a of r.archivos"><td><code>{{ a.nombre }}</code></td><td>{{ a.descripcion }}</td><td class="nx-num">{{ a.registros }}</td></tr></tbody>
        </table>
        <p class="nx-hint">En el PDT PLAME: Detalle de la declaración › Trabajadores › <b>Importar</b>, un archivo a la vez. Los trabajadores deben estar de alta en el T-Registro.</p>
      </div>

      <div class="nx-grid nx-grid--2 nx-mb-16 nx-plame__grid">
        <div class="nx-card nx-dt__scroll">
          <h3 class="nx-section__title nx-mt-0">Conceptos (Tabla 22)</h3>
          <table class="nx-table" aria-label="Conceptos declarados">
            <thead><tr><th>Código</th><th>Concepto</th><th class="nx-num">Trab.</th><th class="nx-num">Monto</th></tr></thead>
            <tbody><tr *ngFor="let c of r.conceptos"><td><code>{{ c.codigo }}</code></td><td>{{ c.nombre }}</td><td class="nx-num">{{ c.trabajadores }}</td><td class="nx-num">{{ fmt(c.monto) }}</td></tr></tbody>
          </table>
        </div>
        <div class="nx-card">
          <h3 class="nx-section__title nx-mt-0">Días no laborados y subsidiados (Tabla 21)</h3>
          <table *ngIf="r.suspensiones.length; else sinDias" class="nx-table" aria-label="Días de suspensión">
            <thead><tr><th>Tipo</th><th class="nx-num">Trab.</th><th class="nx-num">Días</th></tr></thead>
            <tbody><tr *ngFor="let s of r.suspensiones"><td><code>{{ s.tipo < 10 ? '0' + s.tipo : s.tipo }}</code> {{ s.nombre }}</td><td class="nx-num">{{ s.trabajadores }}</td><td class="nx-num">{{ s.dias }}</td></tr></tbody>
          </table>
          <ng-template #sinDias><p class="nx-muted">Nadie tuvo días no laborados ni subsidiados en el período.</p></ng-template>
          <h3 class="nx-section__title nx-mt-16">Para cuadrar</h3>
          <p class="nx-small">El PLAME calcula EsSalud y ONP con los conceptos afectos, por eso no van en el archivo. Compara su resultado con lo calculado en Nexo RH:</p>
          <table class="nx-table" aria-label="Tributos calculados por Nexo RH">
            <tbody>
              <tr><td>EsSalud (9 %, empleador)</td><td class="nx-num">{{ fmt(r.essaludNexo) }}</td></tr>
              <tr><td>ONP (13 %, trabajador)</td><td class="nx-num">{{ fmt(r.onpNexo) }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <p class="nx-hint">Vence según el cronograma de SUNAT del mes siguiente (último dígito del RUC {{ r.ruc.slice(-1) }}). Régimen laboral general.</p>
    </ng-container>
  `
})
export class PlameComponent {
  readonly fmt = soles;
  readonly meses = MESES;
  mes: number;
  anio: number;
  readonly anios: number[];
  r: ResumenPlame | null = null;
  sinPlanilla = '';
  cargando = false;
  descargando = false;

  constructor(private http: HttpClient, private ui: UiStateService) {
    // The PLAME of a month is filed the following month: default to the previous one.
    const hoy = new Date();
    const prev = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
    this.mes = prev.getMonth() + 1;
    this.anio = prev.getFullYear();
    const y = hoy.getFullYear();
    this.anios = [y - 2, y - 1, y];
    this.cargar();
  }

  get periodo(): string { return `${String(this.mes).padStart(2, '0')}/${this.anio}`; }
  get errores(): ObservacionPlame[] { return this.r?.observaciones.filter((o) => o.nivel === 'Error') ?? []; }
  get avisos(): ObservacionPlame[] { return this.r?.observaciones.filter((o) => o.nivel === 'Aviso') ?? []; }
  get bloqueado(): boolean { return this.errores.some((o) => o.colaborador === 'Empresa') || !this.r?.archivos.length; }

  cargar(): void {
    this.cargando = true;
    this.sinPlanilla = '';
    this.http.get<ResumenPlame>(`${API_URL}/remuneraciones/plame`, { params: { periodo: this.periodo } }).subscribe({
      next: (r) => { this.r = r; this.cargando = false; },
      error: (e) => {
        this.cargando = false;
        this.r = null;
        if (e?.status === 409) this.sinPlanilla = mensajeError(e);
        else this.ui.toast(mensajeError(e));
      },
    });
  }

  descargar(): void {
    this.descargando = true;
    this.http.get(`${API_URL}/remuneraciones/plame/archivo`, { params: { periodo: this.periodo }, responseType: 'blob' }).subscribe({
      next: (b) => {
        this.descargando = false;
        const url = URL.createObjectURL(b);
        Object.assign(document.createElement('a'), { href: url, download: `PLAME-${this.anio}-${String(this.mes).padStart(2, '0')}.zip` }).click();
        URL.revokeObjectURL(url);
      },
      error: (e) => { this.descargando = false; this.ui.toast(mensajeError(e)); },
    });
  }
}
