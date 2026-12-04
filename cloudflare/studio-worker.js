import catalogue from './worker.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') {
      return Response.redirect(new URL('/studio', url), 302);
    }
    const response = await catalogue.fetch(request, env);
    if (url.pathname === '/studio' && response.headers.get('Content-Type')?.includes('text/html')) {
      return new HTMLRewriter().on('a[href="/"]', {
        element(link) {
          link.setAttribute('href', 'https://catalogue.grands.workers.dev/');
        }
      }).transform(response);
    }
    return response;
  }
};
