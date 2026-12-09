import { Component, HostListener } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SitioService, urlIngreso } from './sitio.service';

/** Header and footer of the commercial site (www.{domain}). Its styles live in src/sitio.css (global, scoped under .st-*). */
@Component({
  selector: 'app-sitio-layout',
  template: `
    <div class="st">
      <header class="st-head" [class.is-scrolled]="scrolled">
        <div class="st-wrap st-head__in">
          <a routerLink="/" class="st-logo" aria-label="Nexo RH, inicio"><span class="st-logo__mark">N</span><b>Nexo</b><span>RH</span></a>
          <nav class="st-nav" [class.is-open]="menu" aria-label="Secciones">
            <a routerLink="/" fragment="funciones" (click)="menu = false">Funciones</a>
            <a routerLink="/" fragment="planes" (click)="menu = false">Planes</a>
            <a routerLink="/" fragment="preguntas" (click)="menu = false">Preguntas</a>
            <a [href]="ingreso" class="st-nav__login">Ingresar</a>
            <a routerLink="/agenda-una-demo" class="st-btn st-btn--ghost" (click)="menu = false">Agenda una demo</a>
            <a routerLink="/prueba-gratis" class="st-btn st-btn--primary" (click)="menu = false">Prueba gratis</a>
          </nav>
          <button type="button" class="st-burger" [attr.aria-expanded]="menu" aria-label="Menú" (click)="menu = !menu">
            <app-icon [name]="menu ? 'x' : 'menu'" [size]="22"></app-icon>
          </button>
        </div>
      </header>

      <main id="nx-main"><router-outlet></router-outlet></main>

      <footer class="st-foot">
        <div class="st-wrap st-foot__in">
          <div>
            <a routerLink="/" class="st-logo st-logo--foot"><span class="st-logo__mark">N</span><b>Nexo</b><span>RH</span></a>
            <p>Gestión de personas para empresas peruanas: planillas, asistencia, documentos y comunicación en un solo lugar.</p>
          </div>
          <div class="st-foot__cols">
            <div>
              <b>Producto</b>
              <a routerLink="/" fragment="funciones">Funciones</a>
              <a routerLink="/" fragment="planes">Planes y precios</a>
              <a routerLink="/prueba-gratis">Prueba gratis</a>
            </div>
            <div>
              <b>Contacto</b>
              <a routerLink="/agenda-una-demo">Agenda una demo</a>
              <a *ngIf="(sitio.catalogo$ | async)?.whatsApp as w" [href]="'https://wa.me/' + w" target="_blank" rel="noopener">WhatsApp</a>
              <a [href]="ingreso">Ingresar a mi cuenta</a>
            </div>
            <div *ngIf="sitio.catalogo$ | async as c">
              <ng-container *ngIf="c.terminosUrl || c.privacidadUrl"><b>Legal</b></ng-container>
              <a *ngIf="c.terminosUrl" [href]="c.terminosUrl" target="_blank" rel="noopener">Términos del servicio</a>
              <a *ngIf="c.privacidadUrl" [href]="c.privacidadUrl" target="_blank" rel="noopener">Política de privacidad</a>
            </div>
          </div>
        </div>
        <div class="st-wrap st-foot__legal">© {{ anio }} Nexo RH. Precios en soles, por colaborador al mes, más IGV.</div>
      </footer>
    </div>
  `
})
export class SitioLayoutComponent {
  readonly ingreso = urlIngreso();
  readonly anio = new Date().getFullYear();
  menu = false;
  scrolled = false;

  constructor(public sitio: SitioService, router: Router) {
    document.body.classList.add('st-body');
    // In-page links (#planes) scroll smoothly below the fixed header; other pages start at the top.
    router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const frag = e.urlAfterRedirects.split('#')[1];
      setTimeout(() => frag ? document.getElementById(frag)?.scrollIntoView({ behavior: 'smooth' }) : window.scrollTo({ top: 0 }));
    });
  }

  @HostListener('window:scroll')
  onScroll(): void { this.scrolled = window.scrollY > 8; }
}
