# Acceso y mantenimiento del generador

El generador cifrado está en `quirogadavidsantiago2-lang/verificar-privado`, ruta `generador/carga.eyf`. Se trasladó preservando bytes y contraseña, por decisión del propietario. No se recifró con una clave nueva.

## Abrir y emitir

1. Abre el generador actualizado con tu clave habitual y tu conexión actual.
2. Abre `/generador/` del sitio público. Su entrada pequeña solicita un fine-grained token limitado a **verificar** y **verificar-privado**, con **Contents: Read and write**, y tu contraseña habitual.
3. La conexión se conserva automáticamente cifrada en este equipo; el token activo utiliza memoria y `sessionStorage`. En las siguientes visitas basta tu clave. La carga privada se abre en memoria; no contiene el token ni incorpora la contraseña. Consulta [Conexión automática](CONEXION.md).
4. La aplicación oficial abre en **Producción**, sin panel de prueba. Abrir la carga privada y emitir requiere acceso a GitHub.
5. Revisa los datos y confirma **Producción** en el resumen. El Rgi remoto es la autoridad y el ajuste manual conserva su advertencia. Las pruebas automatizadas usan API simulada y datos temporales.

En producción se validan los datos, se crea una rama para los registros v2 y su índice, se guarda el archivo y su ficha cifrados en el repositorio privado y se espera el check y la publicación exacta antes de entregar la descarga. Un fallo mantiene bloqueada la entrega. Los cambios de código siguen pasando por Pull Request.

La URL base del verificador está en `CONFIG.baseURL`. Las nuevas emisiones usan v2 y llevan su clave de registro en el fragmento del QR. No publiques una copia de los mismos datos en claro ni incluyas enlaces completos con clave en logs.

## Integrar una copia local privada

Desde la raíz del repositorio:

```sh
node scripts/integrar-generador.mjs "RUTA_PRIVADA/IA_DE_CERTIFICADOS_profesional.html" "RUTA_PRIVADA/IA_DE_CERTIFICADOS_profesional_puente.html"
```

La salida debe ser nueva y quedar fuera del repositorio público. El HTML original y el integrado contienen plantillas y firmas privadas; no se suben descifrados. El integrador se detiene si no reconoce la versión compatible.

## Cifrados futuros

```sh
node scripts/encriptar-generador.mjs "RUTA_PRIVADA/IA_DE_CERTIFICADOS_profesional_puente.html" "RUTA_PRIVADA/generador-nuevo.eyf"
```

La salida `.eyf` queda fuera del repositorio público. El cifrador exige al menos 14 caracteres y recomienda una frase única de cuatro o cinco palabras, introducida en la entrada local del programa. No pases claves por argumentos, archivos o chat. La contraseña actual conservada no fue cambiada por ese requisito nuevo.

Comprueba la recuperación antes de sustituir una carga privada. Una futura rotación también deberá recifrar la biblioteca; no basta con cambiar la clave del generador. No publiques la carga cifrada en `generador/index.html`: esa ruta corresponde al acceso público pequeño.

## Comprobaciones

```sh
npm ci
npx playwright install --with-deps chromium
npm test
```

Para pruebas con las plantillas privadas:

```powershell
$env:GENERADOR_LOCAL = 'RUTA_PRIVADA\IA_DE_CERTIFICADOS_profesional_puente.html'
npm test
```

Las pruebas usan fixtures y APIs simuladas; no publican emisiones reales. Las pruebas opcionales de plantillas y QR v2 requieren ese HTML privado. Las cuatro plantillas permiten PDF y PPTX en el navegador, sin ejecutable ni PowerPoint instalado. El formato elegido se guarda cifrado en la Biblioteca y su descarga espera la publicación comprobada. La prueba física de cámara fue confirmada por el propietario; repetir al cambiar de dispositivo.

Los QR locales se generan con qrcode-generator MIT y el verificador distribuye jsQR con su licencia. No se cambian las plantillas ni firmas para marcar las pruebas: el sello queda dentro de su recuadro QR.

Los certificados nuevos usan QR con módulos azul oscuro, localizadores rojos redondeados y un emblema EF con «Grupo Empresarial» y doble marco en el centro. Cada QR conserva su enlace único; el estilo no sustituye ni modifica el lote o su clave. Se mantiene la corrección H y el margen blanco. Los certificados ya emitidos conservan su imagen QR original.

Consulta [BIBLIOTECA.md](BIBLIOTECA.md), [SEGURIDAD.md](SEGURIDAD.md) y [AJUSTES_GITHUB.md](AJUSTES_GITHUB.md). El historial público previo no fue purgado ni reescrito.

Conexión recordada y acceso con solo la clave: [guía de conexión](CONEXION.md).
