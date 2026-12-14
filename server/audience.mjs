const publicSections = ['about', 'colecciones', 'contacto', 'para-tiendas', 'puntos-de-venta'];
const paths = new Map([['/', '/index.html'], ['/index.html', '/index.html']]);
for (const prefix of ['', '/en']) {
  paths.set(prefix + '/', '/index.html');
  paths.set(prefix + '/index.html', '/index.html');
  for (const section of publicSections) {
    paths.set(`${prefix}/${section}/`, `/${section}/index.html`);
    paths.set(`${prefix}/${section}/index.html`, `/${section}/index.html`);
  }
  // New collection pages share the existing collection bucket; no database schema change.
  for (const collection of ['ceremonia','verano-2027']) {
    paths.set(`${prefix}/colecciones/${collection}/`, '/colecciones/index.html');
    paths.set(`${prefix}/colecciones/${collection}/index.html`, '/colecciones/index.html');
  }
}
for (const page of ['index', 'inicio', 'catalogo', 'colecciones', 'producto', 'perfil']) {
  paths.set(`/portal/${page}.html`, `/portal/${page}.html`);
}
paths.set('/politica-privacidad-bebepunt/privacidad/', '/politica-privacidad-bebepunt/privacidad/index.html');
paths.set('/politica-privacidad-bebepunt/privacidad/index.html', '/politica-privacidad-bebepunt/privacidad/index.html');

function geography(headers, name, max) {
  try {
    const value = decodeURIComponent(headers.get(name) || '').trim();
    return value && value.length <= max && /^[\p{L}\p{M}\p{N} .,'’()\/-]+$/u.test(value) ? value : 'Unknown';
  } catch { return 'Unknown'; }
}

export const audiencePage = path => paths.get(path) || null;
export const automatedAgent = ua => !ua || /bot|crawler|spider|headless|lighthouse|pagespeed|preview|curl|wget|python|node|monitor|phantom|selenium|playwright|puppeteer/i.test(ua);

// Only Vercel's request headers supply geography; never accept it in the body.
export function audienceGeography(headers) {
  const country = headers.get('x-vercel-ip-country') || '';
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : 'Unknown',
    region: geography(headers, 'x-vercel-ip-country-region', 80),
    city: geography(headers, 'x-vercel-ip-city', 100)
  };
}
