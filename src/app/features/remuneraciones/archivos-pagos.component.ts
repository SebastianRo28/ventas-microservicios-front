import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { soles } from '../../core/format';
import { UiStateService } from '../../core/ui-state.service';

interface LineaPago {
  colaboradorId: number; nombre: string; tipoDocumento: string; documento: string; banco: string | null; bancoNombre: string | null;
  tipoCuenta: string | null; cuenta: string | null; cci: string | null; monto: number; tipoAbono: 'Propio' | 'Interbancario' | 'Pendiente'; problema: string | null;
}
interface TotalBanco { codigo: string; nombre: string; pagos: number; monto: number; }
interface Nomina {
  tipo: 'haberes' | 'cts'; periodo: string; referencia: string; bancoPagador: string; bancoPagadorNombre: string; lineas: LineaPago[];
  total: number; totalPropio: number; totalInterbancario: number; porBanco: TotalBanco[]; observaciones: string[];
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const PAGADORES = [
  { codigo: '002', nombre: 'BCP' }, { codigo: '011', nombre: 'BBVA' }, { codigo: '003', nombre: 'Interbank' },
  { codigo: '009', nombre: 'Scotiabank' }, { codigo: '038', nombre: 'BanBif' }, { codigo: '035', nombre: 'Banco Pichincha' },
];
const DOC: Record<string, string> = { 'DNI': '1', 'Carné de extranjería': '3', 'Pasaporte': '4' };
const CLAVE_BANCO = 'nexo-rh.banco-pagador';
type Filtro = 'Todos' | 'Propio' | 'Interbancario' | 'Pendiente';

/**
 * Remuneraciones › Archivos y Pagos: payment run of a period's net pay, or of a CTS deposit, from the company's bank —
 * own-bank deposits and interbank transfers (CCI) — with what blocks each payment and a file per type to load in the
 * bank's bulk payment template.
 */
@Component({
  selector: 'app-archivos-pagos',
  template: `
    <app-page-header title="Archivos y Pagos" [crumbs]="['Remuneraciones']">
      <button type="button" class="nx-btn nx-btn--primary" [disabled]="!r?.total" (click)="exportar()"><app-icon name="download" [size]="16"></app-icon>Descargar nómina</button>
    </app-page-header>

    <div class="nx-row nx-mb-16 nx-cts__filtros">
      <div class="nx-chips" role="group" aria-label="Tipo de pago">
        <button type="button" class="nx-chip" [class.is-on]="tipo === 'haberes'" [attr.aria-pressed]="tipo === 'haberes'" (click)="cambiarTipo('haberes')">Haberes</button>
        <button type="button" class="nx-chip" [class.is-on]="tipo === 'cts'" [attr.aria-pressed]="tipo === 'cts'" (click)="cambiarTipo('cts')">CTS</button>
      </div>
      <label class="nx-field nx-field--inline">{{ tipo === 'cts' ? 'Depósito' : 'Período' }}
        <select class="nx-select nx-select--sm" [(ngModel)]="mes" (ngModelChange)="cargar()">
          <option *ngFor="let m of mesesVisibles" [ngValue]="m">{{ meses[m - 1] }}</option></select>
      </label>
      <label class="nx-field nx-field--inline">Año
        <select class="nx-select nx-select--sm" [(ngModel)]="anio" (ngModelChange)="cargar()"><option *ngFor="let a of anios" [ngValue]="a">{{ a }}</option></select>
      </label>
      <label class="nx-field nx-field--inline">Pagar desde
        <select class="nx-select nx-select--sm" [(ngModel)]="banco" (ngModelChange)="guardarBanco(); cargar()"><option *ngFor="let b of pagadores" [value]="b.codigo">{{ b.nombre }}</option></select>
      </label>
    </div>

    <div *ngIf="cargando && !r && !aviso" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>
    <div *ngIf="aviso" class="nx-card nx-empty">
      <app-icon name="file" [size]="28"></app-icon><p><b>{{ aviso }}</b></p>
      <p class="nx-muted">Procesa la planilla del período en Remuneraciones › Procesos para generar la nómina de pagos.</p>
    </div>

    <ng-container *ngIf="r">
      <div class="nx-grid nx-grid--4 nx-mb-16">
        <div class="nx-card nx-stat"><span>Total a pagar</span><b class="nx-stat__text">{{ fmt(r.total) }}</b></div>
        <div class="nx-card nx-stat"><span>Cuenta {{ r.bancoPagadorNombre }}</span><b class="nx-stat__text">{{ fmt(r.totalPropio) }}</b><small class="nx-muted">{{ cuenta('Propio') }} pagos</small></div>
        <div class="nx-card nx-stat"><span>Interbancarios (CCI)</span><b class="nx-stat__text">{{ fmt(r.totalInterbancario) }}</b><small class="nx-muted">{{ cuenta('Interbancario') }} pagos</small></div>
        <div class="nx-card nx-stat"><span>Pendientes</span><b>{{ cuenta('Pendiente') }}</b><small class="nx-muted">{{ fmt(pendiente) }}</small></div>
      </div>

      <div class="nx-banner nx-banner--compact nx-mb-16" role="note">
        <app-icon name="info" [size]="18"></app-icon>
        <div class="nx-grow">Los bancos no publican el formato de su archivo de pago masivo: la nómina trae los datos que todos piden (documento, nombre, cuenta o CCI y monto) para cargarla en la plantilla de tu banca empresas.
          <ul *ngIf="r.observaciones.length" class="nx-plame__lista"><li *ngFor="let o of r.observaciones">{{ o }}</li></ul></div>
      </div>

      <div class="nx-chips nx-mb-12" role="group" aria-label="Filtro">
        <button *ngFor="let f of filtros" type="button" class="nx-chip" [class.is-on]="filtro === f" [attr.aria-pressed]="filtro === f" (click)="filtro = f">{{ f }} ({{ f === 'Todos' ? r.lineas.length : cuenta(f) }})</button>
      </div>
      <div class="nx-card nx-dt__scroll nx-mb-16">
        <table class="nx-table" [attr.aria-label]="'Nómina de pagos ' + r.referencia">
          <thead><tr><th>Colaborador</th><th>Banco</th><th>Cuenta / CCI</th><th>Abono</th><th class="nx-num">Monto</th><th></th></tr></thead>
          <tbody>
            <tr *ngFor="let l of visibles">
              <td><b>{{ l.nombre }}</b><div class="nx-small nx-muted">{{ l.tipoDocumento }} {{ l.documento }}</div></td>
              <td>{{ l.bancoNombre || '—' }}<div *ngIf="l.tipoCuenta" class="nx-small nx-muted">{{ l.tipoCuenta }}</div></td>
              <td><code *ngIf="l.tipoAbono === 'Interbancario' && l.cci; else cta">{{ l.cci }}</code><ng-template #cta><code>{{ l.cuenta || '—' }}</code></ng-template></td>
              <td>
                <span class="nx-badge nx-badge--sm" [class.nx-tone-success]="l.tipoAbono === 'Propio'" [class.nx-tone-info]="l.tipoAbono === 'Interbancario'" [class.nx-tone-warning]="l.tipoAbono === 'Pendiente'">{{ l.tipoAbono }}</span>
                <div *ngIf="l.problema" class="nx-small nx-muted nx-treg__faltan">{{ l.problema }}</div>
              </td>
              <td class="nx-num"><b>{{ fmt(l.monto) }}</b></td>
              <td class="nx-text-right"><button *ngIf="l.tipoAbono === 'Pendiente' && l.monto > 0" type="button" class="nx-btn nx-btn--outline nx-btn--sm" (click)="editar = l">Completar cuenta</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="nx-hint">Por banco destino: <ng-container *ngFor="let b of r.porBanco; let u = last">{{ b.nombre }} {{ fmt(b.monto) }} ({{ b.pagos }}){{ u ? '' : ' · ' }}</ng-container></p>
    </ng-container>

    <app-ficha-cuenta *ngIf="editar as l" [colaboradorId]="l.colaboradorId" (saved)="cargar()" (closed)="editar = null"></app-ficha-cuenta>
  `,
})
export class ArchivosPagosComponent {
  readonly fmt = soles;
  readonly meses = MESES;
  readonly pagadores = PAGADORES;
  readonly filtros: Filtro[] = ['Todos', 'Propio', 'Interbancario', 'Pendiente'];
  tipo: 'haberes' | 'cts' = 'haberes';
  mes: number;
  anio: number;
  readonly anios: number[];
  banco = '002';
  filtro: Filtro = 'Todos';
  r: Nomina | null = null;
  aviso = '';
  cargando = false;
  editar: LineaPago | null = null;

