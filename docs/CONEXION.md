# Conexión automática en este equipo

Puedes reutilizar tu token actual, incluido uno sin vencimiento. La duración del token en GitHub y la duración de la sesión del navegador son independientes: antes la aplicación solo conservaba la conexión durante esa sesión.

1. Abre el generador actualizado. Si ya usabas el token en esta pestaña, entra con tu clave: la conexión se migra automáticamente sin volver a pegarlo.
2. Si el equipo aún no tiene conexión, pulsa **Configurar conexión una sola vez**, pega tu token actual y entra con tu clave habitual.
3. La conexión se conserva automáticamente después de un acceso correcto. En próximas visitas desde ese mismo navegador, solo necesitas la clave del generador. No hay una casilla que marcar.

El token debe tener Contents: Read and write para verificar y verificar-privado. Recordarlo no cambia sus permisos ni crea otro token. Otros equipos o perfiles de navegador requieren su propia configuración inicial.

Solo se guarda un sobre cifrado AES-256-GCM en IndexedDB, con salt e IV aleatorios y clave derivada mediante PBKDF2-SHA256 de 600 000 iteraciones. La contraseña no se guarda. El token descifrado se utiliza en memoria y sessionStorage; no se publica en GitHub ni se escribe en localStorage o logs. Una conexión ya guardada no se vuelve a cifrar y escribir en cada visita, para evitar trabajo innecesario.

**Cambiar conexión** permite actualizar el token. **Olvidar conexión**, tanto en el acceso como al borrar el token dentro del generador, elimina el sobre guardado y el token de la sesión. También invalida guardados pendientes para que una operación tardía no restaure la conexión.

Si borras los datos del sitio en el navegador, se elimina esa conexión guardada. La contraseña del generador permanece igual; esta función no recifra ni cambia los certificados o la biblioteca.

El token sin vencimiento seguirá funcionando mientras conserve sus permisos y no sea revocado en GitHub. El navegador debe permitir el almacenamiento del sitio. Un equipo nuevo o una sesión privada no hereda la conexión de otro perfil.
