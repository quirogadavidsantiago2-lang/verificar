# Operación y recuperación de E&F

El propietario conserva el control de GitHub, Cloudflare, las credenciales y los respaldos. Registrar responsable y sustituto, correo operativo de la empresa y ubicación del gestor de contraseñas sin escribir secretos en el repositorio. La clave y el token actuales permanecen sin cambios por esta guía.

## Comprobación mensual

1. Revisar acceso a GitHub y Cloudflare, usuarios autorizados, alertas y límites del plan contratado.
2. Revisar que Actions y los despliegues de ambas sedes estén correctos y que la app de Cloudflare siga limitada al repositorio público.
3. Crear una copia independiente y probar su restauración según [RESPALDO.md](RESPALDO.md). Registrar fecha, revisión, resultado y responsable, sin datos de personas ni credenciales.
4. Consultar un certificado real autorizado y un certificado anulado conocido, sin emitir certificados ficticios en producción. Comprobar una descarga autorizada de Biblioteca y su QR.
5. Revisar permisos del token y disponibilidad de su recuperación. Un token sin vencimiento sigue siendo utilizable mientras sus permisos se mantengan y GitHub no lo revoque; no crear otro solo por repetir esta revisión.

## Si un token se filtra

Detener nuevas emisiones y avisar al propietario. Desde GitHub, el propietario debe revocar el token afectado, revisar el registro de seguridad, las ramas y los cambios desde el momento del incidente. Configurar una credencial de reemplazo con los permisos mínimos necesarios y olvidar la conexión anterior en los navegadores usados. No pegar el token en tickets ni conversaciones. Antes de reanudar, revisar que el código, los lotes y la biblioteca no hayan sido alterados. No reescribir ni borrar datos para esconder el incidente.

## Si la contraseña del generador se compromete

Detener emisiones y preservar una copia del estado para revisar el incidente. El propietario debe decidir y autorizar una migración de cifrado que incluya generador y toda la biblioteca; cambiar únicamente la pantalla de acceso no protege archivos antiguos. Los cifrados ya descargados y las versiones históricas pueden seguir existiendo. La rotación, la retirada de historial o la anulación de certificados requieren una decisión explícita del propietario y una prueba de recuperación previa. Esta guía no ejecuta ni autoriza esas acciones y no cambia la clave actual.

## Anular un certificado sin editar el lote

Confirmar el código exacto y la decisión del responsable. Añadir una entrada a `data/anulados.json`, conservando las anteriores, con fecha ISO con zona y un motivo breve sin cédulas u otros datos personales. Ejemplo de estructura únicamente:

```json
{"version":1,"anulados":{"AB12-CD34":{"fecha":"2026-12-10T10:00:00-05:00","motivo":"Anulación autorizada por el responsable"}}}
```

El código debe corresponder a un certificado existente; el ejemplo no debe copiarse a producción. Abrir un PR, ejecutar el validador y esperar Actions y ambos despliegues. Confirmar en el verificador que aparece «Certificado anulado». Nunca editar `data/LOTE.json`, su payload v2 o su índice para anular o corregir un certificado.

## Si falla una emisión o la descarga

Mantener la pestaña abierta y revisar el estado de publicación. Si se cerró, entrar con la misma clave y consultar Biblioteca. La recuperación debe conservar lote, enlaces, claves QR y Rgi originales. No repetir una generación como si fuera una recuperación: podría crear otro lote. Si otro lote ya consumió esos Rgi, el borrador anterior debe quedar bloqueado; el responsable debe decidir cuál es la emisión válida. Una rama con CI fallido no se fusiona manualmente para forzar la descarga.

Una copia dañada, un índice distinto o una clave incorrecta bloquean la entrega. Conservar la evidencia y revisar el respaldo. Eliminar una copia de Biblioteca no anula un certificado ni libera su Rgi.

## Si Cloudflare o GitHub no están disponibles

La sede alternativa es `https://quirogadavidsantiago2-lang.github.io/verificar/`. Mantenerla publicada: los QR antiguos que la usan dependen de esa dirección. La sede habitual es `https://grupo-eyf.pages.dev/`. Un QR que apunta a un proveedor caído no se redirige por sí solo al otro; para una consulta manual autorizada puede abrirse el enlace completo en la otra sede, conservando exactamente `?c=` y el fragmento `#k=` y sin compartirlos públicamente.

Si GitHub no responde, no se pueden confirmar nuevas publicaciones o abrir la biblioteca privada. Esperar la recuperación y revisar la emisión pendiente antes de repetirla. Si falta el registro de anulaciones o no puede comprobarse, no dar un certificado por válido. Restaurar desde un respaldo se realiza primero en un entorno separado; cambiar repositorios, DNS, dominios o permisos de producción exige al propietario revisar el plan y autorizarlo.
