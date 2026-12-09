import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { soles } from '../../core/format';
import { HrDataService } from '../../core/hr-data.service';
import { UiStateService } from '../../core/ui-state.service';

interface LineaCts {
  colaboradorId: number; nombre: string; documento: string; cargo: string; banco: string | null; ingreso: string;
  basica: number; asignacionFamiliar: number; otrosFijos: number; sextoGratificacion: number; computable: number;
  meses: number; dias: number; diasNoComputables: number; monto: number; observaciones: string[];
}
interface ResultadoCts {
  deposito: string; semestre: string; desde: string; hasta: string; fechaLimite: string; gratificacion: string; lineas: LineaCts[]; total: number;
  /** The gratificación of the semester has not been processed: its sixth is an estimate. */
  gratificacionEstimada: boolean;
}

/** First deposit not yet due: May (Nov–Apr) or November (May–Oct). */
function proximoDeposito(hoy = new Date()): { mes: 5 | 11; anio: number } {
  const m = hoy.getMonth() + 1, d = hoy.getDate();
  if (m < 5 || (m === 5 && d <= 15)) return { mes: 5, anio: hoy.getFullYear() };
  if (m < 11 || (m === 11 && d <= 15)) return { mes: 11, anio: hoy.getFullYear() };
  return { mes: 5, anio: hoy.getFullYear() + 1 };
}

/**
 * Remuneraciones › CTS: the May and November deposits (D.S. 001-97-TR) — computable pay, service time and amount per
 * collaborator, the total to deposit, a CSV for the bank and each worker's settlement sheet.
 */
