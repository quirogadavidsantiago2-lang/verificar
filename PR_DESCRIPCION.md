# Blindaje del verificador

Aplica `verificar-blindaje.patch` y añade pruebas reproducibles y correcciones detectadas al revisar el parche. Incluye `.github`, `.gitignore`, diseño adaptable, entrada de código con o sin guion, cámara QR, CSP, validación de lotes y herramienta de cifrado local del generador.

La revisión limita el documento a `***` y un máximo de tres dígitos, rechaza respuestas que puedan exponer un documento, detecta Rgi duplicados aunque cambien mayúsculas o ceros iniciales, cancela cámaras que llegan tarde y descarta consultas antiguas al navegar. El guardián de lotes falla si Git no puede comparar las referencias y rechaza también cambios de tipo.

`data/` permanece idéntico a `main`, incluido DEMO. El generador, sus plantillas y firmas no forman parte de este PR. El logo del parche sigue siendo un marcador de posición.

## Pruebas ejecutadas

- `node scripts/validate-data.mjs data`: válido, sin avisos.
- `npm test`: 10 pruebas Node y 18 pruebas Playwright aprobadas.
- Tres personas ficticias en una carpeta temporal; máscaras, JSON y Rgi inválidos rechazados.
- Git temporal: acepta adiciones; bloquea edición, borrado, cambio de tipo y referencias inválidas.
- Navegador: consulta, normalización, errores, sin conexión/reintento, historial, respuesta tardía, XSS como texto y vista móvil.
- Escáner: QR generado con una cámara sintética (`canvas.captureStream`) y decodificación real mediante jsQR con SRI; permiso denegado, cámara ausente y cierre de tracks al cancelar, ocultar la pestaña o recibir un stream tardío.
- No se escribieron lotes en producción. No se dispone de una cámara física para la comprobación manual.

Reproducir con Node 20 o superior:

```sh
npm ci
npx playwright install --with-deps chromium
npm test
```

En Windows, `SH_EXECUTABLE` puede apuntar al `sh.exe` de Git Bash para ejecutar también la prueba de inmutabilidad. La Action la ejecuta en Ubuntu.

## Antes de aprobar

- Revisar el check `validar` de la Action.
- Probar un QR impreso con cámara real en Android/iPhone: permiso, enfoque, Cancelar y volver tras ocultar la pestaña.
- Comprobar el logo y textos institucionales.
- Aplicar y verificar los ajustes detallados en `AJUSTES_GITHUB.md`. Se incluye un ruleset importable; no se afirma que esté activado.
- Confirmar que DEMO sigue siendo válido y se conserva por decisión del propietario.

La vista y los flujos del generador se tratarán en un PR separado, después de aprobar su propuesta visual. La publicación del lote será por rama y PR, esperando su integración y confirmación en Pages antes de permitir las descargas.
