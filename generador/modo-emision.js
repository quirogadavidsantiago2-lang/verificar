/* Safe default for new sessions: test certificates never publish or consume Rgi. */
(function(global){
  'use strict';
  if(global.EyfEmissionMode&&typeof global.EyfEmissionMode.mount==='function'){global.EyfEmissionMode.mount();return;}
  let test=true,panel,checkbox,status,counterGuard;
  function busy(){return typeof generating!=='undefined'&&generating;}
  function render(){
    if(!panel)return;
    checkbox.checked=test;panel.dataset.mode=test?'test':'production';
    status.textContent=test?'MODO PRUEBA — no se publica ni consume Rgi':'MODO PRODUCCIÓN — se publicará un lote real al confirmar';
  }
  function setTest(value){
    if(typeof value!=='boolean')throw new TypeError('El modo de emisión debe ser verdadero o falso.');
    if(busy()){render();return test;}
    const changed=test!==value;test=value;render();
    if(changed)document.dispatchEvent(new CustomEvent('eyf:emission-mode',{detail:{test}}));
    return test;
  }
  function mount(){
    // The original private renderer also saves its counter after downloading.
    // Keep that legacy write inert in test mode, including old encrypted builds.
    if(typeof global.guardarRgi==='function'&&global.guardarRgi!==counterGuard){
      const save=global.guardarRgi;
      counterGuard=function(...args){if(!test)return save.apply(this,args);};
      global.guardarRgi=counterGuard;
    }
    if(panel&&panel.isConnected)return;
    if(!document.body)return;
    const style=document.createElement('style');style.id='eyf-emission-mode-style';
    style.textContent='#eyf-emission-mode{box-sizing:border-box;max-width:1200px;margin:20px auto;padding:18px 22px;border:1px solid #bdd1c5;border-left:5px solid #276346;border-radius:12px;background:#f0f7f2;color:#173d2a;font:13px/1.5 EyfSans,system-ui}#eyf-emission-mode[data-mode=production]{background:#fff5e8;border-color:#d6ae72;color:#704210}#eyf-emission-mode p{margin:0 0 10px;font-weight:600;overflow-wrap:anywhere}#eyf-emission-mode label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}#eyf-emission-mode input{width:18px;height:18px;flex:none;margin:2px 0 0;accent-color:#276346}#eyf-emission-mode small{display:block;margin-top:9px;color:inherit}@media(max-width:650px){#eyf-emission-mode{margin:14px 12px;padding:16px}}';
    document.head.append(style);
    panel=document.createElement('section');panel.id='eyf-emission-mode';panel.setAttribute('aria-label','Modo de emisión');
    status=document.createElement('p');status.id='eyf-mode-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const label=document.createElement('label');checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='eyf-test-mode';checkbox.checked=true;
    label.append(checkbox,document.createTextNode('Generar una prueba sin publicar'));
    const note=document.createElement('small');note.textContent='Desmarca esta opción únicamente para emitir certificados reales. El resumen volverá a indicar el modo antes de confirmar.';
    panel.append(status,label,note);
    const wrap=document.querySelector('.wrap');if(wrap)wrap.insertAdjacentElement('beforebegin',panel);else document.body.prepend(panel);
    checkbox.addEventListener('change',()=>setTest(checkbox.checked));render();
  }
  global.EyfEmissionMode=Object.freeze({isTest:()=>test,mount,setTest});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
