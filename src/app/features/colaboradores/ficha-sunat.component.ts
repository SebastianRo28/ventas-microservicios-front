import { HttpClient } from '@angular/common/http';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { Subject, debounceTime, map, switchMap } from 'rxjs';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { UiStateService } from '../../core/ui-state.service';

export interface CodigoSunat { codigo: string; nombre: string; }
export interface DatosSunat {
  apellidoPaterno: string | null; apellidoMaterno: string | null; sexo: string | null; nacionalidad: string | null; paisEmisor: string | null;
  celular: string | null; correo: string | null; via: string | null; nombreVia: string | null; numeroVia: string | null; interior: string | null;
  zona: string | null; nombreZona: string | null; referencia: string | null; ubigeo: string | null; educacion: string | null; ocupacion: string | null;
  categoria: string | null; tipoContrato: string | null; situacionEspecial: string | null; eps: string | null;
  discapacidad: boolean; jornadaAtipica: boolean; jornadaMaxima: boolean; horarioNocturno: boolean;
}
export interface FichaSunat {
  datos: DatosSunat; faltantes: string[]; nombres: Record<string, string | null>; tipoTrabajador: string;
  regimenPensionario: string; remuneracionBasica: number; tipoPago: string; cuspp: string;
}

type Buscable = 'ubigeo' | 'ocupacion' | 'nacionalidad' | 'pais';

/**
 * Collaborator file › "Datos para SUNAT (T-Registro)": the data SUNAT asks for the registration that the file does not
 * have (sex, nationality, structured address with ubigeo, education, occupation…), with the official code tables.
 */
