import { Component, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/api';
import { mensajeError } from '../../core/auth.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, switchMap } from 'rxjs';
import { AsistenciaService } from '../../core/asistencia.service';
import { ControlAsistenciaService, dur, Jornada, rangoFechas, sumarDias } from '../../core/control-asistencia.service';
import { HrDataService } from '../../core/hr-data.service';
import { antiguedad, iniciales, parseFecha, soles } from '../../core/format';
import { Boleta, Colaborador } from '../../core/models';
import { UiStateService } from '../../core/ui-state.service';

const TABS = ['Resumen', 'Boletas de Pago', 'Documentos', 'Historia', 'Bitácora', 'Asistencia', 'Ítems', 'Vacaciones', 'Talento', 'Capacitaciones', 'Activos'];
const DROP = new Set(['Asistencia', 'Talento', 'Ítems']);

interface Field { label: string; value: string; link?: string; action?: string; run?: () => void; }
interface ConceptoLiquidacion { codigo: string; concepto: string; detalle: string; monto: number; clase: 'Beneficio' | 'Descuento' | 'Aporte'; }
interface Liquidacion {
  colaboradorId: number; nombre: string; documento: string; cargo: string; ingreso: string; fechaCese: string; motivo: string; tiempoServicio: string;
  remuneracionComputable: number; conceptos: ConceptoLiquidacion[]; beneficios: number; descuentos: number; neto: number; aportesEmpleador: number;
  fechaLimitePago: string; observaciones: string[];
}
interface Cese { conLiquidacion: boolean; fecha: string; motivo: string; paso: 'datos' | 'previa' | 'listo'; ocupado: boolean; error: string; resultado: Liquidacion | null; }
interface Bars { title: string; unit: string; values: number[]; fmt: (n: number) => string; }

/** P-01.7 Ficha del Colaborador (admin) and Mi ficha (collaborator view). */
import { PortalService } from '../../core/portal.service';
@Component({
  selector: 'app-ficha',
  templateUrl: './ficha.component.html'
})
export class FichaComponent implements OnDestroy {
  readonly tabs = TABS;
  readonly drop = DROP;
  readonly soles = soles;
  /** Mi ficha hides admin actions and shows "Actualizar Datos". */
  readonly colabView: boolean;
  tab = 0;
  terminarOpen = false;
  open = new Set(['info']);

  c?: Colaborador;
  notFound = false;
  ini = '';
  info: Field[] = [];
  educacion: Field[] = [];
  prevision: Field[] = [];
  trabajo: Field[] = [];
  boletas: Boleta[] = [];
  /** Payslip open in the detail modal. */
  boletaVer: number | null = null;
  meses: string[] = [];
  charts: Bars[] = [];
  private sub: Subscription;

  /**
   * "Usuario" row: in Mi ficha it is the signed-in account; administrators see the linked account (from the API) and
   * a link to Usuarios to manage or create it. Other roles see nothing (they cannot list accounts).
   */
  private campoUsuario(c: Colaborador): Field {
    if (this.colabView) return { label: 'Usuario', value: this.portal.yoCorreo || '—' };
    const campo: Field = { label: 'Usuario', value: '…' };
    if (!this.portal.puedeVer('/configuracion/usuarios')) { campo.value = '—'; return campo; }
    this.data.usuarios().subscribe({
      next: (us) => {
        const u = us.find((x) => x.colaboradorId === c.id);
        campo.value = u ? `${u.correo}${u.activo ? '' : ' (inactivo)'}` : 'Sin usuario';
        campo.action = u ? 'administrar' : 'crear';
        campo.link = '/configuracion/usuarios';
      },
      error: () => (campo.value = '—'),
    });
    return campo;
  }

  constructor(private http: HttpClient, private router: Router, route: ActivatedRoute, private data: HrDataService, private asistencia: AsistenciaService, public ui: UiStateService, public ca: ControlAsistenciaService, private portal: PortalService) {
    this.colabView = !!route.snapshot.data['colabView'];
    this.sub = route.paramMap.pipe(
      switchMap((p) => data.colaborador(this.colabView ? portal.yoId : Number(p.get('id'))))
    ).subscribe((c) => this.load(c));
  }

  ngOnDestroy(): void { this.sub.unsubscribe(); }

  // --- Asistencia tab (P-01.11): summary and card from Control de Asistencia --------------------------------------
  asisSub: 'Resumen' | 'Tarjeta' = 'Resumen';
  readonly dur = dur;
  get asisResumen() { return this.c ? this.ca.resumen(this.c.id, `01/${this.ca.corte.slice(3)}`, this.ca.corte) : null; }
  get asisSemana(): Jornada[] { return this.c ? rangoFechas(sumarDias(this.ca.corte, -13), this.ca.corte).reverse().map((f) => this.ca.jornada(this.c!.id, f)) : []; }
  get asisTurno(): string {
    const a = this.c ? this.ca.asignacionVigente(this.c.id, this.ca.corte) : undefined;
    const t = a ? this.ca.turno(a.turnoId) : undefined;
    return t ? `${t.nombre} (${t.sigla}) · ${this.ca.horarioTurno(t)} · colación ${t.colacion} min` : 'Sin turno asignado';
  }

  get nombreCompleto(): string { return this.c ? `${this.c.nombres} ${this.c.apellidos}` : ''; }

  toggle(k: string): void { this.open.has(k) ? this.open.delete(k) : this.open.add(k); }

  // --- Terminar trabajo (cese) --------------------------------------------------------------------------------
  readonly motivosCese = ['Renuncia', 'Término de contrato', 'Despido', 'Mutuo disenso', 'Fallecimiento', 'Jubilación', 'Otro'];
  readonly fmt = soles;
  cese: Cese | null = null;
  abrirCese(conLiquidacion: boolean): void {
    this.terminarOpen = false;
    this.cese = { conLiquidacion, fecha: '', motivo: 'Renuncia', paso: 'datos', ocupado: false, error: '', resultado: null };
  }
  cerrarCese(): void { if (this.cese?.paso === 'listo') this.irAVigentes(); else this.cese = null; }
  get mesCese(): string {
    const [, m, a] = (this.cese?.fecha ?? '').split('/');
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
    return m ? `${meses[+m - 1]} de ${a}` : 'su último mes';
  }
  private errorCese(e: unknown): string {
    const errs = (e as { error?: { errors?: Record<string, string[]> } })?.error?.errors;
    return errs ? Object.values(errs)[0]?.[0] ?? mensajeError(e) : mensajeError(e);
  }
  calcularLiquidacion(): void {
    const k = this.cese, c = this.c;
    if (!k || !c) return;
    k.ocupado = true; k.error = '';
    this.http.get<Liquidacion>(`${API_URL}/colaboradores/${c.id}/liquidacion`, { params: { fecha: k.fecha, motivo: k.motivo } }).subscribe({
      next: (r) => { k.ocupado = false; k.resultado = r; k.paso = 'previa'; },
      error: (e) => { k.ocupado = false; k.error = this.errorCese(e); },
    });
  }
  registrarCese(): void {
    const k = this.cese, c = this.c;
    if (!k || !c) return;
    k.ocupado = true; k.error = '';
    this.http.post<Liquidacion | null>(`${API_URL}/colaboradores/${c.id}/cese`, { fecha: k.fecha, motivo: k.motivo, conLiquidacion: k.conLiquidacion }).subscribe({
      next: (r) => { k.ocupado = false; k.resultado = r; k.paso = 'listo'; },
      error: (e) => { k.ocupado = false; k.error = this.errorCese(e); },
    });
  }
  irAVigentes(): void {
    const id = this.c?.id;
    this.cese = null;
    if (id !== undefined) this.data.quitarColaborador(id);
    this.router.navigateByUrl('/admin/colaboradores/vigentes');
  }
  /** Printable settlement sheet (to sign by both parties). */
  hojaLiquidacion(r: Liquidacion): void {
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[ch]);
    const filas = r.conceptos.filter((x) => x.clase !== 'Aporte').map((x) =>
      `<tr><td>${esc(x.concepto)}<div style="color:#5B6475;font-size:12px">${esc(x.detalle)}</div></td><td align="right">${x.clase === 'Descuento' ? '−' : ''}${this.fmt(x.monto)}</td></tr>`).join('');
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Liquidación · ${esc(r.nombre)}</title>
<body style="font-family:system-ui,sans-serif;padding:40px;color:#1C2433;max-width:720px">
<h1 style="margin:0 0 4px">Liquidación de beneficios sociales</h1><p style="margin:0 0 20px;color:#5B6475">${esc(this.data.empresa)}</p>
<p><b>Trabajador:</b> ${esc(r.nombre)} · ${esc(r.documento)}<br><b>Cargo:</b> ${esc(r.cargo)}<br><b>Ingreso:</b> ${esc(r.ingreso)} · <b>Cese:</b> ${esc(r.fechaCese)} (${esc(r.motivo)})<br><b>Tiempo de servicio:</b> ${esc(r.tiempoServicio)}<br><b>Remuneración computable:</b> ${this.fmt(r.remuneracionComputable)}</p>
<table style="width:100%;border-collapse:collapse" border="1" cellpadding="8"><tr><th align="left">Concepto</th><th align="right">Monto</th></tr>${filas}
<tr><td><b>Neto a pagar</b></td><td align="right"><b>${this.fmt(r.neto)}</b></td></tr></table>
<p style="margin-top:48px;display:flex;gap:80px"><span style="border-top:1px solid #1C2433;padding-top:6px;min-width:220px">Empleador</span><span style="border-top:1px solid #1C2433;padding-top:6px;min-width:220px">Trabajador</span></p>
<p style="color:#5B6475;font-size:12px">Se paga dentro de las 48 horas del cese (hasta el ${esc(r.fechaLimitePago)}). D.S. 001-97-TR, Ley 27735 y D. Leg. 713.</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `liquidacion-${r.documento}.html` }).click();
    URL.revokeObjectURL(url);
  }

  /** Data SUNAT asks for the T-Registro (sex, address, occupation…): status in Previsión y Pago, edited in a modal. */
  sunatAbierto = false;
  /** Pay account (bank, number, CCI) and CTS account. */
  cuentaAbierta = false;
  cuentaGuardada(c: { resumen?: string | null }): void {
    const campo = this.prevision.find((x) => x.label === 'Banco');
    if (campo) campo.value = c.resumen || '—';
    const forma = this.prevision.find((x) => x.label === 'Forma de pago');
    if (forma && c.resumen) forma.value = 'Depósito en cuenta';
    // The pay account is part of the T-Registro data: refresh its status.
    if (this.c) this.http.get<{ faltantes: string[] }>(`${API_URL}/colaboradores/${this.c.id}/sunat`).subscribe((r) => this.estadoSunat(r.faltantes));
  }
  private cargarSunat(id: number): void {
    const campo: Field = { label: 'Datos SUNAT (T-Registro)', value: 'Revisando…', action: 'Completar', run: () => (this.sunatAbierto = true) };
    this.prevision = [...this.prevision, campo];
    this.http.get<{ faltantes: string[] }>(`${API_URL}/colaboradores/${id}/sunat`).subscribe({
      next: (r) => this.estadoSunat(r.faltantes),
      error: () => (campo.value = '—'),
    });
  }
  estadoSunat(faltantes: string[]): void {
    const campo = this.prevision.find((x) => x.label === 'Datos SUNAT (T-Registro)');
    if (!campo) return;
    campo.value = faltantes.length ? `Faltan ${faltantes.length} ${faltantes.length === 1 ? 'dato' : 'datos'} para el alta` : 'Completos';
    campo.action = faltantes.length ? 'Completar' : 'Editar';
  }

  /** Family allowance: children with the right to it (under 18, or up to 24 in higher education). */
  hijos: number | null = null;
  guardandoHijos = false;
  abrirHijos(): void { this.hijos = this.c?.detalle?.hijosAsignacionFamiliar ?? 0; }
  guardarHijos(): void {
    const c = this.c;
    if (!c || this.hijos === null || this.hijos < 0 || this.hijos > 20) return;
    const hijos = Math.floor(this.hijos);
    this.guardandoHijos = true;
    this.http.put(`${API_URL}/colaboradores/${c.id}/asignacion-familiar`, { hijos }).subscribe({
      next: () => {
        this.guardandoHijos = false;
        c.detalle = { ...(c.detalle ?? {}), hijosAsignacionFamiliar: hijos };
        this.hijos = null;
        this.load(c);
        this.ui.toast(hijos > 0 ? 'Asignación familiar activada: se pagará desde la planilla del mes en curso' : 'Asignación familiar retirada');
      },
      error: (e) => { this.guardandoHijos = false; this.ui.toast(mensajeError(e)); },
    });
  }

  private load(c?: Colaborador): void {
    this.c = c;
    this.notFound = !c;
    if (!c) return;
    const d = c.detalle ?? {};
    const dash = (v?: string | number | null) => (v === undefined || v === null || v === '' ? '—' : String(v));
    const nac = parseFecha(d.nacimiento);
    const ingreso = parseFecha(c.ingreso);
    // "Today" for age and seniority: the attendance cut-off date (the real date outside development).
    const HOY = parseFecha(this.asistencia.corte) ?? new Date();
    const edad = nac ? Math.floor((HOY.getTime() - nac.getTime()) / (365.25 * 864e5)) : null;

    this.ini = iniciales(c.nombres, c.apellidos);
    this.info = [
      { label: 'Identificación', value: `${d.tipoDocumento ?? 'DNI'} ${c.documento}` },
      { label: 'Correo Corporativo', value: dash(d.emailCorporativo) },
      { label: 'Teléfono Particular', value: dash(d.telefono) },
      { label: 'Cumpleaños', value: d.nacimiento ? `${d.nacimiento} (${edad} años)` : '—' },
      { label: 'Dirección', value: dash(d.direccion) },
      { label: 'Fecha de Ingreso', value: c.ingreso },
      this.campoUsuario(c),
      { label: 'Beneficios', value: 'Puntos disponibles: 1,200', action: 'Añadir Puntos' },
    ];
    this.educacion = [
      { label: 'Carrera', value: dash(d.carrera) },
      { label: 'Institución', value: dash(d.institucion) },
    ];
    this.prevision = [
      { label: 'Plan de salud', value: dash(d.planSalud) },
      { label: 'Régimen pensionario', value: dash(d.pension) },
      { label: 'CUSPP', value: dash(d.cuspp) },
      {
        label: 'Asignación familiar',
        value: (d.hijosAsignacionFamiliar ?? 0) > 0
          ? `Sí · ${d.hijosAsignacionFamiliar} ${d.hijosAsignacionFamiliar === 1 ? 'hijo' : 'hijos'} con derecho`
          : 'No corresponde',
        ...(this.colabView ? {} : { action: 'Editar', run: () => this.abrirHijos() }),
      },
      { label: 'Banco', value: dash(d.banco), ...(this.colabView ? {} : { action: 'Editar', run: () => (this.cuentaAbierta = true) }) },
      { label: 'Forma de pago', value: dash(d.formaPago) },
    ];
    if (!this.colabView) this.cargarSunat(c.id);
    this.trabajo = [
      { label: 'Cargo', value: c.cargo },
      { label: 'Área', value: `${c.area} (${c.division})` },
      { label: 'División', value: c.division },
      { label: 'Empresa', value: this.data.empresa },
      { label: 'Supervisor', value: dash(d.supervisor), link: d.supervisor ? '/admin/colaboradores/vigentes' : undefined },
      { label: 'Equipo', value: '0 colaboradores' },
      { label: 'Suplente', value: 'Sin suplencia', action: 'agregar' },
      // Net pay is only known once payroll has been processed; until then it equals the base.
      { label: 'Sueldo Base', value: !d.sueldoBase ? `Líquido: ${soles(c.sueldoNeto)}`
        : d.sueldoBase === c.sueldoNeto ? soles(d.sueldoBase) : `${soles(d.sueldoBase)} (Líquido: ${soles(c.sueldoNeto)})` },
      { label: 'Tipo Contrato', value: dash(d.contrato) },
      { label: 'Jornada Laboral', value: dash(d.jornada) },
      { label: 'Fecha Ingreso Compañía', value: ingreso ? `${c.ingreso} · ${antiguedad(ingreso, HOY)}` : c.ingreso },
      { label: 'Sindicalizado', value: dash(d.sindicalizado) },
      { label: 'Saldo Vacaciones', value: `${this.asistencia.saldo(c)} días`, link: '/admin/asistencia/vacaciones' },
    ];
    this.data.boletas(c.id).subscribe((bs) => (this.boletas = bs));
    this.armarAsistencia(c.id);
  }

  /**
   * Last six months up to the attendance cut-off: days not worked (absences, medical leaves and vacations in each month)
   * and overtime hours, from Asistencia and Control de Asistencia.
   */
  private armarAsistencia(id: number): void {
    const corte = parseFecha(this.asistencia.corte) ?? new Date();
    const meses = Array.from({ length: 6 }, (_, i) => new Date(corte.getFullYear(), corte.getMonth() - 5 + i, 1));
    const rangos = [...this.asistencia.ausencias$.value, ...this.asistencia.licencias$.value, ...this.asistencia.vacaciones$.value]
      .filter((x) => x.colaboradorId === id).map((x) => [parseFecha(x.desde), parseFecha(x.hasta)] as const)
      .filter((r): r is readonly [Date, Date] => !!r[0] && !!r[1]);
    const dias = meses.map((m) => {
      const fin = new Date(m.getFullYear(), m.getMonth() + 1, 0);
      return rangos.reduce((s, [d, h]) => {
        const a = d > m ? d : m, b = h < fin ? h : fin;
        return s + (b >= a ? Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1 : 0);
      }, 0);
    });
    const clave = (m: Date) => `${String(m.getMonth() + 1).padStart(2, '0')}/${m.getFullYear()}`;
    const horas = meses.map((m) => Math.round(this.ca.excesos().filter((e) => e.colaboradorId === id && this.ca.periodoDe(e.fecha) === clave(m))
      .reduce((s, e) => s + e.minutos, 0) / 6) / 10);
    this.meses = meses.map((m) => m.toLocaleDateString('es-PE', { month: 'short' }).replace('.', '').replace(/^./, (x) => x.toUpperCase()));
    this.charts = [
      { title: 'Días no Trabajados', unit: 'días', values: dias, fmt: (n) => String(n) },
      { title: 'Horas Extras', unit: 'horas', values: horas, fmt: (n) => n.toFixed(1) },
    ];
  }

  barHeight(values: number[], v: number): number {
    const max = Math.max(...values);
    return max ? Math.max(2, Math.round((v / max) * 110)) : 2;
  }

  ariaChart(ch: Bars): string {
    return `${ch.title}: ` + ch.values.map((v, i) => `${this.meses[i]} ${ch.fmt(v)}`).join(', ');
  }
}
