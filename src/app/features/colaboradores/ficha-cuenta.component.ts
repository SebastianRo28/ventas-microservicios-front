import { HttpClient } from '@angular/common/http';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { UiStateService } from '../../core/ui-state.service';
import { CodigoSunat } from './ficha-sunat.component';

export interface CuentaAbono {
  bancoCodigo: string | null; bancoNombre?: string | null; tipoCuenta: string | null; cuenta: string | null; cci: string | null;
  bancoCtsCodigo: string | null; bancoCtsNombre?: string | null; cuentaCts: string | null; resumen?: string | null;
}

/** Banks people usually have their payroll account in, first in the list. */
const PRINCIPALES = ['002', '011', '003', '009', '018'];

/**
 * Collaborator file › pay account: bank (SUNAT table 36), account type and number, CCI for interbank transfers, and
 * the CTS account. Used by the payment run (Remuneraciones › Archivos y Pagos) and the T-Registro (structure 30).
 */
@Component({
  selector: 'app-ficha-cuenta',
  template: `
    <app-modal title="Cuenta de abono" width="560px" (closed)="closed.emit()">
      <div *ngIf="!d" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span></div>
      <ng-container *ngIf="d">
        <h3 class="nx-section__title nx-mt-0">Remuneración</h3>
        <div class="nx-form-grid nx-cuenta__grid">
          <label class="nx-field">Banco
            <select class="nx-select" [(ngModel)]="d.bancoCodigo"><option [ngValue]="null">Sin cuenta (pago en efectivo)</option><option *ngFor="let b of bancos" [value]="b.codigo">{{ b.nombre }}</option></select>
            <span *ngIf="err['bancoCodigo']" class="nx-error">{{ err['bancoCodigo'] }}</span></label>
          <label class="nx-field">Tipo de cuenta
            <select class="nx-select" [(ngModel)]="d.tipoCuenta" [disabled]="!d.bancoCodigo"><option [ngValue]="null">—</option><option *ngFor="let t of tipos" [value]="t">{{ t }}</option></select>
            <span *ngIf="err['tipoCuenta']" class="nx-error">{{ err['tipoCuenta'] }}</span></label>
          <label class="nx-field">Número de cuenta<input class="nx-input" [(ngModel)]="d.cuenta" [disabled]="!d.bancoCodigo" inputmode="numeric" maxlength="24">
            <span *ngIf="err['cuenta']" class="nx-error">{{ err['cuenta'] }}</span></label>
          <label class="nx-field">CCI<input class="nx-input" [(ngModel)]="d.cci" [disabled]="!d.bancoCodigo" inputmode="numeric" maxlength="24" placeholder="20 dígitos">
            <span *ngIf="err['cci']; else ayudaCci" class="nx-error">{{ err['cci'] }}</span>
            <ng-template #ayudaCci><span class="nx-small nx-muted">Para pagarle desde otro banco.</span></ng-template></label>
        </div>
        <h3 class="nx-section__title nx-sunat__titulo">CTS</h3>
        <div class="nx-form-grid nx-cuenta__grid">
          <label class="nx-field">Entidad elegida por el trabajador
            <select class="nx-select" [(ngModel)]="d.bancoCtsCodigo"><option [ngValue]="null">Sin cuenta CTS</option><option *ngFor="let b of bancos" [value]="b.codigo">{{ b.nombre }}</option></select>
            <span *ngIf="err['bancoCtsCodigo']" class="nx-error">{{ err['bancoCtsCodigo'] }}</span></label>
          <label class="nx-field">Número de cuenta CTS<input class="nx-input" [(ngModel)]="d.cuentaCts" [disabled]="!d.bancoCtsCodigo" inputmode="numeric" maxlength="24">
            <span *ngIf="err['cuentaCts']" class="nx-error">{{ err['cuentaCts'] }}</span></label>
        </div>
      </ng-container>
      <ng-container modal-footer>
        <button type="button" class="nx-btn nx-btn--outline" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="nx-btn nx-btn--primary" [disabled]="!d || guardando" (click)="guardar()">{{ guardando ? 'Guardando…' : 'Guardar' }}</button>
      </ng-container>
    </app-modal>
  `,
})
export class FichaCuentaComponent implements OnInit {
  @Input({ required: true }) colaboradorId!: number;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<CuentaAbono>();

  d: CuentaAbono | null = null;
  bancos: CodigoSunat[] = [];
  readonly tipos = ['Ahorros', 'Corriente', 'Sueldo'];
  err: Record<string, string> = {};
  guardando = false;

  constructor(private http: HttpClient, private ui: UiStateService) {}

  ngOnInit(): void {
    this.http.get<CodigoSunat[]>(`${API_URL}/sunat/tablas/banco`).subscribe((b) => {
      const orden = (c: string) => { const i = PRINCIPALES.indexOf(c); return i < 0 ? 99 : i; };
      this.bancos = [...b].sort((x, y) => orden(x.codigo) - orden(y.codigo) || x.nombre.localeCompare(y.nombre));
    });
    this.http.get<CuentaAbono>(`${API_URL}/colaboradores/${this.colaboradorId}/cuenta`).subscribe({
      next: (c) => (this.d = { ...c }),
      error: (e) => { this.ui.toast(mensajeError(e)); this.closed.emit(); },
    });
  }

  guardar(): void {
    const d = this.d!;
    if (!d.bancoCodigo) { d.tipoCuenta = d.cuenta = d.cci = null; }
    if (!d.bancoCtsCodigo) d.cuentaCts = null;
    this.guardando = true;
    this.err = {};
    this.http.put<CuentaAbono>(`${API_URL}/colaboradores/${this.colaboradorId}/cuenta`, d).subscribe({
      next: (c) => { this.guardando = false; this.ui.toast('Cuenta de abono guardada'); this.saved.emit(c); this.closed.emit(); },
      error: (e) => {
        this.guardando = false;
        const errores = e?.error?.errors as Record<string, string[]> | undefined;
        if (e?.status === 400 && errores) for (const [k, v] of Object.entries(errores)) this.err[k.charAt(0).toLowerCase() + k.slice(1)] = v[0];
        this.ui.toast(mensajeError(e));
      },
    });
  }
}
