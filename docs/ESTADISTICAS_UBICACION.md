# Estadísticas geográficas · 14 diciembre 2026

El contador anterior de solicitudes de páginas queda como histórico. La nueva serie con filtros de navegación y bots se documenta en [AUDIENCIA_HUMANA.md](AUDIENCIA_HUMANA.md). Las aportaciones voluntarias de localidad de este documento siguen independientes.

El panel distingue dos fuentes que no se suman: páginas solicitadas con estimación por conexión a Internet y aportaciones voluntarias con permiso de ubicación. Las páginas no son personas únicas. Las aportaciones tampoco lo son, ni representan a todos los visitantes.

## Aviso y permisos

El cuadro modal ES/EN «Cookies y ubicación» aparece al entrar si aún no hay preferencia vigente. Hasta elegir, el resto de la página queda inactivo. «Aceptar y continuar» y «Rechazar y continuar» tienen el mismo peso y dan el mismo acceso. Escape en el primer aviso equivale a rechazar, y al editar cierra sin cambios. La política se puede leer sin decidir. El enlace «Cookies y ubicación» del pie permite cambiar de opinión en cualquier momento.

La aceptación solicita una sola lectura; el navegador puede pedir permiso y negarlo no impide navegar. La medición general por conexión es independiente, no utiliza cookies de medición y descarta el tiempo y las acciones sobre el aviso. La vista de prueba `/?audience_test=1&zone_preview=1` permite comprobar los dos botones incluso en un navegador de administración sin activar GPS, modificar preferencias ni anotar visitas o localidades.

Se recuerda únicamente la decisión, versión y caducidad durante 90 días, sin ubicación ni ID de visitante. Los rechazos de la versión anterior siguen respetándose hasta caducar. Una aceptación antigua no autoriza el nuevo cálculo automático. No se solicita ubicación al cargar otra página, después de rechazar ni periódicamente. Rechazar desde el pie retira el consentimiento y cancela solicitudes pendientes. Las respuestas de GPS que llegan tras retirar el permiso se descartan. DNT/GPC bloquean la función. No se añaden cookies analíticas.

## Precisión y límites

La lectura usa `enableHighAccuracy:true`, no admite posiciones en caché y espera como máximo 15 segundos (el tiempo que el navegador espera la decisión de permiso puede ser adicional). Se descartan lecturas con precisión declarada superior a **150 m**. Es una estimación del dispositivo, no una garantía de exactitud.

Antes del POST por HTTPS se redondean las coordenadas a 0,001 grados (unos 111 m en latitud; ancho variable). El servidor aplica también el límite de 150 m. Usa el directorio offline GeoNames para elegir el núcleo más cercano: distancia más incertidumbre como máximo 5 km; el segundo candidato debe quedar más lejos por más del doble de la incertidumbre, incluyendo 80 m de margen por redondeo. Si falta un candidato o hay ambigüedad, no se guarda una localidad. No hay proveedor externo ni API geográfica de pago.

Un núcleo cercano no verifica límites municipales, domicilio o calle. La base GeoNames puede tener omisiones; incluso una posición precisa puede no identificar el municipio administrativo correcto. El panel y la política lo explican. Esta restricción prioriza calidad frente a cantidad: algunos dispositivos, zonas rurales o núcleos densos no aportarán un resultado. No se cambia a una ubicación por IP para aparentar una medición precisa.

## Datos y administración

`website_zone_daily` conserva día, país, región, provincia/área, localidad, método, versión de consentimiento y contador, durante 90 días. No almacena coordenadas, precisión, IP, cuenta, correo, ruta o historial individual. Los proveedores de alojamiento procesan los metadatos técnicos necesarios descritos en la política; no se promete ausencia total de tratamiento personal.

El cambio de presentación y el umbral más estricto no amplían la finalidad ni el permiso. Los nuevos registros se clasifican como `device_estimate`, consentimiento `2026-11-29`. El panel y CSV los separan de los registros históricos `device` (confirmados) y `selected` (manuales). No se reescribe el historial. Solo administradores aprobados pueden consultar datos, mediante la RLS existente.

El endpoint exige origen permitido, cuerpo acotado, consentimiento actual y un token firmado para los lugares devueltos. Los tokens caducan a los 15 minutos y se vinculan a método y versión. El hash de operación de 30 minutos evita duplicados de reintento y se limpia cada 10 minutos; no incluye ubicación o identidad. No identifica personas únicas ni impide toda automatización. Las vistas previas no escriben en producción y sus tokens no son válidos en ella.

## Comprobaciones

- `npm test`: consentimiento y rechazo, alta precisión, descarte de lecturas imprecisas/ambiguas, flujo sin confirmación, cancelación de resultados tardíos, firma/versiones, privacidad de los campos, fallos y aislamiento de previews.
- `python scripts/check-seo.py`, `python scripts/check-portable-paths.py` y `git diff --check`.
- `tests/visitor-zone.sql`, con rollback: recuentos antiguos y nuevos separados, ausencia de duplicados, versiones, rechazo de coordenadas y acceso exclusivo de administradores.
- El CSS limita el aviso al viewport y apila los botones hasta 500 px. Las pruebas automatizadas no sustituyen una prueba de precisión en cada dispositivo físico.

Directorio GeoNames CC BY 4.0: `server/data/README.md`. Política publicada: `/politica-privacidad-bebepunt/privacidad/index.html#section-14`.
