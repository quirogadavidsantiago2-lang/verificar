# Respaldo y prueba de restauración

El propietario debe conservar una copia independiente de los dos repositorios: `verificar` y `verificar-privado`. Esta entrega prueba una restauración completa con repositorios Git sintéticos en una carpeta temporal; no copia ni descifra la biblioteca real. Un respaldo real y su almacenamiento externo siguen a cargo del propietario.

## Obtener y guardar la copia

Desde un equipo autorizado, con Git ya autenticado mediante su gestor de credenciales, clonar ambos repositorios en directorios nuevos:

```powershell
git clone --mirror https://github.com/quirogadavidsantiago2-lang/verificar.git C:\RespaldosEyF\fecha\verificar.git
git clone --mirror https://github.com/quirogadavidsantiago2-lang/verificar-privado.git C:\RespaldosEyF\fecha\verificar-privado.git
git -C C:\RespaldosEyF\fecha\verificar.git fsck --full
git -C C:\RespaldosEyF\fecha\verificar-privado.git fsck --full
```

`fecha` representa una carpeta nueva para cada copia. No introducir tokens en las URLs, archivos de comandos ni capturas. No usar `push --mirror`: estos pasos solo crean una copia local, sin cambiar GitHub. Los mirrors conservan las referencias y el historial disponibles, incluidas ramas pendientes.

Guardar ambos mirrors y el manifiesto en un archivo cifrado, en un dispositivo o cuenta de respaldo independiente con acceso restringido. Usar una frase aleatoria de cuatro o cinco palabras y al menos 14 caracteres para **el archivo de respaldo**. Esta contraseña no cambia la clave actual del generador. Guardar la frase de recuperación en el gestor de contraseñas del propietario, separada del respaldo. Evitar enlaces públicos.

## Restaurar sin tocar producción

Crear copias de trabajo nuevas desde los mirrors, sin depender de archivos enlazados al original:

```powershell
git -c core.autocrlf=false clone --no-hardlinks C:\RespaldosEyF\fecha\verificar.git C:\RevisionEyF\fecha\publico
git -c core.autocrlf=false clone --no-hardlinks C:\RespaldosEyF\fecha\verificar-privado.git C:\RevisionEyF\fecha\privado
```

Mantener la misma configuración de finales de línea en todas las restauraciones para comparar bytes sin conversiones automáticas. Usar la revisión aprobada del código para crear una vez el manifiesto de referencia a partir de las copias limpias. El manifiesto debe quedar fuera de ambos repositorios:

```powershell
node scripts/verificar-respaldo.mjs --crear-manifiesto C:\RevisionEyF\fecha\publico C:\RevisionEyF\fecha\privado C:\RespaldosEyF\fecha\manifest.json
```

Después de transportar o recuperar el respaldo, restaurar nuevamente en directorios nuevos y comparar con ese mismo manifiesto:

```powershell
node scripts/verificar-respaldo.mjs C:\RevisionEyF\otra-fecha\publico C:\RevisionEyF\otra-fecha\privado C:\RespaldosEyF\fecha\manifest.json
```

El comando rechaza archivos faltantes, añadidos o con bytes diferentes; un manifiesto existente no se sobrescribe. El manifiesto enumera rutas relativas, tamaños y huellas SHA-256: no incluye nombres de participantes, contenido de certificados, contraseñas ni tokens. También debe custodiarse separado de la copia que permite verificar. SHA-256 detecta diferencias respecto a esa referencia; no autentica un manifiesto que un atacante haya sustituido junto al respaldo.

## Alcance y límites de la comprobación

- Valida JSON público, parejas `.v2.json`/`.indice.json`, unicidad de Rgi y ausencia de IDs de prueba retirados en datos activos.
- Comprueba la estructura cifrada del generador privado y las parejas de entradas/archivos de la biblioteca, sus límites y todos los bytes contra el manifiesto.
- Rechaza enlaces simbólicos y material privado colocado en el árbol público. No lee `.git` ni descifra certificados.
- Los antiguos datos de prueba conservados en `respaldo-pruebas/` privado son archivo histórico; no deben reaparecer en `data/` ni en `biblioteca/` activa.
- No demuestra que se recuerde la contraseña ni que un sobre cifrado sea autenticable. El propietario debe probar aparte, localmente, la apertura de una copia autorizada con su clave, sin compartirla.
- La comprobación se aplica a las copias de trabajo restauradas de `main`. `git fsck --full` revisa la integridad del mirror; cualquier recuperación de otra rama requiere materializarla por separado y revisar su estado antes de publicar. Un borrador con CI fallido no se convierte en producción por restaurarlo.

La prueba automatizada reproducible es `node --test tests/backup-validation.test.mjs`. Solo utiliza fixtures en TEMP, clona mirrors locales y no contacta GitHub.
