# Biblioteca privada de certificados

Las fichas y archivos cifrados están en `quirogadavidsantiago2-lang/verificar-privado`, bajo `biblioteca/entradas/` y `biblioteca/archivos/`. La migración conserva la contraseña actual; no hubo rotación.

## Acceso y emisiones

Abre el acceso público pequeño `/generador/` con tu misma contraseña. La conexión se conserva automáticamente cifrada en ese navegador. Si el equipo aún no está conectado, pulsa **Configurar conexión una sola vez** y usa tu token actual, limitado a **verificar** y **verificar-privado**, con **Contents: Read and write**. Si el token ya estaba en la sesión, se migra sin volver a pegarlo.

La aplicación oficial abre directamente en **Producción**, sin panel de prueba. Revisa los datos y confirma la emisión; el archivo se entrega después de guardar la copia privada y confirmar la publicación. El siguiente Rgi se calcula desde los lotes del repositorio y el ajuste manual conserva su aviso.

Los registros reales nuevos se publican como v2 cifrados y sus claves viajan en los QR. El archivo y su ficha se guardan cifrados en el repositorio privado. La descarga espera la validación y la publicación exacta; si falla, no se entrega como si la emisión estuviera confirmada.

## Buscar y recuperar

Pulsa **Biblioteca**. Busca por persona, curso, fecha, lote, código o Rgi y filtra el estado. El contador muestra las emisiones y certificados visibles; cada tarjeta identifica su archivo.

Al desplegar **Ver N certificados**, aparecen nombres, documentos enmascarados, Rgi y códigos individuales. **Copiar código** copia únicamente LOTE-REG; si el navegador lo impide, ofrece copia manual. En publicaciones v2, usa el enlace **Abrir verificación** o el QR original para conservar también la clave: el código escrito por sí solo no descifra el registro.

Las emisiones pendientes permiten retomar su publicación con los mismos códigos y Rgi; todavía no ofrecen el enlace de verificación. Si la copia alcanzó el repositorio privado, puede recuperarse desde otro equipo. Un borrador que no llegó a GitHub solo existe cifrado en su navegador de origen.

## Eliminar una copia

En una emisión publicada, **Eliminar → Eliminar copia** retira su archivo y ficha de la biblioteca privada tras confirmar la operación. No elimina los registros de verificación, no libera códigos o Rgi y no anula el certificado. Una anulación se tramita en su registro independiente.

Git conserva versiones anteriores: eliminar la copia actual no purga el historial ni garantiza reducir el tamaño total. Los seis lotes de prueba retirados tienen respaldo en `respaldo-pruebas/data/`; sus IDs no pueden reutilizarse.

## Límites y mantenimiento

- AES-GCM protege ficha y archivo; antes de descargar se comprueban tamaño y SHA-256.
- Límites actuales: **8 MiB por emisión** y **450 MiB cifrados**. No se activa un servicio de pago al alcanzar el límite.
- Los borradores de IndexedDB contienen sobres cifrados. Bloquear recarga el acceso protegido; el token puede borrarse desde la sesión.
- La misma contraseña anterior sigue vigente. El mínimo de 14 caracteres y la frase recomendada de cuatro o cinco palabras corresponden a futuros cifrados. Una clave corta y las copias históricas públicas siguen siendo un riesgo.
- Las cuatro plantillas generan PDF o PowerPoint desde la página. Se archiva cifrado el formato elegido al emitir; no se necesita una conversión local posterior.
- Un archivo que nunca se guardó aquí no puede reconstruirse solo desde los registros de verificación.

Las pruebas de plantillas privadas se omiten sin `GENERADOR_LOCAL`; las demás usan fixtures públicas y transporte simulado. Nunca subas HTML descifrado, firmas, archivos personales, tokens o claves como artefactos de pruebas.

Consulta [PUENTE_GENERADOR.md](PUENTE_GENERADOR.md), [SEGURIDAD.md](SEGURIDAD.md) y [AJUSTES_GITHUB.md](AJUSTES_GITHUB.md).

Conexión recordada y acceso con solo la clave: [guía de conexión](CONEXION.md).
