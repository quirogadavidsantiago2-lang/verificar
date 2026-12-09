# Dirección gratuita de E&F

- Verificador: https://grupo-eyf.pages.dev/
- Generador: https://grupo-eyf.pages.dev/generador/

Cloudflare Pages publica automáticamente main del repositorio público verificar. Su instalación de GitHub está limitada a ese repositorio; verificar-privado queda excluido.

Configuración: framework None, rama main, salida public. Comando de compilación:

```sh
mkdir -p public && cp index.html 404.html robots.txt public/ && cp -R assets vendor generador data config public/
```

Solo se copian los directorios públicos; node_modules, pruebas y archivos Git no se despliegan. El cifrado del generador y la Biblioteca permanecen en verificar-privado.

Los QR generados desde la sede gratuita apuntan a esta dirección. La sede GitHub Pages conserva su dirección y continúa atendiendo los QR anteriores. Los dominios de vista previa no se adoptan automáticamente como direcciones de emisión.

La conexión cifrada del navegador pertenece a cada origen. En esta nueva dirección hay que configurar una sola vez el mismo token y usar la misma clave habitual; la contraseña y los certificados no cambian. No se transfieren credenciales mediante URLs.
