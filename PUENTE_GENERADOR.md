# Puente local de certificados y verificación

El generador original contiene plantillas y firmas privadas. Este repositorio solo incluye el código público del puente y un script que actualiza tu copia local. Nunca subas el HTML original ni la copia actualizada sin cifrar.

## Flujo aprobado

1. Pega en el panel del generador un **fine-grained token** limitado a este repositorio, con **Contents: Read and write**, y vencimiento de 90 días o menos. Solo se conserva en `sessionStorage` de esa pestaña; se puede borrar con **Borrar token**.
2. El generador consulta todos los lotes de `main`, sugiere `max(Rgi)+1` y comprueba documentos enmascarados y Rgi únicos. También conserva la advertencia local de números ya usados.
3. Prepara un lote y códigos de cuatro caracteres. Cada certificado lleva el QR y el código `LOTE-REG`, con la ubicación aprobada para su plantilla. El documento impreso y el JSON solo muestran `***` y los últimos tres dígitos.
4. Crea una rama `certificados/lote-…` y un archivo nuevo `data/LOTE.json`, sin sobrescribir archivos ni escribir en `main`. Si colisiona un código, lo cambia antes de renderizar los certificados.
5. Usa **Abrir Pull Request en GitHub**, revisa `validar` e integra el PR. El permiso Contents no permite abrir el PR automáticamente; por eso se ofrece el enlace. Mantén abierta la pestaña del generador.
6. El generador comprueba que el lote exacto esté en `main` y en `data/LOTE.json` de Pages. Pages suele tardar **1–2 minutos** después de integrar el PR. Hay comprobaciones automáticas y el botón **Comprobar publicación** para continuar si tarda más.
7. Las descargas solo se habilitan tras esa confirmación. Cancelar, un error de API, un lote diferente o una publicación pendiente no entrega certificados. Cancelar no borra la rama ni el PR ya creados.

El PDF de E&F continúa usando el `.exe` local mediante su ruta `/exportar-pdf`. No se añadió un servidor. Bolívar conserva su PDF con pdf-lib y PPTX con PptxGenJS. Para Bolívar ahora se pide el nombre del instructor o responsable para completar el campo obligatorio `i`; no se inventa un instructor.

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

Antes de aprobar, probar un lote ficticio en un repositorio de prueba, completar el PR, esperar Pages y comprobar un certificado impreso con cámara física. Probar también Cancelar espera y el PDF de E&F con el `.exe` instalado. Verificar los ajustes pendientes de `AJUSTES_GITHUB.md` antes de usar la publicación real.

## Historial previo

Se detectó que `IA_DE_CERTIFICADOS.html` se añadió en el commit `99e8e76` y se eliminó en `845152f`, anteriores a estos PR. El borrado del archivo actual y `.gitignore` no eliminan esa copia del historial. Estos PR no reescriben el historial ni realizan force-push. Cualquier limpieza de esa copia previa requiere una decisión y un trabajo separados del propietario.
