# Ajustes de GitHub pendientes de aplicación

El PR no modifica `main` ni ningún lote publicado. La integración de GitHub permite crear el PR, pero no ofrece operaciones administrativas de configuración. En esta sesión `git` no tiene una credencial de push y `gh auth status` indica que no hay sesión iniciada. El control del navegador se detuvo al no poder verificar la URL de Chrome. Por ello estos ajustes no se presentan como activados.

Se incluye `scripts/activar-ajustes-github.ps1` para aplicar las protecciones con GitHub CLI: si hace falta, abre el inicio de sesión oficial para que el propietario lo complete personalmente. Después crea el ruleset de forma aditiva, habilita Secret scanning y Push protection y exige HTTPS, comprobando las respuestas de GitHub. No cambia los lotes, la fuente de Pages, los dominios ni los colaboradores. No se ejecutó contra GitHub sin una sesión administrativa.

```powershell
.\scripts\activar-ajustes-github.ps1
```

## Proteger main

En [Settings → Rules → Rulesets](https://github.com/quirogadavidsantiago2-lang/verificar/settings/rules), importar `config/main-ruleset.json` y comprobar que esté **Active**. Incluye `main`, **Restrict deletions**, **Block force pushes** y **Require status checks to pass** con `validar`, exigiendo una rama actualizada. No tiene actores de bypass. Esperar a que este PR tenga el check verde antes de importarlo.

Alternativa con GitHub CLI ya autenticado y permiso Administration: write:

```sh
gh api --method POST repos/quirogadavidsantiago2-lang/verificar/rulesets --input config/main-ruleset.json
gh api repos/quirogadavidsantiago2-lang/verificar/rulesets
```

## Secretos, HTTPS y cuenta

1. En [Settings → Code security](https://github.com/quirogadavidsantiago2-lang/verificar/settings/security_analysis), activar **Secret scanning** y **Push protection**. Comprobar que ambos figuren como habilitados.
2. En [Settings → Pages](https://github.com/quirogadavidsantiago2-lang/verificar/settings/pages), conservar la fuente actual del sitio y activar **Enforce HTTPS** si aparece disponible. Abrir la URL HTTPS y probar la cámara desde un teléfono.
3. El propietario comprueba [la seguridad de su cuenta](https://github.com/settings/security): verificación en dos pasos o passkey. Esta configuración y cualquier clave quedan bajo su control.
4. En [Collaborators](https://github.com/quirogadavidsantiago2-lang/verificar/settings/access), revisar los accesos. Este PR no elimina colaboradores.

## Publicación desde el generador

El flujo automático autorizado utiliza un token con **Contents: Read and write**: crea el lote en una rama, espera `validar` sobre la revisión exacta, permite únicamente el archivo nuevo y avanza main sin force. Las reglas de estado obligatorio siguen aplicándose. Si se añade una regla que exige PR para toda actualización, la emisión automática quedará bloqueada: no se añade ningún bypass. Los cambios del código continúan mediante Pull Request. Consulta `PUENTE_GENERADOR.md`.

El usuario introduce el token solamente en la aplicación, nunca en un archivo ni en el chat; la duración recomendada es de 90 días o menos y el alcance es solo este repositorio.

## DEMO

Se conserva `data/DEMO.json`, que responde como válido para `DEMO-AAAA` y reserva `Rgi.1001`. Su eliminación requiere autorización expresa. Solo entonces se habilita temporalmente `PERMITIR_EDITAR_LOTES=1`, se hace el cambio mediante PR y se elimina la variable tras completarlo.

Referencias: [reglas disponibles](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets), [crear e importar rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository), [Push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection).
