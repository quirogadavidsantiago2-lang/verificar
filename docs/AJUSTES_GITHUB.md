# Ajustes administrativos de GitHub

## Estado confirmado de main

Está activo y verificado el ruleset **Protección main · E&F**, ID `29081573`, sobre la rama predeterminada `main`:

- Bloquea borrado y force-push.
- Exige el check `validar` de GitHub Actions y una rama actualizada.
- La lista de bypass está vacía: no hay excepción permanente.
- No exige PR para todas las escrituras, para conservar la emisión automática con Contents. Los cambios de código del proyecto se tramitan por Pull Request.

[config/main-ruleset.json](../config/main-ruleset.json) conserva la configuración preparada. Al modificar reglas, comprueba el estado remoto y evita crear rulesets duplicados. No cambies dominios, fuente de Pages o colaboradores como parte de un ajuste de validación.

## Tokens y cuenta

El acceso actual admite tu token existente, incluido uno sin vencimiento, limitado a **verificar** y **verificar-privado**, con **Contents: Read and write**. Se utiliza en memoria y `sessionStorage`; una copia cifrada se conserva automáticamente en este equipo después de entrar correctamente. No se publica en el repositorio. Consulta [Conexión automática](CONEXION.md). No es necesario crear otro token por un límite de duración de la aplicación.

La contraseña anterior se conserva por instrucción del propietario. La migración al repositorio privado no fue una rotación. El requisito de mínimo 14 caracteres corresponde a futuros cifrados, no al acceso actual.

Revisa periódicamente [seguridad de la cuenta](https://github.com/settings/security), [colaboradores](https://github.com/quirogadavidsantiago2-lang/verificar/settings/access), caducidad de tokens y [detección de secretos](https://github.com/quirogadavidsantiago2-lang/verificar/settings/security_analysis). Esas opciones no se dan por cambiadas por esta guía. Comprueba HTTPS y la fuente de publicación en [Pages](https://github.com/quirogadavidsantiago2-lang/verificar/settings/pages).

## Publicación y excepciones

El generador prepara una rama, espera la validación sobre la revisión exacta y comprueba las rutas y contenidos autorizados antes de avanzar main sin force. Los nuevos registros son v2 cifrados; la biblioteca y la carga del generador pertenecen al repositorio privado.

La limpieza autorizada retiró únicamente `0WGM`, `5QQ0`, `755J`, `F6KF`, `JHZJ` y `NBWI`, con respaldo privado. `config/lotes-retirados.json` fija sus contenidos y reserva esos IDs; no utiliza `PERMITIR_EDITAR_LOTES` ni un bypass global. DEMO conserva Rgi.1001 y su señalización de demostración.

Cualquier excepción futura debe tener autorización, alcance concreto y revisión; no se deja un bypass permanente para que una Action pase. La retirada actual no purga el historial público ni autoriza force-push.

Las Actions usan permisos mínimos, SHA completos y caché de Chromium; Dependabot propone actualizaciones que deben revisarse. Para operación y límites consulta [SEGURIDAD.md](SEGURIDAD.md), [PUENTE_GENERADOR.md](PUENTE_GENERADOR.md) y [BIBLIOTECA.md](BIBLIOTECA.md).