@Component({
  selector: 'app-cts',
  template: `
    <app-page-header title="CTS" [crumbs]="['Remuneraciones']">
      <button type="button" class="nx-btn nx-btn--outline" [disabled]="!r?.lineas?.length" (click)="exportar()"><app-icon name="download" [size]="16"></app-icon>Descargar Excel</button>
    </app-page-header>

    <div class="nx-row nx-mb-16 nx-cts__filtros">
      <div class="nx-chips" role="group" aria-label="Depósito">
        <button type="button" class="nx-chip" [class.is-on]="mes === 5" [attr.aria-pressed]="mes === 5" (click)="mes = 5; cargar()">Mayo</button>
        <button type="button" class="nx-chip" [class.is-on]="mes === 11" [attr.aria-pressed]="mes === 11" (click)="mes = 11; cargar()">Noviembre</button>
      </div>
      <label class="nx-field nx-field--inline">Año
        <select class="nx-select nx-select--sm" [(ngModel)]="anio" (ngModelChange)="cargar()"><option *ngFor="let a of anios" [ngValue]="a">{{ a }}</option></select>
      </label>
    </div>

    <div *ngIf="cargando && !r" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>

    <ng-container *ngIf="r">
      <div class="nx-grid nx-grid--4 nx-mb-16">
        <div class="nx-card nx-stat"><span>Total a depositar</span><b class="nx-stat__text">{{ fmt(r.total) }}</b></div>
        <div class="nx-card nx-stat"><span>Colaboradores con depósito</span><b>{{ conDeposito }}</b></div>
        <div class="nx-card nx-stat"><span>Semestre</span><b class="nx-stat__text">{{ r.semestre }}</b></div>
        <div class="nx-card nx-stat"><span>Fecha límite</span><b class="nx-stat__text">{{ r.fechaLimite }}</b></div>
      </div>
      <div class="nx-banner nx-banner--compact nx-mb-16" role="note">
        <app-icon name="info" [size]="18"></app-icon>
        <span class="nx-grow">La CTS se deposita en la cuenta CTS de cada trabajador, no se paga en la boleta. Entrega la hoja de liquidación dentro de los 5 días hábiles siguientes al depósito.</span>
      </div>
      <div *ngIf="estimadas" class="nx-banner nx-banner--warning nx-banner--compact nx-mb-16" role="note">
        <app-icon name="alert" [size]="18"></app-icon>
        <span class="nx-grow">La gratificación de {{ r.gratificacion }} aún no se procesó: su sexto es estimado. Procésala antes de depositar.</span>
      </div>

      <div class="nx-card nx-dt__scroll">
        <table class="nx-table" [attr.aria-label]="'CTS de ' + r.deposito">
          <thead><tr>
            <th>Colaborador</th><th>Ingreso</th><th class="nx-num">Remuneración computable</th><th>Tiempo computable</th><th>Entidad</th><th class="nx-num">Depósito</th><th></th>
          </tr></thead>
          <tbody>
            <tr *ngFor="let l of r.lineas">
              <td><b>{{ l.nombre }}</b><div class="nx-small nx-muted">{{ l.documento }} · {{ l.cargo }}</div>
                <div *ngFor="let o of l.observaciones" class="nx-small nx-cts__obs"><app-icon name="alert" [size]="13"></app-icon>{{ o }}</div></td>
              <td>{{ l.ingreso }}</td>
              <td class="nx-num">{{ fmt(l.computable) }}
                <div class="nx-small nx-muted">Básica {{ fmt(l.basica) }}<ng-container *ngIf="l.asignacionFamiliar"> · Asig. familiar {{ fmt(l.asignacionFamiliar) }}</ng-container><ng-container *ngIf="l.otrosFijos"> · Otros {{ fmt(l.otrosFijos) }}</ng-container><ng-container *ngIf="l.sextoGratificacion"> · 1/6 gratificación {{ fmt(l.sextoGratificacion) }}</ng-container></div></td>
              <td>{{ tiempo(l) }}<div *ngIf="l.diasNoComputables" class="nx-small nx-muted">{{ l.diasNoComputables }} días no computables</div></td>
              <td>{{ l.banco || '—' }}</td>
              <td class="nx-num"><b>{{ l.monto ? fmt(l.monto) : '—' }}</b></td>
              <td class="nx-text-right">
                <button *ngIf="l.monto" type="button" class="nx-btn nx-btn--outline nx-btn--sm" (click)="hoja(l)"><app-icon name="file" [size]="14"></app-icon>Hoja de liquidación</button>
              </td>
            </tr>
          </tbody>
          <tfoot><tr><td colspan="5"><b>Total</b></td><td class="nx-num"><b>{{ fmt(r.total) }}</b></td><td></td></tr></tfoot>
        </table>
      </div>
      <p class="nx-hint">Cálculo: remuneración computable ÷ 12 por mes completo + ÷ 360 por día. Las faltas injustificadas y los permisos sin goce no son tiempo computable. Régimen laboral general.</p>
    </ng-container>
  `
})
export class CtsComponent {
  readonly fmt = soles;
  mes: 5 | 11;
  anio: number;
  readonly anios: number[];
  r: ResultadoCts | null = null;
  cargando = false;

  constructor(private http: HttpClient, private data: HrDataService, private ui: UiStateService) {
    const p = proximoDeposito();
    this.mes = p.mes;
    this.anio = p.anio;
    const y = new Date().getFullYear();
    this.anios = [y - 2, y - 1, y, y + 1];
    this.cargar();
  }

  get conDeposito(): number { return this.r?.lineas.filter((l) => l.monto > 0).length ?? 0; }
  get estimadas(): boolean { return !!this.r?.gratificacionEstimada; }

  cargar(): void {
    this.cargando = true;
    const deposito = `${String(this.mes).padStart(2, '0')}/${this.anio}`;
    this.http.get<ResultadoCts>(`${API_URL}/remuneraciones/cts`, { params: { deposito } }).subscribe({
      next: (r) => { this.r = r; this.cargando = false; },
      error: (e) => { this.cargando = false; this.r = null; this.ui.toast(mensajeError(e)); },
    });
  }

  tiempo(l: LineaCts): string {
    const m = l.meses ? `${l.meses} ${l.meses === 1 ? 'mes' : 'meses'}` : '';
    const d = l.dias ? `${l.dias} ${l.dias === 1 ? 'día' : 'días'}` : '';
    return [m, d].filter(Boolean).join(' y ') || '—';
  }

