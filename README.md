# Certificados E&F · verificador y generador

Aplicación estática en [GitHub Pages](https://quirogadavidsantiago2-lang.github.io/verificar/). El verificador es público; el generador cifrado y la biblioteca están en el repositorio privado `quirogadavidsantiago2-lang/verificar-privado`.

**Se conserva la misma contraseña por decisión del propietario. No hubo rotación.** El traslado de `generador/carga.eyf` preservó sus bytes y su clave. La contraseña corta y las copias del historial público siguen siendo un riesgo; mover los archivos actuales no elimina ese historial.

## Empezar

1. Cierra las pestañas de versiones anteriores. Puedes reutilizar tu token actual, incluido uno sin vencimiento.
2. Abre el [acceso al generador](https://quirogadavidsantiago2-lang.github.io/verificar/generador/). Es una página pública pequeña, sin las plantillas ni la carga cifrada.
3. Entra con tu contraseña habitual. La conexión se guarda automáticamente cifrada en este equipo. Si aún no existe, pulsa **Configurar conexión una sola vez** e introduce tu mismo fine-grained token, limitado a **verificar** y **verificar-privado**, con **Contents: Read and write**. Un token que ya esté en la sesión se conserva sin volver a pegarlo. Consulta la [guía de conexión](docs/CONEXION.md).
4. El generador abre en **MODO PRUEBA**: la emisión es local, no publica, no consulta la numeración remota ni consume Rgi. La apertura inicial del generador sí necesita acceso a GitHub.
5. Para emitir de verdad, desmarca la prueba y revisa **Producción** en el resumen. Se comprueban la numeración, la validación, la publicación y el archivo privado antes de descargar.

Las pruebas llevan códigos `TEST-XXXX`, sello **PRUEBA SIN VALIDEZ** y nombre `PRUEBA_NO_VALIDA_…`. El verificador no los presenta como certificados válidos.

## Verificación y datos

- Las nuevas emisiones de producción usan **v2**: `data/LOTE.v2.json` contiene los registros cifrados; `data/LOTE.indice.json` contiene códigos y Rgi, sin nombres ni documentos. Cada QR incluye su clave de 32 bytes en `#k=...`. Quien posee ese enlace puede descifrar el certificado; no lo guardes en logs o analítica.
- El formato heredado `{lote,creado,registros:{REG:{n,d,c,h,l,f,i,r?}}}` se conserva para sus enlaces existentes. El documento visible siempre se enmascara, por ejemplo `***123`.
- `DEMO-AAAA` permanece como legado, con banner **DEMOSTRACIÓN**, y reserva `Rgi.1001`.
- `data/anulados.json` agrega anulaciones sin editar lotes anteriores. Si no se puede comprobar ese estado, la página no afirma validez.
- `noindex`, `robots.txt` y retirar un enlace no son controles de acceso. Los archivos heredados y las versiones históricas que fueron públicas no se vuelven privados retroactivamente.

## Estructura

```text
verificar/                         Repositorio público
  .github/workflows/               Validación y pruebas
  .github/dependabot.yml           Propuestas de actualización
  assets/                         Verificador, estilos, logo E&F, bombero y fuentes
  config/                         Reglas, política y manifiestos históricos/retirados
  data/                           DEMO, anulaciones y nuevos lotes v2 con sus índices
  docs/                           Guías de seguridad y operación
  generador/index.html            Acceso público pequeño
  generador/acceso-privado.js      Apertura autenticada de la carga privada
  generador/almacen-privado.js     Transporte de la biblioteca privada
  generador/puente.js              Publicación y numeración
  generador/registros-v2.js        Cifrado individual para QR
  generador/modo-emision.js        Prueba local predeterminada
  generador/                       Módulos públicos de integración, interfaz y cifrado
  scripts/                        Validadores, guardias e integración/cifrado local
  tests/                          Node, Playwright y fixtures ficticias
  vendor/                         QR y jsQR locales con sus licencias
  index.html, 404.html, robots.txt
  package.json, package-lock.json, playwright.config.mjs

verificar-privado/                 Repositorio privado
  generador/carga.eyf              Generador cifrado, misma clave y bytes conservados
  biblioteca/entradas/             Fichas cifradas de búsqueda
  biblioteca/archivos/             Certificados cifrados
  respaldo-pruebas/data/           Copia de los seis lotes de prueba retirados
```

El HTML descifrado, las firmas, los certificados descargados, claves y tokens no se incorporan al repositorio público. `.gitignore` reduce accidentes; no borra archivos previamente versionados.

## Limpieza y numeración

Se retiraron `0WGM`, `5QQ0`, `755J`, `F6KF`, `JHZJ` y `NBWI` con respaldo privado. Sus IDs quedan reservados mediante `config/lotes-retirados.json` y no pueden reintroducirse. DEMO se conserva. La siguiente numeración de producción parte de **Rgi.1002**; la sugerencia remota no arrastra los contadores locales de aquellas pruebas. El ajuste manual conserva su advertencia de repetidos.

## Contraseña, límites y reglas

Los cifrados futuros exigen **al menos 14 caracteres**; se recomienda una frase única de **cuatro o cinco palabras**. Esa política no cambia la contraseña actual conservada. Una futura rotación deberá recifrar también la biblioteca y verificar su recuperación.

La biblioteca utiliza AES-GCM y comprueba tamaño y SHA-256 al descargar. Límites actuales: **8 MiB por emisión** y **450 MiB cifrados**. Eliminar una copia conserva el certificado, sus códigos y Rgi; el historial de Git permanece.

El ruleset **Protección main · E&F**, ID `29081573`, está activo y verificado: bloquea borrado y force-push, exige `validar` de GitHub Actions con rama actualizada y no tiene bypass. No exige PR para toda escritura, para permitir lotes automatizados con el token mínimo; los cambios de código se tramitan por PR.

## Pruebas y documentación

```sh
npm ci
npx playwright install --with-deps chromium
npm test
```

La batería incluye pruebas Node y Playwright. Las pruebas de las plantillas privadas requieren el HTML integrado mediante `GENERADOR_LOCAL` y se omiten cuando no está disponible. Las pruebas usan fixtures y APIs simuladas, sin publicar lotes reales. Cámara física y PDF de E&F con su ejecutable local requieren comprobación en el equipo de uso.

- [Seguridad y límites pendientes](docs/SEGURIDAD.md).
- [Acceso y mantenimiento del generador](docs/PUENTE_GENERADOR.md).
- [Biblioteca, búsqueda y eliminación de copias](docs/BIBLIOTECA.md).
- [Reglas administrativas de GitHub](docs/AJUSTES_GITHUB.md).

Conexión recordada y acceso con solo la clave: [guía de conexión](docs/CONEXION.md).

[Mejoras de experiencia y referencias de investigación](docs/EXPERIENCIA_CLIENTE.md).