  constructor(private http: HttpClient, private ui: UiStateService) {
    const hoy = new Date();
    this.mes = hoy.getMonth() + 1;
    this.anio = hoy.getFullYear();
    this.anios = [this.anio - 2, this.anio - 1, this.anio];
    try { this.banco = localStorage.getItem(CLAVE_BANCO) ?? '002'; } catch { /* ignore */ }
    this.cargar();
  }

  get mesesVisibles(): number[] { return this.tipo === 'cts' ? [5, 11] : MESES.map((_, i) => i + 1); }
  get visibles(): LineaPago[] { return (this.r?.lineas ?? []).filter((l) => this.filtro === 'Todos' || l.tipoAbono === this.filtro); }
  get pendiente(): number { return (this.r?.lineas ?? []).filter((l) => l.tipoAbono === 'Pendiente' && l.monto > 0).reduce((s, l) => s + l.monto, 0); }
  cuenta(t: string): number { return (this.r?.lineas ?? []).filter((l) => l.tipoAbono === t).length; }

  guardarBanco(): void { try { localStorage.setItem(CLAVE_BANCO, this.banco); } catch { /* ignore */ } }

  cambiarTipo(t: 'haberes' | 'cts'): void {
    this.tipo = t;
    if (t === 'cts' && this.mes !== 5 && this.mes !== 11) this.mes = this.mes < 5 || this.mes > 11 ? 5 : 11;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.aviso = '';
    const periodo = `${String(this.mes).padStart(2, '0')}/${this.anio}`;
    this.http.get<Nomina>(`${API_URL}/remuneraciones/pagos`, { params: { tipo: this.tipo, periodo, banco: this.banco } }).subscribe({
      next: (r) => { this.r = r; this.cargando = false; },
      error: (e) => {
        this.cargando = false;
        this.r = null;
        if (e?.status === 409) this.aviso = mensajeError(e);
        else this.ui.toast(mensajeError(e));
      },
    });
  }

