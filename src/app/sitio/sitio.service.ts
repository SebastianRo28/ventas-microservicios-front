import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { API_URL } from '../core/api';
import { environment } from '../../environments/environment';
import { Tramo } from '../core/tarifas';

export interface PlanSitio {
  codigo: string; nombre: string; precio: number; limiteEmpresas: number; limiteAdmins: number; limiteAlmacenamientoGb: number;
  incluye: string[]; recomendado: boolean; minimo: number;
}
export interface ModuloSitio { codigo: string; nombre: string; descripcion: string; precio: number; minimo: number; }
export interface CatalogoSitio {
  planes: PlanSitio[]; modulos: ModuloSitio[]; diasPrueba: number; igv: number; whatsApp: string | null; terminosUrl: string | null;
  privacidadUrl: string | null; dominio: string;
  /** Volume tiers applied to the plan and module prices. */
  tramos: Tramo[];
}
export type EstadoSlug = 'available' | 'taken' | 'reserved' | 'invalid';
export interface PruebaPeticion {
  empresa: string; razonSocial: string; ruc: string; slug: string; nombres: string; apellidos: string; correo: string; celular: string;
  cargo: string; colaboradores: number | null; industria: string; datosEjemplo: boolean; acepto: boolean; web: string;
}
export interface DemoPeticion {
  nombre: string; empresa: string; correo: string; celular: string; cargo: string; colaboradores: string; mensaje: string; acepto: boolean; web: string;
}

/**
 * The commercial site lives on the platform's main host: www.{domain}, and in production also the bare domain. Company
 * subdomains keep their sign-in page; app.{domain} is the global sign-in.
 */
export function esSitio(host = location.hostname): boolean {
  const d = environment.dominio;
  return host === `www.${d}` || (environment.production && host === d);
}

/** Global sign-in (app.{domain}) for people who already have an account. */
export function urlIngreso(): string {
  return `${location.protocol}//app.${environment.dominio}${location.port ? ':' + location.port : ''}/login`;
}

/** Public endpoints of the commercial site (no session). */
@Injectable({ providedIn: 'root' })
export class SitioService {
  private readonly base = `${API_URL}/publico/sitio`;
  /** Plans and module prices, as configured in the provider console. */
  readonly catalogo$: Observable<CatalogoSitio> = this.http.get<CatalogoSitio>(`${this.base}/planes`).pipe(shareReplay(1));

  constructor(private http: HttpClient) {}

  /** Availability of a subdomain; without `valor`, a suggestion from the company name. */
  slug(valor: string, empresa = ''): Observable<{ slug: string; estado: EstadoSlug }> {
    return this.http.get<{ slug: string; estado: EstadoSlug }>(`${this.base}/slug`, { params: valor ? { valor } : { empresa } });
  }

  prueba(p: PruebaPeticion): Observable<{ mensaje: string; correo: string; enlace: string }> {
    return this.http.post<{ mensaje: string; correo: string; enlace: string }>(`${this.base}/prueba`, p);
  }

  demo(p: DemoPeticion): Observable<{ mensaje: string }> {
    return this.http.post<{ mensaje: string }>(`${this.base}/demo`, p);
  }
}

/** Price per collaborator: "S/ 18" or "S/ 18.50". */
export function soles(n: number): string {
  return 'S/ ' + (Number.isInteger(n) ? n.toLocaleString('es-PE') : n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

/** Validation errors of a ProblemDetails response, by field (lower camel case). */
export function erroresDe(e: unknown): Record<string, string> {
  const errores = (e as { error?: { errors?: Record<string, string[]> } })?.error?.errors ?? {};
  return Object.fromEntries(Object.entries(errores).map(([k, v]) => [k.charAt(0).toLowerCase() + k.slice(1), v[0] ?? '']));
}
