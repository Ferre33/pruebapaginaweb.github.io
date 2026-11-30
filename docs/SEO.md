# SEO público BEBEPUNT

El dominio canónico es **https://bebepunt.com/**. Las ocho páginas públicas tienen versiones españolas e inglesas estáticas en `/en/`, canonical propio y hreflang recíproco. El título español de la portada es **BEBEPUNT COOP. V. - Ropa de bebé para tiendas y almacenes**; la versión inglesa tiene su traducción.

## Estructura y contenido

- Ceremonia y Verano 27 tienen páginas propias en `/colecciones/ceremonia/index.html` y `/colecciones/verano-2027/index.html`, con versiones inglesas. El índice de colecciones conserva sus anclas antiguas y enlaza ambas páginas. Cada vista pública mantiene solo tres imágenes de modelos; catálogo completo y fichas detalladas siguen en el área cliente.
- La página de profesionales explica el proceso y responde dudas sobre acceso, fabricación, colecciones y consultas comerciales. No publica mínimos, plazos ni tarifas sin confirmar.
- El fondo original de Ceremonia se conserva; la portada usa una copia WebP de 49.076 bytes frente a 561.238 bytes, con preload coincidente. Esta reducción de archivo no equivale a una medición de Core Web Vitals.
- Los nuevos documentos de colección se incluyen en el sitemap, llevan breadcrumbs y `CollectionPage`/`ItemList`, y enlazan la fabricación y el contacto profesional. No llevan ofertas ni reseñas inventadas.
- El contador agregado existente agrupa las nuevas páginas dentro de Colecciones en ambos idiomas; las preferencias de ubicación y privacidad no cambian.
- Referencias y prioridades: `docs/SEO_AUDITORIA_2026-11-30.md`.

- Mantener un H1 por página, H2 para secciones y H3 para subsecciones. El tamaño visual se controla con CSS, no cambiando arbitrariamente el nivel de encabezado.
- Los títulos y descripciones describen fabricación en Ayora, colecciones y distribución al por mayor. La página de ubicaciones describe la sede actual, sin anunciar una red de tiendas que aún no figura en el mapa.
- Los datos estructurados conectan Organization, WebSite y cada página. Incluyen la denominación BEBEPUNT COOP. V., dirección, teléfono y correo públicos. No se atribuye a BEBEPUNT la ficha de Google Maps de otra empresa que comparte dirección.
- No publicar precios privados, clientes, productos de demostración, reseñas inventadas, horarios sin confirmar ni disponibilidad que no sea real. El área cliente conserva `noindex`.
- Mantener textos útiles y traducciones completas; evitar repeticiones artificiales de palabras clave. Las imágenes públicas conservan sus modelos y tienen versiones WebP y textos alternativos cuando aportan información.
- El favicon muestra los tres niños originales dentro de un círculo neutro, con exterior transparente. Se publica en `/img/favicon-bebepunt.png` (192 × 192), `/favicon.ico` (16, 32 y 48) y `/img/apple-touch-icon.png` (180 × 180). El formato del archivo es cuadrado aunque la figura sea circular. Estas URL estables deben permanecer accesibles al rastreador de imágenes. Para reconstruir los iconos desde `img/niños-bebepunt.png`, ejecutar `python scripts/build-icons.py`.

## Cómo editar y comprobar

Editar las páginas españolas y sus atributos `data-es`, `data-en`, `data-alt-es` y `data-alt-en`. Los títulos y descripciones están en `scripts/build-seo.py`. No editar a mano las páginas generadas de `/en/`.

Después de editar, ejecutar:

```sh
python scripts/build-seo.py
python scripts/check-seo.py
python scripts/check-portable-paths.py
npm test
```

Las comprobaciones verifican títulos, datos estructurados, canonical, idiomas, enlaces, imágenes, sitemap y exclusión de páginas privadas. Comprobar también las páginas desplegadas; superar estos controles no equivale a una puntuación de Core Web Vitals.

## Dominio e indexación

`sitemap.xml` enumera las 16 URL públicas canónicas y `robots.txt` lo anuncia. Las URL públicas de `pruebapaginawebgithubio.vercel.app` redirigen con HTTP 301 a su equivalente en `bebepunt.com`. Las rutas `/api` y `/portal` del origen anterior se mantienen para conservar integraciones, sesiones y enlaces de autenticación existentes. Los alias de despliegues de prueba no se redirigen con estas reglas.

Conservar las etiquetas `google-site-verification` de la portada: la propiedad antigua y la nueva tienen tokens distintos. En Google Search Console usar la propiedad **https://bebepunt.com/**, verificarla mediante la etiqueta HTML y enviar **https://bebepunt.com/sitemap.xml**. Tras publicar y comprobar las redirecciones, tramitar el cambio de dirección desde la propiedad antigua y solicitar la indexación de la portada. Un sitemap aceptado o una solicitud enviada no confirman que las páginas estén ya indexadas.

Google decide qué título mostrar y la posición de cada resultado. Revisar consultas, impresiones, clics, indexación y experiencia móvil cuando haya datos. Mantener la información de colecciones al día y obtener menciones auténticas de tiendas y entidades del sector; no comprar enlaces ni reseñas. No se garantizan primeras posiciones.