  /** Payroll file (opens in Excel): own-bank deposits first, then interbank transfers. Pending payments are left out. */
  exportar(): void {
    const r = this.r!;
    const esc = (v: string) => /[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const filas = [
      ['Tipo de abono', 'Tipo de documento', 'Código tipo doc.', 'Número de documento', 'Apellidos y nombres', 'Banco destino', 'Tipo de cuenta',
        'Número de cuenta', 'CCI', 'Moneda', 'Monto', 'Referencia'],
      ...[...r.lineas].filter((l) => l.tipoAbono !== 'Pendiente').sort((a, b) => (a.tipoAbono === b.tipoAbono ? 0 : a.tipoAbono === 'Propio' ? -1 : 1))
        .map((l) => [l.tipoAbono === 'Propio' ? 'Cuenta propia' : 'Interbancario', l.tipoDocumento, DOC[l.tipoDocumento] ?? '', l.documento, l.nombre,
          l.bancoNombre ?? '', l.tipoCuenta ?? '', l.tipoAbono === 'Propio' || r.tipo === 'cts' ? l.cuenta ?? '' : '', l.tipoAbono === 'Interbancario' ? l.cci ?? '' : '',
          'PEN', l.monto.toFixed(2), r.referencia]),
    ];
    // Numbers as text so Excel keeps the leading zeros of accounts and documents.
    const blob = new Blob(['﻿' + filas.map((f, i) => f.map((v, j) => i > 0 && [3, 7, 8].includes(j) && v ? `="${v}"` : esc(v)).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `pagos-${r.tipo}-${r.periodo.replace(/\W+/g, '-').toLowerCase()}-${r.bancoPagadorNombre.toLowerCase()}.csv` }).click();
    URL.revokeObjectURL(url);
  }
}
