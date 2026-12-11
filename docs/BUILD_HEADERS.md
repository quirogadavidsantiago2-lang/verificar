# Publicación estática y cabeceras

Ejecutar `node scripts/build-pages.mjs` genera exclusivamente `public/`. La configuración de Cloudflare Pages debe usar ese comando y la carpeta de salida `public`. El build no instala paquetes ni requiere claves.

La allowlist copia index.html, 404.html, robots.txt, privacidad.html si existe y los directorios públicos assets, vendor, generador, data y config. Ignora las carpetas de trabajo del checkout: scripts, docs, tests, node_modules y biblioteca. Rechaza enlaces simbólicos, archivos privados, certificados exportados y rutas inesperadas dentro de las carpetas publicables o de una salida previa. Antes de limpiar una salida se comprueba su ruta absoluta y sus entradas. Nunca modifica los lotes fuente.

`DATA_DIR` permite seleccionar otra carpeta de datos elegida por quien ejecuta el build. Sus archivos pasan por el mismo validador de producción, incluidas parejas v2, Rgi, formatos, lotes históricos y retirados. La política nuevosLotesCifrados también se aplica al origen externo: solo se permite un lote legado si coincide tanto su blob Git como su SHA256 lógico con el manifiesto revisado del proyecto. Los lotes retirados siguen prohibidos. En las pruebas siempre se usan carpetas temporales y datos sintéticos.

Para comprobar el blob legado se normalizan CRLF de checkout a LF, tal como los almacena Git; únicamente la copia de publicación queda normalizada. La fuente no se modifica. Cambios de contenido, espacios o nuevas líneas ajenos a esa normalización no pasan las huellas.

El build crea nombres con hash para assets/app.js y las hojas CSS; reescribe solo el HTML de salida. Las hojas permanecen en su carpeta para que sus fuentes relativas funcionen. También conserva las copias originales, ya que el generador privado inyecta URLs de compatibilidad al abrirse. Solo los nombres con hash llevan caché inmutable de un año. El HTML y los archivos sin hash se revalidan mediante no-cache.

`scripts/headers-pages.mjs` es la fuente compartida de `_headers` y del servidor local. Incluye nosniff, no-referrer, cámara limitada al mismo origen, micrófono/geolocalización/pagos desactivados, COOP same-origin y frame-ancestors none. El verificador conserva su CSP estricta. El generador conserva una política obligatoria mínima compatible con document.write e inline; la política estricta se evalúa únicamente en Report-Only hasta retirar de forma comprobada las dependencias heredadas. No se añade unsafe-eval ni se envían informes a terceros.

Las reglas más específicas de caché y CSP eliminan primero la cabecera anterior mediante `! Header`, para evitar valores contradictorios concatenados. Referencia: [cabeceras de Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/headers/).

Las cabeceras de `_headers` se aplican en Cloudflare Pages; GitHub Pages no interpreta ese archivo. Los metadatos CSP existentes del verificador continúan disponibles allí. `tests/server.mjs` usa la misma política, rechaza rutas internas, symlinks y métodos de escritura, y permite `PUBLIC_DIR` para comprobar un build ya generado.
