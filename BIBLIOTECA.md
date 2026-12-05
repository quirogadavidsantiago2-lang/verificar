# Biblioteca protegida de certificados

Abre [el generador](https://quirogadavidsantiago2-lang.github.io/verificar/generador/) con la misma clave y pulsa **Biblioteca**. Las nuevas emisiones guardan automáticamente el archivo PowerPoint o PDF y su ficha de búsqueda cifrados en el repositorio. Puedes encontrarlas por nombre, curso, lote, código o Rgi y descargar el archivo original desde otro computador.

## Emitir y continuar la numeración

1. En **Conexión**, pega un fine-grained token limitado a este repositorio, Contents: Read and write. Solo permanece en sessionStorage; al cerrar la sesión del navegador tendrás que conectarlo de nuevo. La contraseña abre la biblioteca; el token autoriza las escrituras en GitHub.
2. Completa los datos. El siguiente Rgi se calcula desde el máximo publicado y la numeración guardada en este navegador. No tienes que escribirlo cada vez. Con último Rgi.1250, una emisión de diez usa 1251–1260 y la siguiente empieza en 1261. Las plantillas que no usan Rgi siguen sin añadirlo.
3. Revisa el resumen y confirma. Se crea una rama para el lote nuevo, se preparan los archivos, se cifra su copia y se espera la validación de la revisión exacta. Solo se publican los tres archivos nuevos correspondientes a esa emisión; ninguna emisión anterior se sobrescribe.
4. La descarga espera a que el lote y los archivos cifrados estén en main y el JSON exacto aparezca en Pages. Puede tardar 1–2 minutos. Si una operación falla, se bloquea la entrega y se conserva el borrador cifrado cuando el navegador lo permite.
5. En Biblioteca puedes retomar una emisión pendiente conservando sus códigos y Rgi. Si la copia alcanzó GitHub, se puede retomar desde otro equipo. Un borrador que nunca alcanzó GitHub solo existe en el navegador que lo creó.

El ajuste manual de Rgi está en **Ajuste avanzado de numeración**. Conserva el aviso local de números usados y la comprobación de duplicados del repositorio. Dos equipos pueden sugerir el mismo número simultáneamente; la publicación vuelve a comprobarlo y bloquea el segundo lote si quedó repetido.

## Consultar personas, códigos y verificación

Busca por nombre, curso, fecha, código o Rgi y usa el filtro de estado para localizar la emisión. El contador indica cuántas emisiones y certificados se están mostrando. Cada tarjeta incluye el nombre del archivo guardado para reconocer la descarga original.

Despliega **Ver N certificados** para consultar a las personas de esa emisión. Cada fila muestra el nombre, el documento enmascarado, el Rgi cuando existe y el código individual `LOTE-REG`. **Copiar código** lleva únicamente ese código al portapapeles; si el navegador no permite copiarlo, puedes seleccionar el código visible y copiarlo manualmente.

**Abrir verificación** abre en otra pestaña el mismo destino que usa el QR del certificado, con su código individual. El enlace utiliza la URL base configurada para el verificador y no incluye el nombre ni el documento. No genera otro certificado ni cambia el lote, sus códigos o su numeración. La descarga de la tarjeta conserva el archivo original de toda la emisión.

## Eliminar archivos guardados

En una emisión ya publicada, pulsa **Eliminar** en Biblioteca y confirma **Eliminar copia**. Se crea una rama para retirar únicamente los dos archivos cifrados de ese lote: `biblioteca/entradas/LOTE.eyf` y `biblioteca/archivos/LOTE.eyf`. La operación espera la validación y la confirmación de la publicación antes de retirar la tarjeta de la biblioteca.

El JSON `data/LOTE.json` debe conservar exactamente su contenido y tipo. Los certificados y sus QR siguen siendo verificables; sus códigos y Rgi no se liberan ni se reutilizan. La guardia rechaza borrar una sola parte, modificar o renombrar un archivo existente, añadir rutas ajenas a la biblioteca o editar un lote anterior.

Eliminar la copia retira esos archivos de la versión actual del sitio. **GitHub conserva las versiones anteriores en el historial**: esta función no borra ese historial ni garantiza reducir el tamaño total del repositorio. Conviene descargar antes cualquier archivo que necesites conservar.

## Protección y límites

- `biblioteca/entradas/LOTE.eyf` contiene la ficha cifrada; `biblioteca/archivos/LOTE.eyf`, el archivo cifrado. AES-GCM autentica ambos. Se verifica tamaño y SHA-256 antes de descargar el archivo recuperado.
- La clave solo se utiliza en memoria. **Bloquear** recarga el acceso protegido. Los borradores de IndexedDB contienen sobres cifrados y códigos públicos; no contienen archivos ni nombres en claro.
- Los certificados emitidos antes de esta actualización no tienen una copia de archivo en esta biblioteca. No se pueden reconstruir automáticamente archivos que solo estaban en un PC.
- Esta versión admite archivos de hasta **8 MiB por emisión** y limita la biblioteca a **450 MiB cifrados** para el alojamiento actual. Si alcanza el límite, bloquea nuevas emisiones y pide ampliar el almacenamiento. No es almacenamiento ilimitado.
- Usa la misma clave para recuperar las copias existentes. Cambiar la clave del generador no vuelve a cifrar los archivos antiguos: requiere una migración de biblioteca. No compartas la clave ni el token.
- Los JSON de verificación siguen siendo públicos y conservan el formato original; la cédula siempre queda enmascarada. El cifrado protege los archivos y el índice de búsqueda, sin convertir los JSON públicos en datos privados.
- El PDF E&F conserva la conversión con el ejecutable local. La biblioteca guarda el PowerPoint emitido; no recibe automáticamente el PDF que se convierta después en otro programa.

## Mantenimiento y pruebas

`node scripts/validate-library.mjs biblioteca` verifica sobres, nombres, tamaños y parejas completas sin imprimir el contenido. La Action aplica esa validación y la guardia inmutable a `data/` y `biblioteca/`.

`npm test` usa exclusivamente fixtures y APIs simuladas. Incluye cifrado real con una clave ficticia, recuperación en otra sesión, búsqueda, descarga exacta, cancelación, fallo de publicación, Rgi consecutivos y transporte GitHub con comprobación de CI y archivos en main. Las pruebas opcionales de plantillas privadas usan `GENERADOR_LOCAL`; nunca subas el HTML sin cifrar.

El cifrado del generador publicado se ha conservado sin descifrarlo ni cambiar la clave. Los módulos públicos actualizan su comportamiento después de abrirlo. Para regenerar desde el original, sigue [PUENTE_GENERADOR.md](PUENTE_GENERADOR.md).
