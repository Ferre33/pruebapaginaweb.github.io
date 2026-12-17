# BEBEPUNT — avisos de solicitudes

Desde el 17/12/2026 los avisos de solicitudes confirmadas se dirigen a `pedidos@bebepunt.com`. Este buzón no es una cuenta administrativa.

## Funcionamiento
Cada minuto `bebepunt_private.process_application_mail()` detecta perfiles shop/pending con correo confirmado. Crea una sola entrada por perfil. Un proceso independiente del registro envía mediante Brevo a `pedidos@bebepunt.com`. El correo ES/EN muestra tienda, contacto y correo, y enlaza al panel web existente. Allí el administrador selecciona Aprobada/Rechazada y guarda; `set_shop_status` comprueba `is_admin()` en servidor. Abrir enlaces no aprueba solicitudes.

## Activación (completada)
1. Crear clave **API** de Brevo (diferente de SMTP) y copiarla privadamente.
2. Supabase > Integrations > Vault: crear secreto `bebepunt_brevo_api_key` con ese valor.
3. Activar: `update bebepunt_private.application_mail_settings set enabled=true where singleton;`
4. Ejecutar `select bebepunt_private.process_application_mail();` y comprobar respuesta y entrega en Brevo. `accepted` significa aceptado por API, no entrega en buzón.
5. Comprobar el enlace con sesión administrativa y probar decisión con autorización del usuario.

## Seguridad y operación
Schema privado, RLS habilitado sin políticas de cliente; ni anon ni authenticated pueden ejecutar el proceso o leer tablas. El buzón de pedidos se admite con el enlace fijo `https://bebepunt.com/portal/admin.html` y al menos un administrador aprobado con correo confirmado. Cualquier otro destinatario debe pertenecer a un administrador aprobado y confirmado. Solo propietario de base de datos administra configuración. Clave leída de Vault, nunca enviada al navegador. pg_net guarda temporalmente headers en su cola: accesible para roles con acceso directo a la base; no exponer el schema net ni conceder acceso directo a terceros.

Reintentos cada 15 minutos en fallos temporales, máximo 5. Fallos 4xx salvo 408/429 requieren corrección manual. Pérdida de respuesta puede ocasionar duplicado (entrega al menos una vez). Las solicitudes siguen en Supabase aunque no se entregue el aviso. Consultar `state`, `attempts`, `last_http_status` en la cola; no imprimir secretos o headers. Para reintentar manualmente una fila fallida, corregir antes la causa y cambiar state a queued, attempts a 0, next_attempt_at a now().

Desactivar de forma reversible: `update bebepunt_private.application_mail_settings set enabled=false where singleton;`.
Al migrar a Netlify actualizar review_url conservando /portal/admin.html, y configurar redirecciones Auth. El sistema no depende del hosting. Revisar periódicamente el historial de cron (crece por cada ejecución); no se ha instalado ninguna eliminación automática de datos.

## Validación sin enviar correos
Después de la migración `20261217191426_route_customer_notices_to_orders_inbox.sql`, ejecutar `tests/customer-notifications.sql` en una sesión independiente. La prueba utiliza datos temporales, sustituye las llamadas de Brevo y revierte al final. Comprueba el destinatario y la separación entre recibir el aviso y poder gestionar solicitudes. Para confirmar entrega real, comprobar el evento de entrega de Brevo correspondiente a una solicitud legítima.