@Component({
  selector: 'app-ficha-sunat',
  template: `
    <app-modal title="Datos para SUNAT (T-Registro)" width="820px" (closed)="closed.emit()">
      <div *ngIf="!f" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>
      <ng-container *ngIf="f">
        <div *ngIf="f.faltantes.length" class="nx-banner nx-banner--warning nx-banner--compact nx-mb-16" role="note">
          <app-icon name="alert" [size]="18"></app-icon>
          <span class="nx-grow">Faltan para el alta: {{ f.faltantes.join(' · ') }}.</span>
        </div>
        <div *ngIf="!f.faltantes.length" class="nx-banner nx-banner--green nx-banner--compact nx-mb-16" role="note">
          <app-icon name="check" [size]="18"></app-icon><span class="nx-grow">Datos completos: se incluye en los archivos del T-Registro.</span>
        </div>

        <h3 class="nx-section__title nx-mt-0">Datos personales</h3>
        <div class="nx-form-grid">
          <label class="nx-field">Apellido paterno<input class="nx-input" [(ngModel)]="d.apellidoPaterno" maxlength="40"><span *ngIf="err['apellidoPaterno']" class="nx-error">{{ err['apellidoPaterno'] }}</span></label>
          <label class="nx-field">Apellido materno<input class="nx-input" [(ngModel)]="d.apellidoMaterno" maxlength="40"></label>
          <label class="nx-field">Sexo
            <select class="nx-select" [(ngModel)]="d.sexo"><option [ngValue]="null">Elige…</option><option value="1">Masculino</option><option value="2">Femenino</option></select>
            <span *ngIf="err['sexo']" class="nx-error">{{ err['sexo'] }}</span></label>
          <ng-container *ngTemplateOutlet="buscar; context: { t: 'nacionalidad', label: 'Nacionalidad' }"></ng-container>
          <ng-container *ngIf="pasaporte"><ng-container *ngTemplateOutlet="buscar; context: { t: 'pais', label: 'País emisor del pasaporte' }"></ng-container></ng-container>
          <label class="nx-field">Celular<input class="nx-input" [(ngModel)]="d.celular" inputmode="numeric" maxlength="9" placeholder="9XXXXXXXX"><span *ngIf="err['celular']" class="nx-error">{{ err['celular'] }}</span></label>
          <label class="nx-field">Correo<input class="nx-input" type="email" [(ngModel)]="d.correo" maxlength="50"><span *ngIf="err['correo']" class="nx-error">{{ err['correo'] }}</span></label>
        </div>

        <h3 class="nx-section__title nx-sunat__titulo">Dirección</h3>
        <div class="nx-form-grid">
          <label class="nx-field">Tipo de vía
            <select class="nx-select" [(ngModel)]="d.via"><option [ngValue]="null">Elige…</option><option *ngFor="let o of t['via']" [value]="o.codigo">{{ o.nombre | titlecase }}</option></select></label>
          <label class="nx-field">Nombre de vía<input class="nx-input" [(ngModel)]="d.nombreVia" maxlength="20"><span *ngIf="err['nombreVia']" class="nx-error">{{ err['nombreVia'] }}</span></label>
          <div class="nx-form-grid nx-sunat__par">
            <label class="nx-field">Número<input class="nx-input" [(ngModel)]="d.numeroVia" maxlength="4"></label>
            <label class="nx-field">Interior<input class="nx-input" [(ngModel)]="d.interior" maxlength="4"></label>
          </div>
          <label class="nx-field">Tipo de zona
            <select class="nx-select" [(ngModel)]="d.zona"><option [ngValue]="null">Ninguna</option><option *ngFor="let o of t['zona']" [value]="o.codigo">{{ o.nombre | titlecase }}</option></select></label>
          <label class="nx-field">Nombre de zona<input class="nx-input" [(ngModel)]="d.nombreZona" maxlength="20"></label>
          <label class="nx-field">Referencia<input class="nx-input" [(ngModel)]="d.referencia" maxlength="40"></label>
          <ng-container *ngTemplateOutlet="buscar; context: { t: 'ubigeo', label: 'Distrito', ph: 'Escribe el distrito' }"></ng-container>
        </div>

        <h3 class="nx-section__title nx-sunat__titulo">Datos laborales</h3>
        <div class="nx-form-grid">
          <label class="nx-field">Categoría ocupacional
            <select class="nx-select" [(ngModel)]="d.categoria" (ngModelChange)="cambioCategoria()"><option *ngFor="let o of t['categoria']" [value]="o.codigo">{{ o.nombre | titlecase }}</option></select></label>
          <ng-container *ngTemplateOutlet="buscar; context: { t: 'ocupacion', label: 'Ocupación', ph: 'Escribe la ocupación' }"></ng-container>
          <label class="nx-field">Tipo de contrato
            <select class="nx-select" [(ngModel)]="d.tipoContrato"><option [ngValue]="null">Elige…</option><option *ngFor="let o of t['contrato']" [value]="o.codigo">{{ o.nombre }}</option></select>
            <span *ngIf="err['tipoContrato']" class="nx-error">{{ err['tipoContrato'] }}</span></label>
          <label class="nx-field">Situación educativa
            <select class="nx-select" [(ngModel)]="d.educacion"><option [ngValue]="null">Elige…</option><option *ngFor="let o of t['educacion']" [value]="o.codigo">{{ o.nombre | titlecase }}</option></select></label>
          <label class="nx-field">Situación especial
            <select class="nx-select" [(ngModel)]="d.situacionEspecial"><option *ngFor="let o of t['situacionEspecial']" [value]="o.codigo">{{ o.nombre | titlecase }}</option></select></label>
          <label class="nx-field">EPS
            <select class="nx-select" [(ngModel)]="d.eps"><option [ngValue]="null">Sin EPS (solo EsSalud)</option><option *ngFor="let o of t['eps']" [value]="o.codigo">{{ o.nombre }}</option></select></label>
        </div>
        <div class="nx-sunat__checks">
          <label class="nx-check nx-check--plain"><input type="checkbox" [(ngModel)]="d.discapacidad">Persona con discapacidad</label>
          <label class="nx-check nx-check--plain"><input type="checkbox" [(ngModel)]="d.jornadaMaxima">Sujeto a jornada máxima</label>
          <label class="nx-check nx-check--plain"><input type="checkbox" [(ngModel)]="d.jornadaAtipica">Jornada atípica o acumulativa</label>
          <label class="nx-check nx-check--plain"><input type="checkbox" [(ngModel)]="d.horarioNocturno">Horario nocturno</label>
        </div>
        <p class="nx-hint">Se toman de la ficha: régimen pensionario {{ regimen }}, CUSPP {{ f.cuspp || '—' }}, remuneración básica S/ {{ f.remuneracionBasica | number: '1.2-2' }} y pago {{ f.tipoPago === '2' ? 'por depósito en cuenta' : 'en efectivo' }}. Códigos de las tablas paramétricas de SUNAT.</p>
      </ng-container>

      <ng-template #buscar let-t="t" let-label="label" let-ph="ph">
        <div class="nx-field nx-sunat__buscar">
          <span>{{ label }}</span>
          <input class="nx-input" [ngModel]="texto[t]" (ngModelChange)="escribir(t, $event)" (focus)="abierto = t" (blur)="cerrar()"
                 [placeholder]="ph || 'Escribe para buscar'" autocomplete="off" role="combobox" [attr.aria-expanded]="abierto === t" [attr.aria-label]="label">
          <ul *ngIf="abierto === t && opciones[t].length" class="nx-sunat__opciones" role="listbox">
            <li *ngFor="let o of opciones[t]" role="option" (mousedown)="elegir(t, o)"><code>{{ o.codigo }}</code> {{ o.nombre }}</li>
          </ul>
          <span *ngIf="err[campo(t)]" class="nx-error">{{ err[campo(t)] }}</span>
        </div>
      </ng-template>

      <ng-container modal-footer>
        <button type="button" class="nx-btn nx-btn--outline" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="nx-btn nx-btn--primary" [disabled]="!f || guardando" (click)="guardar()">{{ guardando ? 'Guardando…' : 'Guardar' }}</button>
      </ng-container>
    </app-modal>
  `,
})
export class FichaSunatComponent implements OnInit {
  @Input({ required: true }) colaboradorId!: number;
  @Input() tipoDocumento = 'DNI';
  @Output() closed = new EventEmitter<void>();
  /** Emits the fields still missing after saving. */
  @Output() saved = new EventEmitter<string[]>();

