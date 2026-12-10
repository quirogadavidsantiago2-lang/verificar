# Paleta, velocidad y emisión oficial

El verificador conserva los colores de E&F aunque el sistema use tema oscuro. El aviso de demostración combina rojo oscuro sobre rojo muy claro y el encabezado usa azul sobre un fondo azul suave. Los avisos y errores comparten la paleta sin perder sus textos e iconos de estado.

Las lecturas del lote y del índice de anulaciones se inician juntas. El resultado solo es válido cuando ambas terminan correctamente. Se conserva el plazo total de 15 segundos, se descartan respuestas antiguas y se cancelan lecturas pendientes al terminar o navegar.

El acceso al generador reutiliza en memoria la clave AES ya derivada correctamente para preparar la Biblioteca. Se mantienen PBKDF2-SHA256 con 600 000 iteraciones, AES-256-GCM, los salts, los IV y los formatos existentes. Las claves no se vuelven exportables ni se guardan sin cifrar. Los archivos antiguos con otro salt siguen derivando su propia clave.

Mediciones sintéticas de referencia, sin credenciales ni datos reales:

| Recorrido | Antes | Después |
| --- | ---: | ---: |
| Dos respuestas con 180 ms de latencia cada una | 381 ms | 191 ms |
| Tres frente a dos derivaciones de 600 000 iteraciones, mediana de tres muestras en este equipo | 934 ms | 620 ms |

Estos valores describen un entorno controlado y no prometen una latencia concreta en producción. Las pruebas comprueban además que las consultas se solapan y que abrir una conexión guardada realiza exactamente dos derivaciones.

El generador oficial abre directamente en Producción. Se retiraron el panel y el selector de prueba. Se mantienen la revisión de datos, el resumen de confirmación, el guardado privado y la espera de publicación antes de entregar archivos. Las pruebas automatizadas siguen usando mocks y archivos temporales; no publican lotes reales.
