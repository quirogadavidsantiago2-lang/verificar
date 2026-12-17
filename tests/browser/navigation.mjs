// La disponibilidad se comprueba con las aserciones de interfaz de cada prueba.
// Una petición simulada pendiente o abortada no debe bloquear el evento load.
export const visit=(page,url,options={})=>page.goto(url,{waitUntil:'domcontentloaded',...options});
