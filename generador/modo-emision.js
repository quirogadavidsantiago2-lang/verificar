/* Generador oficial: todas las emisiones siguen el guardado y la publicación. */
(function(global){
  'use strict';
  const previous=global.EyfEmissionMode;
  if(previous&&previous.official===true){previous.mount();return;}
  const leavingLegacyTest=!!(previous&&typeof previous.isTest==='function'&&previous.isTest());
  // El modo anterior envolvía guardarRgi. Su transición pública libera también
  // ese contador y ya emite el aviso de cambio cuando el generador está libre.
  const legacyAnnounced=leavingLegacyTest&&typeof previous.setTest==='function'&&previous.setTest(false)===false;
  let notified=false;
  function mount(){
    // Elimina los controles y estilos de prueba de una interfaz anterior.
    for(const id of ['eyf-emission-mode','eyf-emission-mode-style'])document.getElementById(id)?.remove();
    // La integración ya consulta la numeración al abrir. Solo una transición
    // desde una interfaz antigua necesita avisar que dejó de ser una prueba.
    if(leavingLegacyTest&&!legacyAnnounced&&!notified&&document.body){
      notified=true;document.dispatchEvent(new CustomEvent('eyf:emission-mode',{detail:{test:false}}));
    }
  }
  global.EyfEmissionMode=Object.freeze({official:true,isTest:()=>false,mount});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
