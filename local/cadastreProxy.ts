import type { ProxyOptions } from 'vite';

// Use fixed upstream paths. Never forward the application's credentials.
function layer(url: string): ProxyOptions {
  const { origin, pathname } = new URL(url);
  return {
    target: origin,
    changeOrigin: true,
    proxyTimeout: 10000,
    rewrite: (path) => pathname + new URL(path, 'http://localhost').search,
    configure(proxy) {
      proxy.on('proxyReq', (request) => {
        for (const header of request.getHeaderNames()) {
          if (!['host', 'accept', 'accept-encoding', 'user-agent'].includes(header))
            request.removeHeader(header);
        }
      });
      proxy.on('proxyRes', (response) => {
        delete response.headers['set-cookie'];
      });
    },
  };
}
export const cadastreProxy = {
  '^/cadastre-live/agcc[?]': layer(
    'https://inspire.cadastre.bg/arcgis/rest/services/Building/MapServer/0/query',
  ),
  '^/cadastre-live/api[?]': layer(
    'https://spp.api.bg/arcgis/rest/services/Public/CadBaseMap/MapServer/1/query',
  ),
};
