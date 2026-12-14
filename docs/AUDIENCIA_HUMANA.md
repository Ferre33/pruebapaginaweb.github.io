# Medición filtrada de audiencia · 14 diciembre 2026

El panel privado muestra por defecto **visitas estimadas y páginas vistas filtradas**, desde cualquier origen de llegada. No son personas únicas y no se garantiza detectar todos los bots. No se excluyen países: una conexión extranjera puede pertenecer a una persona.

## Flujo y límites

- `js/analytics.js` carga `human-audience.mjs`. No hay contador de solicitudes en middleware.
- Solo se mide el dominio público de producción. Previews, URLs técnicas de Vercel, GitHub Pages, administración, recuperación y simulaciones quedan fuera.
- El navegador espera 3 segundos de visibilidad y una interacción de confianza (`pointerdown`, `keydown`, `wheel` o `touchstart`). El tiempo del cuadro de ubicación y las interacciones con él no cuentan. Excluye `navigator.webdriver`, agentes automáticos reconocidos, prerender, DNT/GPC y la preferencia local de exclusión.
- BotID Basic protege `POST /api/audience` y la escritura de `POST /api/visitor-zone`. La modalidad gratuita `basic` está fijada tanto en cliente como en servidor; no activar Deep Analysis. El cliente oficial está fijado a 1.5.15. `npm run build:botid` regenera la copia distribuida y su licencia; debe revisarse antes de actualizar la dependencia.
- La API exige origen y contexto del mismo sitio, cuerpo limitado, página autorizada, evento reciente y verificación positiva. Rechaza bots incluso verificados, verificaciones omitidas y bypasses de automatización. Se fuerza la verificación real incluso si `NODE_ENV` falta. BotID requiere que el despliegue reciba el token OIDC de Vercel; si falla, no cuenta.
- Se utiliza una sesión existente únicamente para comprobar y excluir administradores. Identidad, token y perfil no llegan a la base de estadísticas. Al entrar como administrador también se recuerda la exclusión en ese navegador, sin ID de visitante, incluso tras cerrar sesión. Una visita anónima anterior a identificarse no puede reconocerse retroactivamente como administrativa.
- Fallos del filtro, del navegador, de la red o de Supabase nunca bloquean la navegación ni cuentan como éxito. Visitas pasivas, breves o con bloqueadores pueden faltar. Bots avanzados pueden pasar. No presentar el resultado como “humanos verificados al 100 %”.

## Datos y acceso

`website_human_daily` almacena solo día de Madrid, página agrupada, país, región y ciudad estimados por cabeceras de Vercel, y número de vistas e inicios de visita. La primera vista confirmada de cada pestaña inicia visita; se guarda solo la caducidad en sessionStorage, que se renueva con cada vista confirmada y vence a los 30 minutos. Si falla el almacenamiento de pestaña, la vista puede registrarse sin un inicio. No se envía la fecha de caducidad. Retención automática de 90 días. RLS limita la lectura a administradores. Solo `service_role` puede invocar `record_website_human_pageview`; la API no acepta geografía del cliente.

Cada carga de página crea en memoria un UUID de operación y una hora de inicio. No se guardan en localStorage ni se reutilizan entre páginas. Solo el hash del UUID se almacena, sin otros datos asociados, en `bebepunt_analytics_private.website_human_receipts` durante 30 minutos, con limpieza cada 10 minutos. El evento solo se acepta durante 5 minutos. Un reintento con el mismo UUID no incrementa el total. La operación y el incremento son una transacción.

`website_human_dashboard` devuelve la nueva serie. `website_audience_dashboard` sigue disponible como **histórico de solicitudes mezcladas**, sin sumar ni reclasificar el pasado. `record_website_pageview` queda inactivo para impedir escrituras desde despliegues antiguos. La geografía por IP continúa siendo aproximada: operador, VPN o centro de datos no demuestran el lugar físico de la persona.

El histórico se detuvo el 10/12. El primer despliegue no se publicó y los días del 11 al 13 de diciembre no tienen mediciones de audiencia. La serie nueva arranca el 14/12, con el primer día parcial. Las aportaciones voluntarias de localidad se presentan por separado en su periodo (`website_zone_series`), con autorización voluntaria y un margen declarado máximo de 150 m para las nuevas estimaciones. No equivalen a personas ni se suman a las visitas filtradas.

## Pruebas y operación

1. `npm ci`, `npm run build:botid`, `npm test`.
2. Aplicar `20261210172621_filtered_human_audience.sql` y `20261214154729_align_filtered_audience_cutover.sql` en orden antes de publicar el código. Acepta la nueva versión de privacidad y conserva compatibilidad con formularios anteriores.
3. Ejecutar `tests/human-audience.sql`: comprueba duplicados, histórico congelado, validación, permisos y RLS dentro de una transacción que termina con `ROLLBACK`.
4. En un navegador de prueba, usar `?audience_test=1`. El modo de prueba se recuerda en la pestaña con una bandera de sessionStorage, sin identificador, para que los siguientes clics tampoco cuenten. La API permite comprobar BotID, pero **nunca escribe** si `dryRun:true`; los previews tampoco escriben aunque el parámetro no llegue. Un resultado `test_verified` confirma la comprobación real; `automation` o `unverified` no prueban una visita humana. La aplicación emite `bebepunt-audience-test` con ese resultado, sin datos personales.
5. Iniciar sesión como administrador en cada navegador de trabajo. El panel confirma su exclusión. Las pruebas anónimas en otros dispositivos requieren el modo de prueba o guardar la exclusión previamente. La bandera no se sincroniza entre dispositivos.

No eliminar países ni borrar el histórico para que las cifras parezcan más realistas. No introducir eventos sintéticos en producción. No registrar cuerpos, señales de BotID, IP, tokens de acceso, coordenadas ni correos en logs de aplicación.

Referencias: https://vercel.com/docs/botid/get-started · https://vercel.com/docs/botid/advanced-configuration · https://vercel.com/docs/botid
