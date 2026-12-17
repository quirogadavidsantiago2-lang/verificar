# Prueba presencial de entrega

## PDF E&F

En el generador en línea, emitir Bavaria, Estándar y Bomberos en **PowerPoint**. Convertir la descarga con la aplicación local de E&F y Microsoft PowerPoint de escritorio instalado y activado. Bolívar admite PDF directamente en el navegador.

El conversor local escucha exclusivamente en `http://127.0.0.1:43927/`. No se implementa un conversor en Cloudflare ni se envían documentos a otro proveedor. La selección de PDF E&F fuera del ejecutable se detiene antes de reservar o publicar un lote.

El 17 de diciembre de 2026 se convirtió cada una de las tres plantillas con tres personas ficticias mediante el ejecutable original. Comprobar en cada equipo de entrega:

1. Abrir un PowerPoint ya emitido en el conversor local; convertir y abrir la descarga PDF.
2. Revisar número de páginas, nombre, **cédula completa**, curso, fecha, Rgi y firmas.
3. Escanear un QR del PDF. Debe abrir el mismo código y enlace protegido que el PPTX. La vista pública sigue mostrando solo los tres últimos dígitos del documento.
4. Confirmar que la conversión no cree otro lote ni consuma otro Rgi. No es una nueva emisión.

Los archivos de prueba son locales y sus lotes no existen en producción. No entregar esas pruebas como certificados válidos. La conversión posterior no agrega automáticamente el PDF a la Biblioteca: esta conserva el PPTX originalmente emitido.

## Cámara del teléfono

La cámara física requiere una prueba presencial; las cámaras sintéticas de Playwright no la sustituyen.

1. Mostrar en el computador un QR de `https://grupo-eyf.pages.dev/?c=DEMO-AAAA`, identificado como **demostración**. No emitir un lote para esta prueba.
2. En el teléfono, abrir `https://grupo-eyf.pages.dev/` por HTTPS en el navegador, pulsar **Escanear QR** y permitir el uso de la cámara.
3. Apuntar al QR del computador y luego probar uno impreso. Mantener visibles sus bordes blancos. Debe aparecer **Certificado de demostración**, código `DEMO-AAAA` y documento parcial; nunca presentarlo como formación real.
4. Repetir con un QR de un certificado real cuya consulta autorice su titular. Usar el QR completo, incluida su clave `#k=…`; no publicar esa clave ni capturas con el enlace completo. Revisar nombre, curso, Rgi y documento parcial.
5. Cancelar el escaneo, cambiar de pestaña y bloquear el teléfono. Comprobar que el indicador de cámara se apague y que se pueda volver a escanear al regresar.
6. Denegar el permiso una vez: la entrada manual debe seguir disponible. Volver a permitir la cámara desde los permisos del sitio. También debe funcionar abrir el enlace completo con la cámara habitual del teléfono.

Registrar modelo de teléfono, navegador, fecha, prueba en pantalla/impresa y resultado. La vista pública no pide un token de GitHub. Si falla, anotar el mensaje exacto; no enviar tokens, cédulas ni claves del QR en el reporte.
