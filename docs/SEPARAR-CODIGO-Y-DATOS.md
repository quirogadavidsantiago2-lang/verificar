# Plan para separar código y datos

Este documento propone una migración futura. No crea repositorios, no mueve lotes y no cambia tokens ni permisos. La operación actual continúa con los repositorios y dominios existentes.

## Objetivo

El token de emisión no debería poder modificar HTML, JavaScript, workflows u otra configuración de ejecución. Actualmente `Contents: Read and write` sobre el repositorio público incluye más que los lotes. La separación debe reducir ese alcance sin agregar pasos técnicos al flujo habitual de quien emite.

## Distribución propuesta

| Repositorio | Contenido | Escritura del emisor |
| --- | --- | --- |
| Código del portal | HTML, CSS, JS, dependencias, workflows y publicación | Ninguna |
| Datos públicos | Nuevos payloads v2, índices y anulaciones autorizadas | Limitada a ese repositorio; anulaciones requieren el flujo del responsable |
| Almacenamiento privado | Generador cifrado y biblioteca cifrada | La necesaria para archivar y recuperar, sin exponerlos públicamente |

GitHub concede permisos de Contents por repositorio, no por el campo de un JSON. Por ello, separar repositorios no reemplaza el validador, las comprobaciones de cambios exactos ni la protección de lotes anteriores. La anulación debe seguir un flujo controlado.

## Compatibilidad de los QR

1. Mantener activos los dos verificadores y sus rutas anteriores. Los payloads históricos conservan su formato y sus bytes.
2. Hacer que los verificadores consulten el origen de datos configurado, con una transición que permita resolver los lotes históricos en su sede anterior. No convertir una falta de conexión en «certificado inexistente» ni en validez.
3. Configurar CORS del origen de datos y añadir únicamente su dirección exacta a `connect-src` de la CSP. Mantener `credentials: omit`, sin tokens ni claves en consultas. La clave QR permanece en el fragmento y el descifrado se hace en el navegador.
4. Validar primero el estado de anulaciones de la fuente autorizada. Un fallback histórico no puede saltarse una anulación por usar una copia antigua.
5. Comprobar QR heredados, v2, anulados, inexistentes y dominios caídos con mocks. Probar recuperación de archivos entre las dos sedes conservando sus enlaces originales.

## Credenciales y controles

El propietario debe revisar los permisos antes de migrar. Puede evaluar modificar el token existente para quitar acceso de escritura al código y añadir solo los repositorios necesarios. No se promete que GitHub permita conservar ese mismo valor en cualquier cambio de permisos: se comprueba en la cuenta antes de ejecutar. El operador mantendría su clave y la conexión guardada; cualquier actualización de credenciales tendría que realizarse una sola vez por navegador.

Revisar qué rulesets y restricciones de rutas están disponibles para el plan y visibilidad reales del repositorio. No asumir que las restricciones de rutas de un plan empresarial están disponibles en un repositorio público gratuito. Si no se dispone de esa restricción, la separación del código y los controles de CI siguen siendo necesarios; no anunciar una protección que no esté aplicada y probada.

## Criterios para autorizar la migración

- Copia independiente restaurada y verificada, con plan de reversión que no borre los lotes originales.
- Repositorio de pruebas separado y pruebas de publicación/recuperación sin tocar datos reales.
- Origen de datos, CSP, CORS y anulaciones probados desde ambos dominios.
- Token de emisión incapaz de escribir el repositorio de código, verificado con una prueba autorizada y acotada.
- Responsables, permisos y procedimiento de operación aprobados por el propietario.

La implementación requiere otro PR y autorización para crear los recursos y modificar permisos. No debe quedar una migración a medias donde se entreguen archivos antes de confirmar el lote en la nueva fuente.
