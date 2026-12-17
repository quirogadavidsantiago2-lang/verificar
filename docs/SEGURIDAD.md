# Seguridad y estado final

El generador cifrado y la biblioteca se migraron a `quirogadavidsantiago2-lang/verificar-privado`. La carga `generador/carga.eyf` conserva sus bytes y la contraseña anterior por instrucción del propietario. **No hubo rotación de clave.**

El acceso `/generador/` es una página pública pequeña que solicita un token limitado a ambos repositorios y la misma contraseña. La autorización de GitHub limita la lectura de las copias actuales; la contraseña corta y las copias previamente públicas siguen siendo un riesgo. No se ha purgado ni reescrito el historial público.

## Los diez controles

| Control | Estado de esta revisión | Límite |
| --- | --- | --- |
| 1. Contraseña y destino privado | Generador y biblioteca privados; misma clave conservada. Cifrados futuros: mínimo 14 caracteres y frase recomendada de cuatro o cinco palabras. | No se afirma una rotación ni una mejora retroactiva de la clave actual. |
| 2. Pruebas y limpieza | Pruebas automatizadas con mocks, códigos TEST sin validez; seis lotes retirados con respaldo privado; DEMO señalizado. El generador oficial emite en Producción. | Los IDs retirados quedan reservados y el historial público permanece. |
| 3. Validación | Reglas de fechas reales, horas positivas, nombres y campos completos, Rgi canónicos y presencia uniforme. | Las excepciones históricas se fijan por contenido, no solo por nombre de archivo. |
| 4. Verificación v2 | Nuevas emisiones cifradas individualmente con AES-256-GCM y clave de 32 bytes en el fragmento del QR. | Quien posee el enlace completo puede descifrar ese registro. |
| 5. Anulaciones | Índice público append-only en `data/anulados.json`; comprobación cerrada ante fallos. | No confundir un fallo de consulta con una anulación confirmada. |
| 6. Hora de consulta | Se prefiere el encabezado HTTP Date; el fallback indica hora del equipo. | No es un sello de tiempo firmado ni cambia la fecha de emisión. |
| 7. Navegación pública | Retirado el enlace de emisión del verificador; acceso pequeño autenticado a la carga privada. | Ocultar un enlace no es un control de acceso por sí solo. |
| 8. CI y reglas | Actions fijadas por SHA, Dependabot, caché de Chromium y ruleset activo sin bypass. | Las actualizaciones y sus PR deben revisarse. |
| 9. Documentación | Guías centralizadas en docs y descripciones antiguas de PR retiradas de la raíz. | Las copias históricas locales no forman parte del sitio público. |
| 10. Escáner | jsQR local con licencia y CSP para scripts propios. | La cámara física requiere una comprobación adicional en el dispositivo. |

## Qué es público

El verificador, sus módulos y los archivos v2 cifrados son públicos. Los índices v2 exponen códigos y Rgi, sin nombres ni documentos. DEMO conserva su formato heredado. El documento visible se enmascara incluso después de descifrar una verificación v2.

`robots.txt` y `noindex` son directivas para rastreadores: no autentican ni vuelven privados los archivos. La retirada de los seis lotes actuales no elimina sus versiones del historial. También permanece la incorporación histórica de `IA_DE_CERTIFICADOS.html` en `99e8e76`, retirado de la versión actual en `845152f`.

## Claves y tokens

La contraseña actual se mantiene por decisión expresa; no se recomienda como patrón para nuevas claves. El mínimo de 14 caracteres corresponde a cifrados futuros. Cambiar únicamente la clave del acceso no recifra la biblioteca: una futura rotación requiere ambas cosas y una prueba de recuperación antes de sustituir copias.

