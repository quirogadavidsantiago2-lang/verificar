# Tareas del propietario y de administración

Esta lista no ejecuta cambios administrativos. La clave del generador, el token actual y los lotes existentes se conservan. No contiene órdenes de borrado de datos ni de reescritura del historial.

## Pendientes concretos

- Asignar responsable y sustituto para GitHub, Cloudflare, emisión y respuesta a incidentes. Documentar un correo operativo de la empresa sin publicar credenciales.
- Guardar un respaldo real independiente de ambos repositorios y probar su restauración siguiendo [RESPALDO.md](RESPALDO.md). La prueba automatizada de esta entrega usa repositorios sintéticos; no sustituye ese respaldo real.
- Revisar la instalación de Cloudflare: acceso únicamente a `verificar`, excluyendo `verificar-privado`. Comprobar el plan y su consumo antes de aceptar cualquier mejora de pago.
- Cuando el PR de construcción pública esté integrado y sus pruebas estén en verde, configurar en Cloudflare Pages **Build command: `npm run build:pages`**, **Build output directory: `public`**, **Production branch: `main`**. El propietario debe aplicar ese cambio en el proyecto correcto y verificar un despliegue nuevo y sus archivos; no asumir que un cambio en GitHub modifica automáticamente los ajustes del panel.
- Revisar las protecciones reales de `main`, las Actions obligatorias y las opciones disponibles en el plan. Si una capacidad no está disponible, registrarla como pendiente y no desactivar las protecciones actuales para simularla.
- Revisar el [plan de separación de código y datos](SEPARAR-CODIGO-Y-DATOS.md). No mover archivos ni modificar permisos hasta aprobar la migración y comprobar compatibilidad con los QR existentes.
- Completar los datos de identificación de la empresa, responsable de privacidad, canal de contacto, finalidades y conservación de datos con quien corresponda. La información disponible todavía es incompleta; esta entrega no afirma cumplimiento legal ni autoriza publicar datos identificables adicionales.
- Elegir la licencia del código y distinguir los derechos sobre plantillas, firmas y material de la empresa. Esta entrega no añade una licencia ni concede permisos sobre esos materiales.
- Mantener un registro mensual de [operación](OPERACION.md), respaldos y pruebas presenciales: cámara del teléfono, descarga de certificados y PDF E&F mediante su aplicación local.

Si se decide una rotación de contraseña, token o cifrado, debe planificarse por separado con una prueba de recuperación. Una filtración confirmada requiere respuesta al incidente; no se debe tratar como una renovación rutinaria ni borrar evidencia.
