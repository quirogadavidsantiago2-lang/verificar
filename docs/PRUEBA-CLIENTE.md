# Prueba presencial de entrega

## PDF E&F

En el generador en línea, **Bavaria, Estándar, Bomberos y Bolívar permiten elegir PowerPoint o PDF**. La descarga PDF se crea en el navegador y se guarda cifrada en la Biblioteca como parte de la misma emisión. No requiere ejecutable, carpetas, PowerPoint instalado ni otro servicio.

El PDF de E&F usa los fondos, firmas y QR del PPTX generado en memoria; no envía el archivo a un conversor externo. Los datos y materiales privados se mantienen en el flujo cifrado existente. Si falta el módulo PDF, se detiene la emisión antes de reservar o publicar un lote.

La revisión local incluye lotes de tres y diez personas ficticias por plantilla, en PDF y PowerPoint, con API simulada. La ronda de diez cubre nombres largos, tildes, apóstrofos, documento con ceros iniciales, curso e instructor largos y una fecha de dos días. No publica esos lotes ni consume Rgi reales.

El texto del PPTX se ajusta dentro de sus recuadros antes de convertir o descargar. Los tamaños quedan guardados en el archivo para que PowerPoint también los respete al exportar sin abrir su editor. Si un texto exigiría letras menores de 8 puntos, se pide acortarlo en lugar de emitir un certificado ilegible. Comprobar en cada equipo de entrega:

1. Elegir una plantilla, seleccionar PDF, confirmar los datos y abrir la descarga cuando termine la publicación.
2. Revisar número de páginas, nombre, **cédula completa**, curso, fecha, Rgi y firmas.
3. Escanear un QR del PDF. Debe abrir el mismo código y enlace protegido que el PPTX. La vista pública sigue mostrando solo los tres últimos dígitos del documento.
4. Abrir la Biblioteca y descargar esa misma copia PDF; debe conservar sus páginas, códigos y contenido. Descargar de nuevo no emite otro lote ni consume otro Rgi.

Los archivos de prueba son locales y sus lotes no existen en producción. No entregar esas pruebas como certificados válidos. La Biblioteca guarda el formato elegido al emitir; no genera automáticamente una segunda copia en el otro formato.

## Ronda ampliada del 17 de diciembre de 2026

- Diez participantes ficticios por cada una de las cuatro plantillas, en ambos formatos: 80 certificados. También se conserva la regresión de tres participantes por plantilla y formato.
- Cada QR coincide con el enlace protegido de su propia persona, sin repetir códigos dentro del lote. La copia cifrada de la Biblioteca se descifra en la prueba y coincide byte por byte con la descarga.
- Cédulas completas, incluido un documento con ceros iniciales; Rgi consecutivos y siguiente número sugerido correcto. Bolívar conserva su funcionamiento sin Rgi.
- Revisión visual de las 40 páginas PDF web y de otras 40 páginas obtenidas al exportar los PPTX con PowerPoint instalado. Los 80 QR renderizados a 300 dpi se decodifican y coinciden con su persona; esta comprobación no sustituye la cámara física.
- Corregido el desbordamiento de nombres, curso e instructor largos en PowerPoint: tamaños de letra persistidos y fecha de Bavaria dentro del espacio libre antes de las firmas. No se recortan los textos ni se desplazan firmas o QR.
- Las pruebas usan transporte simulado, materiales privados locales y datos ficticios. No publican lotes, no guardan archivos de prueba en la Biblioteca real y no modifican la clave ni la conexión del propietario.

## Cámara del teléfono

El propietario confirmó que la prueba de cámara física funcionó el 17 de diciembre de 2026. El modelo y navegador no quedaron registrados. Repetir esta comprobación al cambiar de dispositivo; las cámaras sintéticas de Playwright no sustituyen la prueba física.

1. Mostrar en el computador un QR de `https://grupo-eyf.pages.dev/?c=DEMO-AAAA`, identificado como **demostración**. No emitir un lote para esta prueba.
2. En el teléfono, abrir `https://grupo-eyf.pages.dev/` por HTTPS en el navegador, pulsar **Escanear QR** y permitir el uso de la cámara.
3. Apuntar al QR del computador y luego probar uno impreso. Mantener visibles sus bordes blancos. Debe aparecer **Certificado de demostración**, código `DEMO-AAAA` y documento parcial; nunca presentarlo como formación real.
4. Repetir con un QR de un certificado real cuya consulta autorice su titular. Usar el QR completo, incluida su clave `#k=…`; no publicar esa clave ni capturas con el enlace completo. Revisar nombre, curso, Rgi y documento parcial.
5. Cancelar el escaneo, cambiar de pestaña y bloquear el teléfono. Comprobar que el indicador de cámara se apague y que se pueda volver a escanear al regresar.
6. Denegar el permiso una vez: la entrada manual debe seguir disponible. Volver a permitir la cámara desde los permisos del sitio. También debe funcionar abrir el enlace completo con la cámara habitual del teléfono.

Registrar modelo de teléfono, navegador, fecha, prueba en pantalla/impresa y resultado. La vista pública no pide un token de GitHub. Si falla, anotar el mensaje exacto; no enviar tokens, cédulas ni claves del QR en el reporte.
