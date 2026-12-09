import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { UiStateService } from '../../core/ui-state.service';

interface Movimiento { colaboradorId: number; nombre: string; tipoDocumento: string; documento: string; tipo: 'Alta' | 'Baja'; fecha: string; detalle: string; faltantes: string[]; }
interface Archivo { nombre: string; descripcion: string; registros: number; }
interface Resumen { desde: string; hasta: string; cargaInicial: boolean; ruc: string; movimientos: Movimiento[]; archivos: Archivo[]; observaciones: string[]; }

const dd = (n: number) => String(n).padStart(2, '0');
const texto = (d: Date) => `${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()}`;
const iso = (d: Date) => `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
const deIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/**
 * Remuneraciones › T-Registro: import files of SUNAT's T-Registro for the hires and terminations of a date range (or for
 * every current worker, as the initial load), with what each file still lacks.
 */
@Component({
  selector: 'app-t-registro',
  template: `
    <app-page-header title="T-Registro" [crumbs]="['Remuneraciones']">
      <button type="button" class="nx-btn nx-btn--primary" [disabled]="!r?.archivos?.length || !rucOk || descargando" (click)="descargar()"><app-icon name="download" [size]="16"></app-icon>{{ descargando ? 'Generando…' : 'Descargar archivos' }}</button>
    </app-page-header>

    <div class="nx-row nx-mb-16 nx-cts__filtros">
      <div class="nx-chips" role="group" aria-label="Tipo de carga">
        <button type="button" class="nx-chip" [class.is-on]="!carga" [attr.aria-pressed]="!carga" (click)="carga = false; cargar()">Altas y bajas</button>
        <button type="button" class="nx-chip" [class.is-on]="carga" [attr.aria-pressed]="carga" (click)="carga = true; cargar()">Carga inicial</button>
      </div>
      <label *ngIf="!carga" class="nx-field nx-field--inline">Desde<input class="nx-input nx-input--sm" type="date" [(ngModel)]="desde" (change)="cargar()"></label>
      <label class="nx-field nx-field--inline">{{ carga ? 'Vigentes al' : 'Hasta' }}<input class="nx-input nx-input--sm" type="date" [(ngModel)]="hasta" (change)="cargar()"></label>
    </div>

    <div *ngIf="cargando && !r" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>

    <ng-container *ngIf="r">
      <div class="nx-grid nx-grid--4 nx-mb-16">
        <div class="nx-card nx-stat"><span>Altas</span><b>{{ cuenta('Alta') }}</b></div>
        <div class="nx-card nx-stat"><span>Bajas</span><b>{{ cuenta('Baja') }}</b></div>
        <div class="nx-card nx-stat"><span>Listas para exportar</span><b>{{ listas }}</b></div>
        <div class="nx-card nx-stat"><span>Con datos por completar</span><b>{{ r.movimientos.length - listas }}</b></div>
      </div>

      <div *ngIf="!rucOk" class="nx-banner nx-banner--warning nx-banner--compact nx-mb-12 nx-plame__error" role="alert">
        <app-icon name="alert" [size]="18"></app-icon><span class="nx-grow">Registra el RUC de la empresa en Configuración › Estado de cuenta: sin él no se pueden nombrar los archivos.</span>
      </div>
      <div *ngIf="r.observaciones.length" class="nx-banner nx-banner--compact nx-mb-16" role="note">
        <app-icon name="info" [size]="18"></app-icon>
        <div class="nx-grow"><ul class="nx-plame__lista nx-mt-0"><li *ngFor="let o of r.observaciones">{{ o }}</li></ul></div>
      </div>

      <div class="nx-card nx-dt__scroll nx-mb-16">
        <table *ngIf="r.movimientos.length; else vacio" class="nx-table" aria-label="Movimientos del T-Registro">
          <thead><tr><th>Colaborador</th><th>Movimiento</th><th>Fecha</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            <tr *ngFor="let m of r.movimientos">
              <td><b>{{ m.nombre }}</b><div class="nx-small nx-muted">{{ m.tipoDocumento }} {{ m.documento }}</div></td>
              <td>{{ m.tipo }}<div class="nx-small nx-muted">{{ m.detalle }}</div></td>
              <td>{{ m.fecha }}</td>
              <td>
                <span *ngIf="!m.faltantes.length" class="nx-badge nx-badge--sm nx-tone-success">Lista</span>
                <ng-container *ngIf="m.faltantes.length">
                  <span class="nx-badge nx-badge--sm nx-tone-warning">Falta {{ m.faltantes.length }} {{ m.faltantes.length === 1 ? 'dato' : 'datos' }}</span>
                  <div class="nx-small nx-muted nx-treg__faltan">{{ m.faltantes.join(' · ') }}</div>
                </ng-container>
              </td>
              <td class="nx-text-right">
                <button *ngIf="m.tipo === 'Alta'" type="button" class="nx-btn nx-btn--outline nx-btn--sm" (click)="editar = m">{{ m.faltantes.length ? 'Completar' : 'Revisar' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
        <ng-template #vacio><p class="nx-muted nx-treg__vacio">No hay ingresos ni ceses entre el {{ r.desde }} y el {{ r.hasta }}.</p></ng-template>
      </div>

      <div *ngIf="r.archivos.length" class="nx-card nx-mb-16">
        <h3 class="nx-section__title nx-mt-0">Archivos</h3>
        <table class="nx-table" aria-label="Archivos de importación">
          <thead><tr><th>Archivo</th><th>Contenido</th><th class="nx-num">Registros</th></tr></thead>
          <tbody><tr *ngFor="let a of r.archivos"><td><code>{{ a.nombre }}</code></td><td>{{ a.descripcion }}</td><td class="nx-num">{{ a.registros }}</td></tr></tbody>
        </table>
        <p class="nx-hint">Solo incluyen las fichas completas. En SUNAT Operaciones en Línea › T-Registro › Registro de trabajadores por importación (carga masiva): primero el .ide, luego el .tra y al final el .per.</p>
      </div>
    </ng-container>

    <app-ficha-sunat *ngIf="editar as m" [colaboradorId]="m.colaboradorId" [tipoDocumento]="m.tipoDocumento" (saved)="cargar()" (closed)="editar = null"></app-ficha-sunat>
  `,
})
export class TRegistroComponent {
  desde: string;
  hasta: string;
  carga = false;
  r: Resumen | null = null;
  cargando = false;
  descargando = false;
  editar: Movimiento | null = null;

  constructor(private http: HttpClient, private ui: UiStateService) {
    const hoy = new Date();
    this.desde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    this.hasta = iso(hoy);
    this.cargar();
  }

  get rucOk(): boolean { return /^\d{11}$/.test(this.r?.ruc ?? ''); }
  get listas(): number { return this.r?.movimientos.filter((m) => !m.faltantes.length).length ?? 0; }
  cuenta(tipo: 'Alta' | 'Baja'): number { return this.r?.movimientos.filter((m) => m.tipo === tipo).length ?? 0; }

  private get params(): Record<string, string> {
    return { desde: texto(deIso(this.carga ? this.hasta : this.desde)), hasta: texto(deIso(this.hasta)), carga: String(this.carga) };
  }

  cargar(): void {
    if (!this.desde || !this.hasta) return;
    this.cargando = true;
    this.http.get<Resumen>(`${API_URL}/remuneraciones/t-registro`, { params: this.params }).subscribe({
      next: (r) => { this.r = r; this.cargando = false; },
      error: (e) => { this.cargando = false; this.ui.toast(mensajeError(e)); },
    });
  }

  descargar(): void {
    this.descargando = true;
    this.http.get(`${API_URL}/remuneraciones/t-registro/archivo`, { params: this.params, responseType: 'blob' }).subscribe({
      next: (b) => {
        this.descargando = false;
        const url = URL.createObjectURL(b);
        Object.assign(document.createElement('a'), { href: url, download: `T-Registro-${this.hasta}.zip` }).click();
        URL.revokeObjectURL(url);
      },
      error: (e) => { this.descargando = false; this.ui.toast(mensajeError(e)); },
    });
  }
}
