# Prueba presencial de entrega

## PDF E&F

En el generador en línea, **Bavaria, Estándar, Bomberos y Bolívar permiten elegir PowerPoint o PDF**. La descarga PDF se crea en el navegador y se guarda cifrada en la Biblioteca como parte de la misma emisión. No requiere ejecutable, carpetas, PowerPoint instalado ni otro servicio.

El PDF de E&F usa los fondos, firmas y QR del PPTX generado en memoria; no envía el archivo a un conversor externo. Los datos y materiales privados se mantienen en el flujo cifrado existente. Si falta el módulo PDF, se detiene la emisión antes de reservar o publicar un lote.

La revisión local usa tres personas ficticias por plantilla y API simulada. Comprobar en cada equipo de entrega:

1. Elegir una plantilla, seleccionar PDF, confirmar los datos y abrir la descarga cuando termine la publicación.
2. Revisar número de páginas, nombre, **cédula completa**, curso, fecha, Rgi y firmas.
3. Escanear un QR del PDF. Debe abrir el mismo código y enlace protegido que el PPTX. La vista pública sigue mostrando solo los tres últimos dígitos del documento.
4. Abrir la Biblioteca y descargar esa misma copia PDF; debe conservar sus páginas, códigos y contenido. Descargar de nuevo no emite otro lote ni consume otro Rgi.

Los archivos de prueba son locales y sus lotes no existen en producción. No entregar esas pruebas como certificados válidos. La Biblioteca guarda el formato elegido al emitir; no genera automáticamente una segunda copia en el otro formato.

## Cámara del teléfono

El propietario confirmó que la prueba de cámara física funcionó el 17 de diciembre de 2026. El modelo y navegador no quedaron registrados. Repetir esta comprobación al cambiar de dispositivo; las cámaras sintéticas de Playwright no sustituyen la prueba física.

1. Mostrar en el computador un QR de `https://grupo-eyf.pages.dev/?c=DEMO-AAAA`, identificado como **demostración**. No emitir un lote para esta prueba.
2. En el teléfono, abrir `https://grupo-eyf.pages.dev/` por HTTPS en el navegador, pulsar **Escanear QR** y permitir el uso de la cámara.
3. Apuntar al QR del computador y luego probar uno impreso. Mantener visibles sus bordes blancos. Debe aparecer **Certificado de demostración**, código `DEMO-AAAA` y documento parcial; nunca presentarlo como formación real.
4. Repetir con un QR de un certificado real cuya consulta autorice su titular. Usar el QR completo, incluida su clave `#k=…`; no publicar esa clave ni capturas con el enlace completo. Revisar nombre, curso, Rgi y documento parcial.
5. Cancelar el escaneo, cambiar de pestaña y bloquear el teléfono. Comprobar que el indicador de cámara se apague y que se pueda volver a escanear al regresar.
6. Denegar el permiso una vez: la entrada manual debe seguir disponible. Volver a permitir la cámara desde los permisos del sitio. También debe funcionar abrir el enlace completo con la cámara habitual del teléfono.

Registrar modelo de teléfono, navegador, fecha, prueba en pantalla/impresa y resultado. La vista pública no pide un token de GitHub. Si falla, anotar el mensaje exacto; no enviar tokens, cédulas ni claves del QR en el reporte.
