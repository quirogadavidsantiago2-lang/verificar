# Puente generador → verificador

Tras aprobar el propietario las ubicaciones de los QR y el flujo mediante PR, se integra el generador privado con los lotes públicos del verificador.

El PR solo incluye fuentes públicas: puente de GitHub, helpers de exportación, librería QR MIT y constructor local. La copia con plantillas y firmas permanece fuera del repositorio y debe cifrarse antes de publicarla. Se conservan el formato de lote y todos los archivos de `data/`.

## Comportamiento

- Lotes y registros de cuatro caracteres, sin colisiones con los publicados. QR y código de texto por persona en las cuatro plantillas; Bolívar incluye PPTX y PDF. El documento impreso y publicado se limita a sus tres últimos dígitos.
- Token fine-grained solo en sessionStorage, borrado desde la interfaz, nunca en archivos, logs ni localStorage. Contents: Read and write para este repositorio es suficiente.
- Se crea una rama y un archivo nuevo sin `sha` de sobrescritura. Se ofrece el enlace para abrir el PR; se espera su integración y el JSON exacto en Pages antes de entregar certificados.
- Numeración sugerida desde el máximo Rgi de todos los lotes de main, control de duplicados y aviso local conservado.
- El PDF E&F sigue usando el `.exe` local; no se añade infraestructura.
- El constructor actualiza una copia local y falla si recibe otra versión, si intenta sobrescribir el original o si ya existe la salida.

## Validación

Las pruebas públicas combinan la suite del verificador y el puente con una API simulada. Las pruebas locales adicionales ejecutan el generador privado, descargan los certificados ficticios y extraen los QR de los PPTX y PDF para decodificarlos con jsQR. El lote de tres personas debe pasar el validador real.

Se prueban colisiones, Rgi duplicados, errores de API y bloqueo de descargas con PR pendiente o Pages ausente/diferente. Todos los endpoints de escritura se simulan: ninguna prueba escribe en datos reales. Las pruebas privadas se omiten en CI si no existe `GENERADOR_LOCAL`, sin subir las plantillas a Actions.

También se renderizaron las cuatro plantillas con PowerPoint y el PDF de Bolívar. El párrafo de Bolívar reserva espacio para el QR, incluso con un curso largo.

## Antes de aprobar

- Integrar primero el PR de blindaje y después llevar este PR a main.
- Probar en un repositorio de prueba con un token de ese repositorio: rama, PR, Action, integración y espera de Pages.
- Escanear los QR impresos con cámara real y revisar nombre, fecha, documento parcial y Rgi.
- Probar el PDF E&F con el `.exe` local instalado.
- Aplicar los ajustes pendientes de `AJUSTES_GITHUB.md`.
- Para publicación del generador, ejecutar el cifrado local con una clave introducida únicamente por el propietario y subir solo `generador/index.html`.

Instrucciones de construcción, pruebas y cifrado en `PUENTE_GENERADOR.md`. No se ha reescrito el historial previo del repositorio.
