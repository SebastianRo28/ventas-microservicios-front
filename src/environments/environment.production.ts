/**
 * Production build (`ng build`). The API is expected under the same domain as the web app, at /api (the reverse proxy
 * forwards /api to the API), so no CORS is needed. If the API lives on another domain, put its full https URL here.
 */
export const environment = {
  production: true,
  apiUrl: '/api',
  /** Platform domain: {slug}.nexorh.pe is each company, www.nexorh.pe and nexorh.pe the commercial site, app.nexorh.pe the global sign-in. */
  dominio: 'nexorh.pe',
};
