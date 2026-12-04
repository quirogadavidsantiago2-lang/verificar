# Verificación de certificados · E&F Grupo Empresarial

Sitio estático (GitHub Pages, sin servidor ni costos) que verifica certificados al escanear su código QR. El QR apunta a `…/?c=XXXX-YYYY`; la página consulta el lote `XXXX` y muestra el registro `YYYY`.

## Cómo funciona

1. `index.html` lee el parámetro `c` (formato `XXXX-YYYY`: lote, guion, registro).
2. Descarga `data/XXXX.json` y busca el registro `YYYY`.
3. Si existe, muestra el certificado (con el documento **enmascarado**, ej. `***123`). Si no, muestra un mensaje claro.
4. También se puede abrir la cámara desde la página (botón *Escanear código QR*) o escribir el código a mano.

## Estructura

```
index.html                  Página de verificación
404.html                    Página de error amable
robots.txt                  Pide a los buscadores no rastrear data/
assets/style.css            Estilos (rojo #d71920, azul #0b2a4a)
assets/app.js               Lógica: lectura del código, consulta, escáner QR
assets/logo-eyf.png         Logo E&F
generador/                 Acceso cifrado, emisión y biblioteca protegida
data/<LOTE>.json            Un archivo por lote (lo sube el generador externo)
scripts/validate-data.mjs   Validador del formato de data/*.json
.github/workflows/          Action que corre el validador en cada push
```

## Formato de un lote (no cambiar)

```json
{
  "lote": "XXXX",
  "creado": "2026-12-02T15:30:00Z",
  "registros": {
    "YYYY": {
      "n": "Nombre", "d": "***123", "c": "Curso", "h": "40",
      "l": "Lugar", "f": "2026-12-01", "i": "Instructor", "r": "Rgi.1001"
    }
  }
}
```

`r` es opcional. `d` **siempre** va enmascarado: nunca subas cédulas completas. Lote y registro son de **4 letras MAYÚSCULAS o números** cada uno (ej. `F6KF` y `BM75`). Quien verifica puede escribir el código en minúsculas y con o sin guion; la página lo normaliza.

## Cómo agregar un lote

1. El generador prepara `data/<LOTE>.json` en una rama nueva, espera la validación y publica automáticamente el lote nuevo. También puedes subir el lote a mano: *Add file → Upload files → Create a new branch*. El nombre del archivo debe ser igual al campo `"lote"`. No borres ni edites lotes anteriores.
2. En cuanto entra el push, la Action **Validar lotes** revisa todos los archivos. Si algo está mal, falla con un mensaje por archivo y registro (✗ rojo en el commit).
3. GitHub Pages publica el cambio en uno o dos minutos. Prueba abriendo `…/?c=<LOTE>-<REGISTRO>`.

La Action avisa del error, pero **no detiene** la publicación de Pages. Si quieres bloquearla, activa *Settings → Branches → Require status checks* con "validar".

Validar en tu computador: `node scripts/validate-data.mjs data` (Node 18 o superior).

## Cómo cambiar el dominio

1. En el repo: *Settings → Pages → Custom domain*, escribe el dominio y guarda. (Si publicas desde una rama, GitHub crea el archivo `CNAME`.)
2. En tu proveedor de DNS: un registro `CNAME` hacia `<usuario>.github.io` (subdominio) o los registros `A` que indica la documentación de GitHub Pages (dominio raíz).
3. Cuando el certificado esté listo, activa **Enforce HTTPS** (la cámara solo funciona con HTTPS).
4. Actualiza la URL base en el **generador de QR**. El sitio no tiene el dominio escrito en el código: usa rutas relativas.
5. **Los QR ya impresos apuntan al dominio anterior.** Prueba uno antiguo después del cambio; si no redirige, mantén el dominio viejo activo.
6. Con dominio propio en la raíz, `robots.txt` funciona completo. Si renombras el repo, cambia `BASE` en `404.html`.

## Blindaje

