import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { ContextoService } from '../../core/contexto.service';
import { soles } from '../../core/format';
import { MARCAS, PagosCuenta, PagosService } from '../../core/pagos.service';
import { UiStateService } from '../../core/ui-state.service';
import { Tramo, mensual } from '../../core/tarifas';
import { ExportacionService } from '../login/cuenta-suspendida.component';

interface PlanInfo { codigo: string; nombre: string; precio: number; limiteEmpresas: number; limiteAlmacenamientoGb: number; limiteAdmins: number; limiteApiPorMinuto: number; minimo: number; }
interface ModuloCuenta { codigo: string; nombre: string; descripcion: string; beneficios: string[]; precio: number; estado: 'Incluido' | 'Contratado' | 'Disponible'; solicitudPendiente: boolean; }
interface Factura {
  numero: string; periodo: string; emitida: string; vence: string; colaboradores: number; subtotal: number; igv: number; total: number; estado: string; sunatEstado: string;
  pagadaEn: string | null; medioPago: string | null; proximoCobro: string | null; ultimoCobro: string | null;
}
interface DatosFacturacion { razonSocial: string; ruc: string; direccionFiscal: string | null; correoFacturacion: string | null; }
interface UsoLimite { clave: string; nombre: string; usado: number; maximo: number; unidad: string; pct: number; estado: 'ok' | 'aviso' | 'bloqueado'; }
interface EstadoCuenta {
  plan: PlanInfo; estado: string; trialHasta: string | null; modulos: ModuloCuenta[]; colaboradores: number;
  estimado: { precioPorColaborador: number; subtotal: number; igv: number; total: number; minimo: number; pactada: boolean };
  facturas: Factura[]; facturacion: DatosFacturacion; limites: UsoLimite[]; planes: PlanInfo[];
  /** In trial (or suspended because it ended): the "Contrata Nexo RH" section is shown. */
  contratable: boolean; formaPago: 'Tarjeta' | 'Transferencia' | null;
  transferencia: { banco: string; titular: string | null; ruc: string | null; cuenta: string; cci: string | null } | null;
  precios: { codigo: string; nombre: string; descripcion: string; precio: number; minimo: number }[];
  /** Volume tiers applied to the plan and module prices. */
  tramos: Tramo[];
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * ⚙ Administración › Estado de cuenta (P-MT.4): plan, módulos contratados y disponibles (con "Solicitar
 * información"), colaboradores facturables, próxima factura estimada, facturas, límites del plan y datos de facturación.
 */
@Component({
  selector: 'app-estado-cuenta',
  template: `
    <app-page-header title="Estado de cuenta" [crumbs]="['Administración']" [askAi]="false">
      <button type="button" class="nx-btn nx-btn--outline" [disabled]="descargando" (click)="descargarDatos()"><app-icon name="download" [size]="16"></app-icon>{{ descargando ? 'Preparando…' : 'Descargar todos mis datos' }}</button>
    </app-page-header>
    <div *ngIf="!c" class="nx-skel" role="status" aria-label="Cargando"><span></span><span></span><span></span></div>
    <ng-container *ngIf="c">
      <div class="nx-grid nx-grid--4 nx-mb-16">
        <div class="nx-card nx-stat"><span>Plan</span><b class="nx-stat__text">Nexo RH {{ c.plan.nombre }}</b>
          <span class="nx-badge nx-badge--sm" [ngClass]="tonoEstado">{{ c.estado === 'Trial' ? 'Prueba gratuita' : c.estado }}</span></div>
        <div class="nx-card nx-stat"><span>Colaboradores facturables</span><b>{{ c.colaboradores }}</b></div>
        <div class="nx-card nx-stat"><span>Próxima factura estimada</span><b class="nx-stat__text">{{ fmt(c.estimado.total) }}</b></div>
        <div class="nx-card nx-stat"><span>Saldo pendiente</span><b class="nx-stat__text">{{ fmt(pendiente) }}</b></div>
      </div>

      <!-- Contract at the end of (or during) the free trial: plan, modules and payment method. -->
      <section *ngIf="c.contratable" class="nx-card nx-pad nx-mb-16 nx-contratar" aria-labelledby="nx-contratar-t">
        <div class="nx-contratar__head">
          <div>
            <h2 id="nx-contratar-t" class="nx-section__title nx-mt-0">Contrata Nexo RH</h2>
            <p class="nx-muted nx-mt-0">{{ c.estado === 'Trial' ? 'Durante la prueba tienes todos los módulos. Elige los que quieres mantener: lo que configuraste se queda tal cual.' : 'Tu prueba gratuita terminó. Contrata para volver a usar la plataforma con todo lo que configuraste.' }}</p>
          </div>
          <span *ngIf="c.trialHasta && c.estado === 'Trial'" class="nx-badge nx-tone-info">Prueba hasta el {{ c.trialHasta | date: 'dd/MM/yyyy' }}</span>
        </div>

        <h3 class="nx-subtitle">1. Plan</h3>
        <div class="nx-contratar__planes" role="radiogroup" aria-label="Plan">
          <label *ngFor="let pl of c.planes" class="nx-contratar__opcion" [class.is-on]="k.plan === pl.codigo">
            <input type="radio" name="k-plan" [value]="pl.codigo" [(ngModel)]="k.plan">
            <b>{{ pl.nombre }}</b><span>{{ fmt(pl.precio) }} por colaborador · mínimo {{ fmt(pl.minimo) }}</span>
            <small>{{ pl.limiteEmpresas === 1 ? '1 empresa' : 'Hasta ' + pl.limiteEmpresas + ' empresas' }} · {{ pl.limiteAdmins }} administradores</small>
          </label>
        </div>

        <h3 class="nx-subtitle">2. Módulos</h3>
        <div class="nx-contratar__mods">
          <label *ngFor="let m of modulosContratables" class="nx-check nx-contratar__mod">
            <input type="checkbox" [checked]="k.modulos.has(m.codigo)" (change)="alternarModulo(m.codigo)">
            <span class="nx-grow"><b>{{ m.nombre }}</b><small class="nx-muted">{{ m.descripcion }}</small></span>
            <span class="nx-small">+{{ fmt(m.precio) }}</span>
          </label>
        </div>

        <h3 class="nx-subtitle">3. Forma de pago</h3>
        <div class="nx-contratar__planes" role="radiogroup" aria-label="Forma de pago">
          <label class="nx-contratar__opcion" [class.is-on]="k.formaPago === 'Tarjeta'">
            <input type="radio" name="k-pago" value="Tarjeta" [(ngModel)]="k.formaPago">
            <b><app-icon name="card" [size]="16"></app-icon> Tarjeta</b><span>Cobro automático de cada factura</span>
            <small *ngIf="p?.tarjeta as t">{{ marca(t.marca) }} {{ ultimos(t.tarjeta) }}</small>
            <small *ngIf="!p?.tarjeta">Necesitas registrar una tarjeta</small>
          </label>
          <label class="nx-contratar__opcion" [class.is-on]="k.formaPago === 'Transferencia'">
            <input type="radio" name="k-pago" value="Transferencia" [(ngModel)]="k.formaPago">
            <b><app-icon name="building" [size]="16"></app-icon> Transferencia</b><span>Pagas cada factura desde tu banco</span>
            <small>Confirmamos tu pago en 1 día hábil</small>
          </label>
        </div>
        <div *ngIf="k.formaPago === 'Tarjeta' && !p?.tarjeta" class="nx-banner nx-banner--compact nx-mt-12" role="note">
          <app-icon name="info" [size]="18"></app-icon><span class="nx-grow">Registra tu tarjeta para contratar con cobro automático.</span>
          <button type="button" class="nx-btn nx-btn--outline nx-btn--sm" [disabled]="!p?.configurado" (click)="abrirRegistro()">Registrar tarjeta</button>
        </div>
        <div *ngIf="k.formaPago === 'Transferencia'" class="nx-contratar__banco nx-mt-12">
          <ng-container *ngIf="c.transferencia as b; else sinBanco">
            <b>Datos para la transferencia</b>
            <span>{{ b.banco }} · {{ b.titular }}{{ b.ruc ? ' · RUC ' + b.ruc : '' }}</span>
            <span>Cuenta {{ b.cuenta }}{{ b.cci ? ' · CCI ' + b.cci : '' }}</span>
            <small class="nx-muted">Indica el número de factura en la transferencia. Te enviamos cada factura a {{ c.facturacion.correoFacturacion || 'tu correo de facturación' }}.</small>
          </ng-container>
          <ng-template #sinBanco><span class="nx-muted">Te enviaremos los datos bancarios junto con tu primera factura.</span></ng-template>
        </div>

        <div class="nx-contratar__resumen">
          <div>
            <span class="nx-muted nx-small">Estimado mensual con tus {{ c.colaboradores }} colaboradores actuales</span>
            <b>{{ fmt(totalContrato) }}</b>
            <small class="nx-muted">{{ fmt(precioContrato) }} por colaborador los primeros 100, menos desde el 101 · mínimo {{ fmt(minimoContrato) }} al mes · más IGV. Lo que queda de este mes no se cobra: tu primera factura es la del próximo mes completo.</small>
          </div>
          <div class="nx-contratar__accion">
            <label class="nx-check"><input type="checkbox" [(ngModel)]="k.acepto">Acepto las condiciones del servicio y la facturación mensual</label>
            <button type="button" class="nx-btn nx-btn--primary" [disabled]="contratando || !k.formaPago || !k.acepto || (k.formaPago === 'Tarjeta' && !p?.tarjeta)" (click)="contratar()">
              {{ contratando ? 'Contratando…' : 'Contratar' }}
            </button>
          </div>
        </div>
      </section>

      <div class="nx-grid nx-grid--2 nx-mb-16">
        <section class="nx-card nx-pad">
          <h2 class="nx-section__title">Tu suscripción</h2>
          <div *ngIf="c.formaPago" class="nx-fieldrow"><span>Forma de pago</span><span>{{ c.formaPago === 'Tarjeta' ? 'Tarjeta con cobro automático' : 'Transferencia bancaria' }}</span></div>
          <div class="nx-fieldrow"><span>Precio por colaborador</span><span>{{ fmt(c.estimado.precioPorColaborador) }} al mes + IGV{{ c.estimado.pactada ? ' (precio pactado)' : ' los primeros 100 (plan ' + fmt(c.plan.precio) + ' + módulos); luego baja por volumen' }}</span></div>
          <div *ngIf="!c.estimado.pactada" class="nx-fieldrow"><span>Mínimo mensual</span><span>{{ fmt(c.estimado.minimo) }} + IGV</span></div>
          <div class="nx-fieldrow"><span>Facturación</span><span>Mensual, el día 1 de cada mes · vence a fin de mes</span></div>
          <div class="nx-fieldrow"><span>Cálculo de la próxima factura</span><span>{{ c.colaboradores }} colaboradores{{ c.estimado.pactada ? ' × ' + fmt(c.estimado.precioPorColaborador) : (c.estimado.subtotal <= c.estimado.minimo ? ' (aplica el mínimo)' : ' con tramos por volumen') }} = {{ fmt(c.estimado.subtotal) }} + IGV {{ fmt(c.estimado.igv) }}</span></div>
          <div *ngIf="c.trialHasta" class="nx-fieldrow"><span>Fin de la prueba gratuita</span><span>{{ c.trialHasta | date: 'dd/MM/yyyy' }}</span></div>
        </section>
        <section class="nx-card nx-pad">
          <h2 class="nx-section__title">Límites del plan</h2>
          <div *ngFor="let l of c.limites" class="nx-limite">
            <div class="nx-fieldrow"><span>{{ l.nombre }}</span><span>{{ l.maximo === 0 ? 'No incluido' : (l.usado | number: '1.0-3') + ' de ' + l.maximo + (l.unidad ? ' ' + l.unidad : '') }}</span></div>
            <div *ngIf="l.maximo > 0" class="nx-limite__barra" [class.is-aviso]="l.estado === 'aviso'" [class.is-mal]="l.estado === 'bloqueado'"><span [style.width.%]="l.pct"></span></div>
          </div>
        </section>
      </div>

      <section class="nx-card nx-pad nx-mb-16">
        <h2 class="nx-section__title">Módulos</h2>
        <div class="nx-cuenta-modulos">
          <article *ngFor="let m of c.modulos" class="nx-cuenta-modulo" [class.is-disponible]="m.estado === 'Disponible'">
            <div class="nx-acceso__fila">
              <b>{{ m.nombre }}</b>
              <span class="nx-badge nx-badge--sm" [ngClass]="m.estado === 'Disponible' ? '' : 'nx-tone-success'">{{ m.estado }}</span>
            </div>
            <p class="nx-muted nx-small nx-mt-0">{{ m.descripcion }}</p>
            <div class="nx-acceso__fila">
              <span class="nx-small">{{ m.estado === 'Incluido' ? 'Incluido en tu plan' : fmt(m.precio) + ' por colaborador' }}</span>
              <ng-container *ngIf="m.estado === 'Disponible'">
                <span *ngIf="m.solicitudPendiente" class="nx-small nx-muted">Solicitud enviada</span>
                <button *ngIf="!m.solicitudPendiente" type="button" class="nx-btn nx-btn--outline nx-btn--sm" (click)="ctx.mostrarBloqueado(m.codigo)">Solicitar información</button>
              </ng-container>
            </div>
          </article>
        </div>
      </section>

      <section *ngIf="p" class="nx-card nx-pad nx-mb-16" aria-labelledby="nx-medio-pago">
        <div class="nx-acceso__fila">
          <h2 id="nx-medio-pago" class="nx-section__title nx-mt-0">Medio de pago y cobro automático</h2>
          <span *ngIf="p.modo !== 'Produccion'" class="nx-badge nx-badge--sm nx-tone-warning">{{ p.modo === 'Simulado' ? 'Modo de prueba (sin Izipay)' : 'Izipay · ambiente de pruebas' }}</span>
        </div>
        <ng-container *ngIf="p.tarjeta as t; else sinTarjeta">
          <div class="nx-tarjeta">
            <app-icon name="card" [size]="20"></app-icon>
            <div class="nx-grow">
              <b>{{ marca(t.marca) }} {{ ultimos(t.tarjeta) }}</b>
              <div class="nx-small nx-muted">{{ t.titular || 'Titular no informado' }} · registrada el {{ t.registradaEn }} por {{ t.autorizadoPor }}</div>
            </div>
            <button type="button" class="nx-btn nx-btn--outline nx-btn--sm" [disabled]="!p.configurado" (click)="abrirRegistro()">Cambiar tarjeta</button>
            <button type="button" class="nx-btn nx-btn--outline nx-btn--sm" (click)="confirmarRetiro = true">Retirar</button>
          </div>
          <p class="nx-hint">Cada factura se cobra automáticamente en esta tarjeta el día de su emisión. Si el banco la rechaza, lo volvemos a intentar a los 3 y a los 7 días, y te avisamos por correo.</p>
        </ng-container>
        <ng-template #sinTarjeta>
          <p class="nx-muted nx-mt-0">No tienes una tarjeta registrada. Regístrala para que tus facturas se paguen solas cada mes y evitar la suspensión del servicio por falta de pago.</p>
          <button type="button" class="nx-btn nx-btn--primary" [disabled]="!p.configurado" (click)="abrirRegistro()"><app-icon name="card" [size]="16"></app-icon>Registrar tarjeta</button>
          <p *ngIf="!p.configurado" class="nx-hint">El cobro con tarjeta todavía no está disponible.</p>
        </ng-template>

        <ng-container *ngIf="p.cobros.length">
          <h3 class="nx-subtitle nx-mt-16">Últimos cobros</h3>
          <div class="nx-dt__scroll">
            <table class="nx-table" aria-label="Cobros con tarjeta">
              <thead><tr><th>Fecha</th><th>Factura</th><th class="nx-num">Monto</th><th>Tarjeta</th><th>Origen</th><th>Resultado</th></tr></thead>
              <tbody>
                <tr *ngFor="let x of p.cobros.slice(0, 10)">
                  <td>{{ x.fecha }}</td><td>{{ x.factura }}</td><td class="nx-num">{{ fmt(x.monto) }}</td><td>{{ x.tarjeta }}</td>
                  <td>{{ origen(x.origen) }}</td>
                  <td><span class="nx-badge nx-badge--sm" [ngClass]="tonoCobro(x.estado)">{{ x.estado }}</span>
                    <span *ngIf="x.estado !== 'Aprobado' && x.mensaje" class="nx-small nx-muted"> {{ x.mensaje }}</span>
                    <span *ngIf="x.codigoAutorizacion" class="nx-small nx-muted"> · Aut. {{ x.codigoAutorizacion }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>
      </section>

      <section class="nx-card nx-dt__scroll nx-mb-16">
        <table class="nx-table" aria-label="Facturas">
          <thead><tr><th>Factura</th><th>Período</th><th>Emitida</th><th>Vence</th><th class="nx-num">Colaboradores</th><th class="nx-num">Subtotal</th><th class="nx-num">Total (con IGV)</th><th>Estado</th><th>SUNAT</th><th>Acciones</th></tr></thead>
          <tbody>
            <tr *ngFor="let x of c.facturas">
              <td><b>{{ x.numero }}</b></td><td>{{ periodo(x.periodo) }}</td><td>{{ x.emitida }}</td><td>{{ x.vence }}</td>
              <td class="nx-num">{{ x.colaboradores }}</td><td class="nx-num">{{ fmt(x.subtotal) }}</td><td class="nx-num">{{ fmt(x.total) }}</td>
              <td><span class="nx-badge" [ngClass]="x.estado === 'Pagada' ? 'nx-tone-success' : x.estado === 'Vencida' ? 'nx-tone-danger' : 'nx-tone-warning'">{{ x.estado }}</span>
                <div *ngIf="x.estado === 'Pagada' && x.medioPago" class="nx-small nx-muted">{{ x.medioPago }}<ng-container *ngIf="x.pagadaEn"> · {{ x.pagadaEn.slice(0, 10) }}</ng-container></div>
                <div *ngIf="x.estado !== 'Pagada' && x.ultimoCobro" class="nx-small nx-error-text">{{ x.ultimoCobro }}</div>
                <div *ngIf="x.estado !== 'Pagada' && x.proximoCobro" class="nx-small nx-muted">Próximo cobro: {{ x.proximoCobro }}</div></td>
              <td class="nx-small nx-muted">{{ x.sunatEstado }}</td>
              <td class="nx-nowrap">
                <button *ngIf="x.estado !== 'Pagada' && p?.tarjeta" type="button" class="nx-btn nx-btn--primary nx-btn--sm" [disabled]="pagando" (click)="aPagar = x">Pagar ahora</button>
                <button type="button" class="nx-icon-btn nx-icon-btn--ghost nx-icon-btn--sm" [attr.aria-label]="'Descargar ' + x.numero" (click)="descargar(x)"><app-icon name="download" [size]="16"></app-icon></button>
              </td>
            </tr>
            <tr *ngIf="!c.facturas.length"><td colspan="10" class="nx-muted">Todavía no hay facturas.</td></tr>
          </tbody>
        </table>
      </section>

      <form class="nx-card nx-settings" (ngSubmit)="guardarFacturacion()">
        <h2 class="nx-section__title nx-mt-0">Datos de facturación</h2>
        <div class="nx-form-grid">
          <label class="nx-field">Razón social*<input class="nx-input" name="rs" maxlength="160" [(ngModel)]="f.razonSocial" [class.is-invalid]="errores['razonSocial']">
            <span *ngIf="errores['razonSocial']" class="nx-error">{{ errores['razonSocial'] }}</span></label>
          <label class="nx-field">RUC*<input class="nx-input" name="ruc" maxlength="11" inputmode="numeric" [(ngModel)]="f.ruc" [class.is-invalid]="errores['ruc']">
            <span *ngIf="errores['ruc']" class="nx-error">{{ errores['ruc'] }}</span></label>
          <label class="nx-field">Correo para las facturas<input class="nx-input" name="cf" type="email" [(ngModel)]="f.correoFacturacion" [class.is-invalid]="errores['correoFacturacion']">
            <span *ngIf="errores['correoFacturacion']" class="nx-error">{{ errores['correoFacturacion'] }}</span></label>
          <label class="nx-field nx-span-3">Dirección fiscal<input class="nx-input" name="df" maxlength="200" [(ngModel)]="f.direccionFiscal"></label>
        </div>
        <p class="nx-hint">La factura electrónica se emitirá a través de un proveedor autorizado por SUNAT (OSE/PSE); la integración está pendiente.</p>
        <div class="nx-settings__foot"><button type="submit" class="nx-btn nx-btn--primary" [disabled]="guardando">{{ guardando ? 'Guardando…' : 'Guardar' }}</button></div>
      </form>
    </ng-container>

    <app-modal *ngIf="registro && p" title="Registrar tarjeta" width="520px" (closed)="registro = false">
      <p class="nx-mt-0">{{ p.modo === 'Simulado' ? 'Estás en modo de prueba: no se usa Izipay ni se cobra dinero real.' : 'Ingresarás los datos de tu tarjeta en el formulario seguro de Izipay. Nexo RH no ve ni guarda el número de tu tarjeta.' }}</p>
      <fieldset *ngIf="p.modo === 'Simulado'" class="nx-checks nx-fieldset">
        <legend class="nx-small">Tarjeta de prueba</legend>
        <label class="nx-radio-card" [class.is-on]="simulada === 'aprobada'"><input type="radio" name="sim" value="aprobada" [(ngModel)]="simulada"> Visa •••• 1111 · los cobros se aprueban</label>
        <label class="nx-radio-card" [class.is-on]="simulada === 'rechazada'"><input type="radio" name="sim" value="rechazada" [(ngModel)]="simulada"> Mastercard •••• 1127 · el banco rechaza los cobros</label>
      </fieldset>
      <label class="nx-check nx-check--arriba nx-mt-16"><input type="checkbox" name="autorizo" [(ngModel)]="autorizo"> <span>{{ p.textoAutorizacion }}</span></label>
      <ng-container modal-footer>
        <button type="button" class="nx-btn nx-btn--outline" (click)="registro = false">Cancelar</button>
        <button type="button" class="nx-btn nx-btn--primary" [disabled]="!autorizo || registrando" (click)="registrar()">
          {{ registrando ? 'Abriendo…' : p.modo === 'Simulado' ? 'Registrar tarjeta de prueba' : 'Continuar a Izipay' }}</button>
      </ng-container>
    </app-modal>

    <app-modal *ngIf="aPagar && p?.tarjeta" title="Pagar factura" width="480px" (closed)="aPagar = null">
      <p class="nx-mt-0">Cargaremos <b>{{ fmt(aPagar.total) }}</b> en tu tarjeta {{ marca(p!.tarjeta!.marca) }} {{ ultimos(p!.tarjeta!.tarjeta) }} por la factura {{ aPagar.numero }} ({{ periodo(aPagar.periodo) }}).</p>
      <ng-container modal-footer>
        <button type="button" class="nx-btn nx-btn--outline" (click)="aPagar = null">Cancelar</button>
        <button type="button" class="nx-btn nx-btn--primary" [disabled]="pagando" (click)="pagar(aPagar)">{{ pagando ? 'Procesando…' : 'Pagar ' + fmt(aPagar.total) }}</button>
      </ng-container>
    </app-modal>

    <app-modal *ngIf="confirmarRetiro && p?.tarjeta" title="Retirar tarjeta" width="480px" (closed)="confirmarRetiro = false">
      <p class="nx-mt-0">Se eliminará la tarjeta {{ marca(p!.tarjeta!.marca) }} {{ ultimos(p!.tarjeta!.tarjeta) }} y no habrá más cobros automáticos. Tus próximas facturas quedarán pendientes hasta que registres otra tarjeta.</p>
      <ng-container modal-footer>
        <button type="button" class="nx-btn nx-btn--outline" (click)="confirmarRetiro = false">Cancelar</button>
        <button type="button" class="nx-btn nx-btn--outline nx-btn--danger" (click)="retirar()">Retirar tarjeta</button>
      </ng-container>
    </app-modal>
  `
})
export class EstadoCuentaComponent implements OnDestroy {
  private readonly sub: Subscription;
  c: EstadoCuenta | null = null;
  f: DatosFacturacion = { razonSocial: '', ruc: '', direccionFiscal: null, correoFacturacion: null };
  errores: Record<string, string> = {};
  guardando = false;
  descargando = false;
  /** Card and charges (automatic payment with Izipay). */
  p: PagosCuenta | null = null;
  registro = false;
  registrando = false;
  autorizo = false;
  simulada: 'aprobada' | 'rechazada' = 'aprobada';
  aPagar: Factura | null = null;
  pagando = false;
  confirmarRetiro = false;
  /** Contract choice: plan, extra modules, payment method and acceptance. */
  k = { plan: 'PRO', modulos: new Set<string>(['PAYROLL', 'ATTENDANCE']), formaPago: '' as '' | 'Tarjeta' | 'Transferencia', acepto: false };
  contratando = false;

  constructor(private http: HttpClient, public ctx: ContextoService, private ui: UiStateService, private exportacion: ExportacionService, private pagos: PagosService) {
    this.cargar();
    this.cargarPagos();
    // After "Solicitar información" in the modal, show the request as sent.
    this.sub = ctx.bloqueado$.subscribe((m) => { if (!m && this.c) this.cargar(); });
  }

  ngOnDestroy(): void { this.sub.unsubscribe(); }

  private cargar(): void {
    this.http.get<EstadoCuenta>(`${API_URL}/cuenta`).subscribe({
      next: (c) => {
        // The first time, the contract form starts on the current plan.
        if (!this.c) this.k.plan = c.plan.codigo;
        this.c = c; this.f = { ...c.facturacion };
      },
      error: (e) => this.ui.toast(mensajeError(e)),
    });
  }

  private cargarPagos(): void {
    this.pagos.ver().subscribe({ next: (p) => (this.p = p), error: (e) => this.ui.toast(mensajeError(e)) });
  }

  /** Modules that add to the price (the included ones cost nothing). */
  get modulosContratables() { return (this.c?.precios ?? []).filter((m) => m.precio > 0); }
  alternarModulo(codigo: string): void { this.k.modulos.has(codigo) ? this.k.modulos.delete(codigo) : this.k.modulos.add(codigo); }
  get precioContrato(): number {
    const plan = this.c?.planes.find((x) => x.codigo === this.k.plan)?.precio ?? 0;
    return plan + this.modulosContratables.filter((m) => this.k.modulos.has(m.codigo)).reduce((s, m) => s + m.precio, 0);
  }
  get minimoContrato(): number {
    const plan = this.c?.planes.find((x) => x.codigo === this.k.plan)?.minimo ?? 0;
    return plan + this.modulosContratables.filter((m) => this.k.modulos.has(m.codigo)).reduce((s, m) => s + m.minimo, 0);
  }
  get totalContrato(): number {
    const sub = mensual(this.precioContrato, this.minimoContrato, this.c?.colaboradores ?? 0, this.c?.tramos ?? []);
    return Math.round(sub * 1.18 * 100) / 100;
  }

  contratar(): void {
    if (!this.k.formaPago || !this.k.acepto) return;
    this.contratando = true;
    this.http.post(`${API_URL}/cuenta/contratar`, { plan: this.k.plan, modulos: [...this.k.modulos], formaPago: this.k.formaPago, acepto: true }).subscribe({
      next: () => {
        this.contratando = false;
        this.ui.toast('¡Gracias! Tu suscripción está activa. Te enviamos la confirmación por correo.');
        this.cargar();
        this.ctx.cargar().subscribe();
      },
      error: (e) => { this.contratando = false; this.ui.toast(mensajeError(e)); },
    });
  }

  marca(m: string): string { return MARCAS[m] ?? m; }
  ultimos(t: string): string { return t.length >= 4 ? `•••• ${t.slice(-4)}` : t; }
  origen(o: string): string { return o === 'Automatico' ? 'Automático' : o === 'Cliente' ? 'Pagar ahora' : 'Nexo RH'; }
  tonoCobro(e: string): string { return e === 'Aprobado' ? 'nx-tone-success' : e === 'Rechazado' || e === 'Error' ? 'nx-tone-danger' : 'nx-tone-warning'; }

  abrirRegistro(): void { this.autorizo = false; this.simulada = 'aprobada'; this.registro = true; }

  registrar(): void {
    if (!this.p || !this.autorizo) return;
    this.registrando = true;
    const r$ = this.p.modo === 'Simulado' ? this.pagos.registrarSimulada(this.simulada) : this.pagos.registrarConIzipay();
    r$.subscribe({
      next: (t) => {
        this.registrando = false; this.registro = false;
        this.ui.toast(`Tarjeta ${this.marca(t.marca)} ${this.ultimos(t.tarjeta)} registrada`);
        this.cargarPagos(); this.cargar();
      },
      error: (e) => { this.registrando = false; this.ui.toast(e instanceof HttpErrorResponse ? mensajeError(e) : (e as Error).message); },
    });
  }

  pagar(f: Factura): void {
    this.pagando = true;
    this.pagos.pagar(f.numero).subscribe({
      next: (c) => {
        this.pagando = false; this.aPagar = null;
        this.ui.toast(c.estado === 'Aprobado' ? `Pago aprobado (${this.fmt(c.monto)})` : c.estado === 'Por confirmar' ? 'El pago quedó por confirmar; te avisaremos por correo.' : `El pago no se aprobó: ${c.mensaje ?? c.estado}`);
        this.cargar(); this.cargarPagos();
        if (c.estado === 'Aprobado') this.ctx.cargar().subscribe();
      },
      error: (e) => { this.pagando = false; this.aPagar = null; this.ui.toast(mensajeError(e)); this.cargar(); this.cargarPagos(); },
    });
  }

  retirar(): void {
    this.confirmarRetiro = false;
    this.pagos.retirar().subscribe({ next: () => { this.ui.toast('Tarjeta retirada'); this.cargarPagos(); this.cargar(); }, error: (e) => this.ui.toast(mensajeError(e)) });
  }

  fmt(n: number): string { return soles(Math.round(n * 100) / 100); }
  periodo(p: string): string { const [a, m] = p.split('-'); return `${MESES[+m - 1]} ${a}`; }
  get pendiente(): number { return (this.c?.facturas ?? []).filter((x) => x.estado !== 'Pagada').reduce((s, x) => s + x.total, 0); }
  get tonoEstado(): string {
    const e = this.c?.estado;
    return e === 'Activo' ? 'nx-tone-success' : e === 'Trial' ? 'nx-tone-info' : e === 'Moroso' ? 'nx-tone-warning' : 'nx-tone-danger';
  }

  /** ZIP with one CSV per table (opens in Excel) and the stored files; it is recorded in the change log. */
  descargarDatos(): void {
    this.descargando = true;
    this.exportacion.descargar().subscribe({ next: () => { this.descargando = false; this.ui.toast('Descarga lista'); }, error: (e) => { this.descargando = false; this.ui.toast(mensajeError(e)); } });
  }

  guardarFacturacion(): void {
    this.guardando = true;
    this.errores = {};
    this.http.put<DatosFacturacion>(`${API_URL}/cuenta/facturacion`, this.f).subscribe({
      next: (d) => { this.guardando = false; this.f = { ...d }; if (this.c) this.c.facturacion = d; this.ui.toast('Datos de facturación guardados'); },
      error: (e: HttpErrorResponse) => {
        this.guardando = false;
        const errs = (e.error as { errors?: Record<string, string[]> } | null)?.errors;
        if (errs) this.errores = Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, v[0]]));
        else this.ui.toast(mensajeError(e));
      },
    });
  }

  /** Printable HTML copy of the invoice (the legal electronic invoice will come from the OSE/PSE). */
  descargar(x: Factura): void {
    const c = this.c!;
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[ch]);
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>${x.numero}</title>
<body style="font-family:system-ui,sans-serif;padding:40px;color:#1C2433;max-width:720px">
<h1 style="margin:0">Factura ${x.numero}</h1><p>Copia de referencia · ${this.periodo(x.periodo)}</p>
<p><b>Cliente:</b> ${esc(c.facturacion.razonSocial)} · RUC ${esc(c.facturacion.ruc)}<br><b>Emitida:</b> ${x.emitida} · <b>Vence:</b> ${x.vence}</p>
<table style="width:100%;border-collapse:collapse" border="1" cellpadding="8"><tr><th align="left">Concepto</th><th align="right">Monto</th></tr>
<tr><td>Nexo RH · ${x.colaboradores} colaboradores</td><td align="right">${this.fmt(x.subtotal)}</td></tr>
<tr><td>IGV (18 %)</td><td align="right">${this.fmt(x.igv)}</td></tr>
<tr><td><b>Total</b></td><td align="right"><b>${this.fmt(x.total)}</b></td></tr></table>
<p style="color:#5B6475;font-size:13px">Estado: ${x.estado}. SUNAT: ${x.sunatEstado}. Documento de referencia; no reemplaza el comprobante electrónico.</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `${x.numero}.html` }).click();
    URL.revokeObjectURL(url);
  }
}