  /** CSV for the bank and the accounting (opens in Excel). */
  exportar(): void {
    const r = this.r!;
    const esc = (v: string) => /[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const n = (x: number) => x.toFixed(2);
    const filas = [
      ['Colaborador', 'Documento', 'Ingreso', 'Entidad', 'Básica', 'Asignación familiar', 'Otros fijos', '1/6 gratificación', 'Remuneración computable', 'Meses', 'Días', 'Días no computables', 'Depósito'],
      ...r.lineas.map((l) => [l.nombre, l.documento, l.ingreso, l.banco ?? '', n(l.basica), n(l.asignacionFamiliar), n(l.otrosFijos), n(l.sextoGratificacion),
        n(l.computable), String(l.meses), String(l.dias), String(l.diasNoComputables), n(l.monto)]),
    ];
    const blob = new Blob(['﻿' + filas.map((f) => f.map(esc).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `cts-${r.deposito.toLowerCase().replace(' ', '-')}.csv` }).click();
    URL.revokeObjectURL(url);
  }

  /** Settlement sheet for the worker (printable HTML), as the law requires after each deposit. */
  hoja(l: LineaCts): void {
    const r = this.r!;
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[ch]);
    const fila = (a: string, b: string) => `<tr><td>${a}</td><td align="right">${b}</td></tr>`;
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Liquidación de CTS · ${esc(l.nombre)}</title>
<body style="font-family:system-ui,sans-serif;padding:40px;color:#1C2433;max-width:720px">
<h1 style="margin:0 0 4px">Liquidación de depósito de CTS</h1><p style="margin:0 0 20px;color:#5B6475">${esc(r.deposito)} · semestre ${esc(r.desde)} al ${esc(r.hasta)}</p>
<p><b>Empleador:</b> ${esc(this.data.empresa)}<br><b>Trabajador:</b> ${esc(l.nombre)} · ${esc(l.documento)}<br><b>Cargo:</b> ${esc(l.cargo)} · <b>Ingreso:</b> ${esc(l.ingreso)}<br><b>Entidad depositaria:</b> ${esc(l.banco ?? '—')}</p>
<h3>Remuneración computable</h3>
<table style="width:100%;border-collapse:collapse" border="1" cellpadding="8">
${fila('Remuneración básica', this.fmt(l.basica))}${l.asignacionFamiliar ? fila('Asignación familiar', this.fmt(l.asignacionFamiliar)) : ''}${l.otrosFijos ? fila('Otros conceptos fijos', this.fmt(l.otrosFijos)) : ''}${l.sextoGratificacion ? fila(`1/6 de la gratificación de ${esc(r.gratificacion)}`, this.fmt(l.sextoGratificacion)) : ''}
<tr><td><b>Total remuneración computable</b></td><td align="right"><b>${this.fmt(l.computable)}</b></td></tr></table>
<h3>Cálculo</h3>
<table style="width:100%;border-collapse:collapse" border="1" cellpadding="8">
${fila(`Por ${l.meses} ${l.meses === 1 ? 'mes' : 'meses'} (${this.fmt(l.computable)} ÷ 12 × ${l.meses})`, this.fmt(Math.round(l.computable / 12 * l.meses * 100) / 100))}${l.dias ? fila(`Por ${l.dias} días (${this.fmt(l.computable)} ÷ 360 × ${l.dias})`, this.fmt(Math.round(l.computable / 360 * l.dias * 100) / 100)) : ''}${l.diasNoComputables ? fila('Días no computables (faltas y permisos sin goce)', String(l.diasNoComputables)) : ''}
<tr><td><b>Monto depositado</b></td><td align="right"><b>${this.fmt(l.monto)}</b></td></tr></table>
<p style="margin-top:48px;display:flex;gap:80px"><span style="border-top:1px solid #1C2433;padding-top:6px;min-width:220px">Empleador</span><span style="border-top:1px solid #1C2433;padding-top:6px;min-width:220px">Trabajador</span></p>
<p style="color:#5B6475;font-size:12px">D.S. 001-97-TR. Se entrega al trabajador dentro de los 5 días hábiles siguientes al depósito.</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `liquidacion-cts-${l.documento}.html` }).click();
    URL.revokeObjectURL(url);
  }
}
