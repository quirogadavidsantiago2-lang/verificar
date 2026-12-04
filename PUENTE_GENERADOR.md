# Puente local de certificados y verificación

El generador original contiene plantillas y firmas privadas. Este repositorio solo incluye el código público del puente y un script que actualiza tu copia local. Nunca subas el HTML original ni la copia actualizada sin cifrar.

## Flujo automático aprobado

1. Pega en el panel del generador un **fine-grained token** limitado a este repositorio, con **Contents: Read and write**, y vencimiento de 90 días o menos. Solo se conserva en `sessionStorage` de esa pestaña; se puede borrar con **Borrar token**.
2. El generador consulta todos los lotes de `main`, sugiere `max(Rgi)+1` y comprueba documentos enmascarados y Rgi únicos. También conserva la advertencia local de números ya usados.
3. Prepara un lote y códigos de cuatro caracteres. Cada certificado lleva el QR y el código `LOTE-REG`, con la ubicación aprobada para su plantilla. El documento impreso y el JSON solo muestran `***` y los últimos tres dígitos.
4. Crea una rama `certificados/lote-…` y un archivo nuevo `data/LOTE.json`, sin sobrescribir archivos. Si colisiona un código, lo cambia antes de renderizar los certificados.
5. Guarda el archivo y su ficha de búsqueda cifrados en esa misma rama. Espera la Action `validar` sobre la revisión exacta. Comprueba que los únicos cambios sean el lote y sus dos archivos cifrados nuevos y que su contenido coincida con lo generado. Si otro lote se publica primero, actualiza la rama y repite la validación.
6. Publica automáticamente esa revisión mediante un avance de main sin force. Si main cambia durante la operación, GitHub la rechaza y se vuelve a comprobar; no se evita ninguna protección. Esta excepción solo permite lotes nuevos y fue autorizada expresamente por el propietario. El código de la aplicación sigue pasando por PR.
7. Comprueba el JSON exacto en main y Pages y la copia cifrada exacta en main antes de permitir las descargas. Pages suele tardar 1–2 minutos y puede tardar más. No se necesita abrir GitHub para cada emisión. Mantén la pestaña abierta; hay comprobaciones automáticas y un botón de reintento. La Biblioteca permite recuperar emisiones cuyo archivo alcanzó la nube.
8. Cancelar, una Action fallida, un cambio ajeno al lote o Pages pendiente mantienen las descargas bloqueadas. Cancelar no deshace una publicación ya completada ni borra la rama.

El PDF de E&F continúa usando el `.exe` local mediante su ruta `/exportar-pdf`. No se añadió un servidor. Bolívar conserva su PDF con pdf-lib y PPTX con PptxGenJS. Para Bolívar ahora se pide el nombre del instructor o responsable para completar el campo obligatorio `i`; no se inventa un instructor.

La numeración es automática por defecto: consulta el máximo publicado y conserva el siguiente número local. Para búsqueda, recuperación, contraseña y límites de archivo consulta [BIBLIOTECA.md](BIBLIOTECA.md).

## Actualizar la copia privada

Desde una copia del repositorio con Node 20 o superior:

```sh
node scripts/integrar-generador.mjs "RUTA/IA_DE_CERTIFICADOS_profesional.html" "RUTA_PRIVADA/IA_DE_CERTIFICADOS_profesional_puente.html"
```

La salida debe ser un archivo nuevo. El script comprueba que el HTML recibido corresponda a la versión compatible y se detiene si no encuentra sus puntos de integración. No sobrescribe el original ni una salida anterior. Guarda el resultado fuera del repositorio. El QR incluye una copia local de `qrcode-generator` 2.0.4 con licencia MIT; no usa un CDN para generar QR. Las dependencias que ya usaba el generador conservan su funcionamiento.

La URL base se cambia en una sola constante, `CONFIG.baseURL` en `generador/puente.js`. Después vuelve a ejecutar el script sobre el original y crea una salida nueva. Los QR impresos anteriormente mantienen su URL.

## Cifrar y publicar, con tu clave

```sh
node scripts/encriptar-generador.mjs "RUTA_PRIVADA/IA_DE_CERTIFICADOS_profesional_puente.html" generador/index.html
```

Escribe la clave directamente en tu consola. No la compartas en el chat ni la guardes en archivos. Sube únicamente `generador/index.html` en una rama y abre un PR. El script usa AES-256-GCM y deriva la clave con PBKDF2-SHA256; el HTML cifrado no guarda la contraseña. Conserva una copia privada del generador actualizado y de tu clave.

## Pruebas y revisión manual

Las pruebas públicas usan datos ficticios y una API simulada. Nunca publican lotes en el repositorio real. La comprobación de las cuatro plantillas se ejecuta además localmente, indicando la ruta del generador privado; no se necesita subirlo a Actions.

```sh
npm ci
npx playwright install --with-deps chromium
npm test
```

Para incluir las pruebas de las plantillas privadas, en PowerShell:

```powershell
$env:GENERADOR_LOCAL = 'RUTA_PRIVADA\IA_DE_CERTIFICADOS_profesional_puente.html'
npm test
```

Antes de aprobar, probar un lote ficticio en un repositorio de prueba, esperar la validación y Pages y comprobar un certificado impreso con cámara física. Probar también Cancelar espera y el PDF de E&F con el `.exe` instalado. Verificar los ajustes pendientes de `AJUSTES_GITHUB.md` antes de usar la publicación real.

## Historial previo

Se detectó que `IA_DE_CERTIFICADOS.html` se añadió en el commit `99e8e76` y se eliminó en `845152f`, anteriores a estos PR. El borrado del archivo actual y `.gitignore` no eliminan esa copia del historial. Estos PR no reescriben el historial ni realizan force-push. Cualquier limpieza de esa copia previa requiere una decisión y un trabajo separados del propietario.
