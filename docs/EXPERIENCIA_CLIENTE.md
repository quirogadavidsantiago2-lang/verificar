# Revisión desde quien usa el servicio

Se recorrieron tres tareas: verificar un certificado recibido, recuperar un archivo guardado y recorrer una biblioteca grande. La revisión prioriza evitar conclusiones equivocadas y explicar cómo completar cada tarea.

| Hallazgo | Cambio | Comprobación |
| --- | --- | --- |
| Un código protegido sin su enlace completo parecía inexistente. | Si el código pertenece a un índice v2, se solicita su QR o enlace completo. No se afirma validez ni se descifran datos sin la clave del enlace. | Casos de código existente, registro ausente e índice incompatible; el formato heredado sigue funcionando. |
| Un fallo al actualizar ocultaba los archivos ya consultados y parecía una biblioteca vacía. | Se conserva la última consulta con un aviso visible. Si aún no hubo una consulta correcta, se muestra indisponibilidad y reintento. Sin proveedor de cifrado o conexión, se limpian los nombres. | Fallo inicial, fallos después de cargar, búsqueda durante el fallo y recuperación al reintentar. |
| Más de 200 emisiones no podían recorrerse. | Ver más agrega las siguientes tarjetas ya consultadas y actualiza mostradas/total, conservando los detalles abiertos y el foco del teclado. | 201 fichas sintéticas, sin nuevas solicitudes al ampliar y sin duplicados. |
| El acceso exigía recordar una casilla y repetir el token. | La conexión se guarda automáticamente cifrada tras entrar correctamente; una sesión existente se migra. La configuración técnica se abre aparte una sola vez por equipo. | Nueva pestaña sin sesión, contraseña incorrecta sin solicitudes API, cambio de token y olvido durante operaciones pendientes. |
| Se podían preparar documentos duplicados dentro de un lote y fechas de dos días en orden inverso. | La revisión local identifica al participante que requiere corrección antes de confirmar, consultar la numeración o publicar. Las fechas deben avanzar y los apellidos admiten apóstrofes entre letras. | Datos sintéticos, cero publicaciones ante error y conservación de los documentos originales. |
| Una consulta podía quedarse verificando indefinidamente y un fallo de reproducción dejaba el visor de cámara negro. | Límite de espera con reintento y cierre de las pistas de cámara cuando no puede reproducirse. | Respuestas pendientes y tardías, recuperación al reintentar y fallo de cámara simulado. |

El formulario de verificación explica el formato aceptado, vincula la ayuda con el campo y enfoca el dato que requiere corrección. Los errores no se presentan como certificados válidos. Las claves QR no se envían por las solicitudes de consulta.

Como referencia se usaron las guías WAI del W3C sobre [instrucciones de formularios](https://www.w3.org/WAI/tutorials/forms/instructions/), [notificación de resultados y errores](https://www.w3.org/WAI/tutorials/forms/notifications/) y [mensajes de estado](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html). Estas guías orientan las instrucciones, los mensajes y el uso del teclado en estos recorridos.

La conexión se conserva automáticamente cifrada para que el operador no tenga que repetir la configuración del token: [guía de conexión](CONEXION.md). La contraseña habitual y los certificados existentes se conservan.
