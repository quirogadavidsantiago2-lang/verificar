# Vigilancia automática de producción

El workflow `Vigilar producción pública` está preparado para ejecutarse cada seis horas, a los 17 minutos de las horas UTC 00, 06, 12 y 18. También admite ejecución manual desde Actions. No se ejecuta por cada commit ni emite certificados. GitHub programa estas ejecuciones en la rama predeterminada; puede retrasarlas o desactivarlas por inactividad del repositorio. El propietario debe revisar su funcionamiento: no sustituye un servicio de disponibilidad con garantía.

## Qué comprueba

- Disponibilidad HTTP del verificador y el acceso al generador en Cloudflare Pages y GitHub Pages, sin seguir redirecciones.
- Forma del lote `DEMO`, formato del registro de anulaciones y correspondencia de sus códigos con registros existentes.
- Una única lectura del árbol público de `main` en la API de GitHub para enumerar los datos. Las dos sedes deben servir los bytes que corresponden a esas huellas Git.
- Parejas v2 completas, esquema de payload e índice mediante `EyfRecordsV2.validatePublic`, Rgi únicos entre lotes y ausencia de identificadores de prueba retirados.
- Tiempos agotados, JSON ilegible, datos incompletos y diferencias de contenido. Una publicación recién fusionada puede generar una diferencia temporal mientras se propaga; revisar el despliegue antes de concluir que hay corrupción.

El CLI que utiliza Actions concede una ventana de propagación: hace hasta **tres comprobaciones completas**, con **30 segundos de espera** entre intentos fallidos. Cada intento vuelve a leer el árbol actual de `main` y las respuestas de ambas sedes; no reutiliza datos anteriores para dar por correcta una publicación. Si se recupera, no genera un aviso. Si falla al final, se informa únicamente el resultado más reciente.

El presupuesto total de esa comprobación es de **110 segundos**, incluidas las esperas: se cancelan las peticiones pendientes al agotarlo. No hay bucles infinitos. La cola de GitHub y la preparación del runner quedan fuera de ese tiempo. La función unitaria `verificarProduccion` conserva una sola comprobación para las pruebas; `vigilarConReintentos` permite simular las esperas sin dormir 30 segundos en cada prueba.

El monitor no abre `verificar-privado`, no descifra certificados, no usa la clave del generador ni su token de publicación. La única credencial que puede utilizar es el `GITHUB_TOKEN` efímero del propio workflow. Se envía únicamente a la API de GitHub; nunca a los sitios públicos. Los informes y avisos contienen sitios, rutas controladas y códigos de error, sin respuestas HTTP, nombres, documentos, claves QR ni tokens.

## Encabezados de Cloudflare

**Estado comprobado el 17 de diciembre de 2026:** el nuevo build está publicado y `EXPECT_CLOUDFLARE_HEADERS=true` está activado. La [ejecución manual](https://github.com/quirogadavidsantiago2-lang/verificar/actions/runs/50128374755) terminó correctamente. Las siguientes instrucciones sirven para instalaciones nuevas o recuperación.

La variable de Actions **`EXPECT_CLOUDFLARE_HEADERS` permanece en `false` por defecto** hasta que el propietario cambie el build de Cloudflare al artefacto aprobado y confirme que `_headers` se está aplicando. No activar esta exigencia por el mero hecho de haber integrado el código.

Después de verificar un despliegue nuevo, el propietario puede establecer esa variable de repositorio en `true`. El monitor exigirá encabezados de CSP, protección de tipo MIME, referrer y permisos en Cloudflare, incluida la política de reporte del generador. No exige estos encabezados a GitHub Pages: ese alojamiento no aplica el archivo `_headers` de Cloudflare.

La activación es manual en **Settings → Secrets and variables → Actions → Variables**, creando o actualizando `EXPECT_CLOUDFLARE_HEADERS` con el valor literal `true`. Hasta que el propietario compruebe los encabezados del build nuevo, conservar `false` o dejar la variable sin definir.

## Un único aviso de incidente

El trabajo de comprobación tiene solo `contents: read`. Si falla, un trabajo separado dispone de `contents: read` para leer el script y `issues: write` para mantener un aviso dentro de este mismo repositorio. No se envían mensajes a otros destinos ni se solicitan credenciales permanentes.

El aviso del bot usa el marcador fijo `<!-- eyf-production-monitor:v1 -->`. Un fallo idéntico no crea ni modifica otro aviso. Si cambia el diagnóstico se actualiza ese mismo issue; si estaba cerrado y vuelve a fallar, se reabre. Las ejecuciones se serializan para evitar duplicados concurrentes. Los issues de usuarios no se reutilizan por contener el mismo marcador.

Una ejecución correcta no cierra automáticamente el aviso: el responsable debe comprobar la recuperación y cerrarlo. Su historial y los resultados de Actions permiten revisar la evolución. Si el trabajo falla antes de obtener un informe, el aviso solo comunica un fallo interno genérico; nunca adjunta logs o credenciales.

## Prueba local y ejecución manual

Las pruebas automatizadas no usan la red ni crean issues:

```powershell
node --test tests/production-monitor.test.mjs
```

Una comprobación manual pública, sin publicación de avisos, puede guardar su informe fuera del árbol de la aplicación:

```powershell
node scripts/verificar-produccion.mjs --output C:\RevisionEyF\vigilancia.json
```

La carpeta de salida debe existir y estar fuera del checkout de la aplicación. Se comprueba su ubicación real, incluso si el padre es un enlace de directorio; se rechazan rutas interiores y archivos de salida existentes, sin sobrescribirlos. El `RUNNER_TEMP` del workflow está separado del checkout y cumple esta condición. Un resultado incorrecto devuelve código 1. No ejecutar `--issue` desde el equipo del operador: está reservado al trabajo de Actions con permisos limitados. La incorporación de estos archivos no confirma que una ejecución programada real haya ocurrido; revisar la primera ejecución desde Actions después de integrar el PR.

Esta entrega valida el monitor con mocks: no dispara el workflow, no publica issues y no modifica datos de producción ni ajustes administrativos.