  f: FichaSunat | null = null;
  d!: DatosSunat;
  t: Record<string, CodigoSunat[]> = {};
  texto: Record<string, string> = { ubigeo: '', ocupacion: '', nacionalidad: '', pais: '' };
  opciones: Record<string, CodigoSunat[]> = { ubigeo: [], ocupacion: [], nacionalidad: [], pais: [] };
  abierto: string | null = null;
  err: Record<string, string> = {};
  guardando = false;
  private busqueda = new Subject<{ t: string; q: string }>();

  constructor(private http: HttpClient, private ui: UiStateService) {
    this.busqueda.pipe(debounceTime(200), switchMap(({ t, q }) =>
      this.http.get<CodigoSunat[]>(`${API_URL}/sunat/tablas/${t}`, { params: { q, ...(t === 'ocupacion' ? { categoria: this.d.categoria ?? '03' } : {}) } })
        .pipe(map((r) => ({ t, r }))))).subscribe(({ t, r }) => (this.opciones[t] = r));
  }

  get pasaporte(): boolean { return this.tipoDocumento === 'Pasaporte'; }
  get regimen(): string { return ({ '02': 'ONP', '21': 'AFP Integra', '22': 'AFP Horizonte', '23': 'AFP Profuturo', '24': 'AFP Prima', '25': 'AFP Habitat' } as Record<string, string>)[this.f?.regimenPensionario ?? ''] ?? 'sin registrar'; }

  ngOnInit(): void {
    for (const n of ['via', 'zona', 'educacion', 'contrato', 'categoria', 'situacionEspecial', 'eps'])
      this.http.get<CodigoSunat[]>(`${API_URL}/sunat/tablas/${n}`).subscribe((r) => (this.t[n] = r));
    this.http.get<FichaSunat>(`${API_URL}/colaboradores/${this.colaboradorId}/sunat`).subscribe({
      next: (f) => this.cargar(f),
      error: (e) => { this.ui.toast(mensajeError(e)); this.closed.emit(); },
    });
  }

  private cargar(f: FichaSunat): void {
    this.f = f;
    this.d = { ...f.datos };
    const n = f.nombres;
    this.texto = { ubigeo: n['ubigeo'] ?? '', ocupacion: n['ocupacion'] ?? '', nacionalidad: n['nacionalidad'] ?? '', pais: n['pais'] ?? '' };
  }

  campo(t: string): string { return t === 'pais' ? 'paisEmisor' : t; }

  escribir(t: string, q: string): void {
    this.texto[t] = q;
    (this.d as unknown as Record<string, string | null>)[this.campo(t)] = null;
    this.abierto = t;
    if (q.trim().length >= 2) this.busqueda.next({ t, q });
    else this.opciones[t] = [];
  }

  elegir(t: string, o: CodigoSunat): void {
    (this.d as unknown as Record<string, string | null>)[this.campo(t)] = o.codigo;
    this.texto[t] = o.nombre;
    this.opciones[t] = [];
    this.abierto = null;
  }

  cerrar(): void { setTimeout(() => (this.abierto = null), 150); }

  /** The occupation must be valid for the category: clear it when the category changes. */
  cambioCategoria(): void {
    if (this.d.ocupacion) { this.d.ocupacion = null; this.texto['ocupacion'] = ''; }
  }

  guardar(): void {
    this.guardando = true;
    this.err = {};
    this.http.put<FichaSunat>(`${API_URL}/colaboradores/${this.colaboradorId}/sunat`, this.d).subscribe({
      next: (f) => {
        this.guardando = false;
        this.saved.emit(f.faltantes);
        this.ui.toast(f.faltantes.length ? `Guardado · faltan ${f.faltantes.length} ${f.faltantes.length === 1 ? 'dato' : 'datos'} para el alta` : 'Datos para SUNAT completos');
        this.closed.emit();
      },
      error: (e) => {
        this.guardando = false;
        const errores = e?.error?.errors as Record<string, string[]> | undefined;
        if (e?.status === 400 && errores) {
          for (const [k, v] of Object.entries(errores)) this.err[k.charAt(0).toLowerCase() + k.slice(1)] = v[0];
        }
        this.ui.toast(mensajeError(e));
      },
    });
  }
}