**Lo que el repositorio hace solo** (Action *Validar lotes*, se ve como ✓/✗ en cada commit):
- Rechaza JSON inválido, campos faltantes, documentos sin enmascarar y **números de registro repetidos**.
- **Los lotes publicados son inmutables:** editar o borrar un `data/*.json` existente hace fallar la Action. Solo se agregan lotes nuevos. Para una corrección autorizada, un administrador crea la variable `PERMITIR_EDITAR_LOTES` = `1` (*Settings → Secrets and variables → Actions → Variables*), hace el cambio y la borra.
- `.gitignore` impide subir por accidente el generador sin cifrar, certificados (`.pptx`, `.docx`, `.xlsx`), claves o tokens.
- La página usa Content-Security-Policy y escribe los datos como texto (no HTML).

**Lo que debes activar tú en GitHub** (la Action detecta, pero no puede impedir; los nombres de los menús pueden variar un poco):
1. Cuenta con verificación en dos pasos (idealmente passkey): *github.com/settings/security*.
2. *Settings → Rules → Rulesets → New branch ruleset* sobre `main`: **Restrict deletions** y **Block force pushes**. Para bloqueo total, agrega **Require status checks** con `validar` (obliga a trabajar con Pull Requests).
3. Para que el generador publique, usa un **fine-grained token** solo para este repo, permiso *Contents: Read and write*, que **venza en 90 días o menos**. Nunca lo pegues en archivos, chats ni capturas.
4. *Settings → Code security*: activa *Secret scanning* y *Push protection*.
5. *Settings → Pages → Enforce HTTPS*.
6. Sin colaboradores que no necesites.

**Lote DEMO conservado:** `data/DEMO.json` responde "Certificado válido" para `DEMO-AAAA` y reserva `Rgi.1001`. No se edita ni se borra sin autorización expresa del propietario. Si autoriza eliminarlo, deberá activar temporalmente `PERMITIR_EDITAR_LOTES=1`, hacer el cambio por Pull Request y quitar la variable inmediatamente después.

## Generador de certificados (opcional, cifrado)

El generador contiene las plantillas y **las firmas** del instructor y del gerente: no lo publiques en abierto. Si quieres tenerlo en línea:
1. Genera la versión cifrada: `node scripts/encriptar-generador.mjs IA_DE_CERTIFICADOS_profesional.html generador/index.html` (te pide la clave; mínimo 7 caracteres).
2. Sube solo `generador/index.html`. Quedará en `…/generador/` y pide la clave en el navegador.
3. La clave es la única protección: usa una frase larga y única, y no la compartas por chat. Si la pierdes, vuelve a cifrar con otra.
4. El PDF de las plantillas E&F necesita el `.exe` local; en línea sirven PowerPoint y el PDF de Bolívar.
5. El puente consulta los lotes de `main` para sugerir el siguiente Rgi y comprobar su unicidad. Conserva también el aviso de números ya usados en el navegador. Las descargas esperan a que la revisión validada esté publicada y el lote exacto aparezca en Pages.

El código público del puente no contiene las plantillas ni las firmas. Consulta [PUENTE_GENERADOR.md](PUENTE_GENERADOR.md) para actualizar la copia local, probar con una API simulada y cifrar el generador con una clave que solo escribes tú.

Las nuevas emisiones guardan también una copia cifrada del archivo en la **Biblioteca**, con búsqueda y recuperación desde otro computador. El Rgi continúa automáticamente desde el último publicado. Consulta [BIBLIOTECA.md](BIBLIOTECA.md) para uso, recuperación y límites.

## Privacidad

- `<meta name="robots" content="noindex">` en las páginas y `robots.txt` para `data/`.
- Los archivos de `data/` son públicos para quien conozca el nombre del lote: por eso el documento va enmascarado.
- `robots.txt` solo lo leen los buscadores si está en la **raíz del dominio**. En `usuario.github.io/verificar/` no se lee; ahí protege solo el `noindex` de las páginas.

## Probar en local

```
python3 -m http.server 8000
```
Abre `http://localhost:8000/?c=XXXX-YYYY` con un lote real (la cámara funciona en `localhost`).