Puedes reutilizar tu token actual, incluido uno sin vencimiento. El fine-grained token debe limitarse a **verificar** y **verificar-privado**, con **Contents: Read and write**. El token activo se mantiene en memoria y `sessionStorage`. Después de entrar correctamente, su sobre cifrado se conserva automáticamente en IndexedDB; nunca se publica ni se escribe sin cifrar en archivos, logs, localStorage, capturas o chat. La contraseña se utiliza en memoria; no sustituye la autorización de GitHub. La conexión existente en la sesión se migra sin volver a pegar el token; los equipos nuevos requieren una configuración inicial.

El QR v2 usa `?c=LOTE-REG#k=CLAVE_BASE64URL`. La clave aleatoria de 32 bytes se representa mediante 43 caracteres base64url. El fragmento no forma parte de la petición HTTP del archivo, pero el navegador puede leerlo: no debe enviarse a analítica ni registrarse el enlace completo.

`data/LOTE.v2.json` contiene `{v:2,lote,creado,registros:{REG:{iv,data}}}`; el IV tiene 12 bytes y el dato incluye la etiqueta de autenticación. El AAD vincula `E&F certificado v2|LOTE-REG`. Su pareja `.indice.json` contiene únicamente códigos y Rgi. Una clave errónea no provoca un fallback silencioso a un registro en claro.

## Inventario y limpieza autorizada

El inventario anterior a la retirada tenía **7 lotes y 361 registros**. El informe local `outputs/AUDITORIA-LOTES.json`, fuera del repositorio público, contiene IDs, cantidades, hashes y rangos, sin nombres ni documentos completos. La clasificación de los seis lotes como pruebas fue confirmada por el propietario.

Se retiraron **0WGM, 5QQ0, 755J, F6KF, JHZJ y NBWI** y sus copias de biblioteca; los lotes tienen respaldo en `respaldo-pruebas/data/` del repositorio privado. DEMO permanece con banner DEMOSTRACIÓN y `Rgi.1001`. Los seis IDs quedan reservados: la guardia rechaza su reincorporación.

La excepción está fijada por contenido y blob en `config/lotes-retirados.json`; no utiliza un permiso global. La siguiente sugerencia de producción es **Rgi.1002**, calculada desde los datos conservados, sin el suelo local de aquellas pruebas. El ajuste manual mantiene la advertencia de repetidos.

## Anulaciones y biblioteca

`data/anulados.json` usa `{version:1,anulados:{}}`. Cada código tiene una fecha ISO con zona horaria y un motivo breve. El motivo es público: no incluyas datos personales ni credenciales. Las entradas solo se agregan; una anulación no libera códigos o Rgi.

La biblioteca privada guarda sus fichas y archivos cifrados. Se comprueban el tamaño y SHA-256 antes de descargar. Los límites son 8 MiB por emisión y 450 MiB cifrados. Eliminar una copia actual no elimina el historial de Git ni anula un certificado por sí solo.

## Pendientes operativos

- Mantener consciente la decisión de conservar la clave anterior: el riesgo de una clave corta persiste. Una rotación futura será una operación independiente, no una tarea ya realizada ni pendiente de introducir la clave en este despliegue.
- Cerrar versiones antiguas del generador y comprobar el acceso a ambos repositorios; puedes conservar tu token actual.
- Revisar periódicamente colaboradores, caducidad de tokens y opciones de detección de secretos, sin asumir cambios administrativos no comprobados.
- Repetir la prueba de cámara al cambiar de dispositivo; el propietario confirmó la prueba física. El PDF de las cuatro plantillas se genera en el navegador. Las pruebas de plantillas privadas se omiten sin `GENERADOR_LOCAL`.
- Cualquier limpieza del historial requiere una decisión separada. Esta revisión no hace force-push ni promete eliminar copias previas.

Las pruebas de cierre cubren validadores, cifrado, publicación y recuperación con APIs simuladas. El ruleset main está activo y verificado; consulta [AJUSTES_GITHUB.md](AJUSTES_GITHUB.md). Uso diario: [PUENTE_GENERADOR.md](PUENTE_GENERADOR.md) y [BIBLIOTECA.md](BIBLIOTECA.md).

Conexión recordada y acceso con solo la clave: [guía de conexión](CONEXION.md).
