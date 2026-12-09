# Recordar la conexión en este equipo

Puedes reutilizar tu token actual, incluido uno sin vencimiento. La duración del token en GitHub y la duración de la sesión del navegador son independientes: antes la aplicación solo conservaba la conexión durante esa sesión.

1. Abre el generador actualizado con tu clave habitual y tu token actual. Si ya está en la sesión, el campo se completa automáticamente.
2. Marca **Recordar conexión en este equipo** antes de entrar.
3. En próximas visitas desde ese mismo navegador, el campo del token queda oculto y solo se pide la clave del generador.

El token debe tener Contents: Read and write para verificar y verificar-privado. Recordarlo no cambia sus permisos ni crea otro token. Otros equipos o perfiles de navegador requieren su propia configuración inicial.

Solo se guarda un sobre cifrado AES-256-GCM en IndexedDB, con salt e IV aleatorios y clave derivada mediante PBKDF2-SHA256 de 600 000 iteraciones. La contraseña no se guarda. El token descifrado se utiliza en memoria y sessionStorage; no se publica en GitHub ni se escribe en localStorage o logs. Sin marcar la opción, el comportamiento sigue siendo solo por sesión.

**Cambiar conexión** permite actualizar el token. **Olvidar conexión**, tanto en el acceso como al borrar el token dentro del generador, elimina el sobre guardado y el token de la sesión. También invalida guardados pendientes para que una operación tardía no restaure la conexión.

Si borras los datos del sitio en el navegador, se elimina esa conexión guardada. La contraseña del generador permanece igual; esta función no recifra ni cambia los certificados o la biblioteca.
