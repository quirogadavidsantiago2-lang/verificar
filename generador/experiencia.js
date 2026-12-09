/* Confirmation, automatic numbering and issuance progress. Public code only. */
(function(global){
  'use strict';
  let dialog,details,submit,cancel,manualInput,bar,detail;
  const labels=[['review','Revisar'],['render','Crear archivos'],['cloud','Guardar en nube'],['publish','Publicar'],['done','Listo']];
  const CSS=`
  .eyf-confirm-dialog{box-sizing:border-box;width:min(600px,92vw);max-height:88dvh;overflow:auto;padding:30px;border:1px solid #dbe5eb;border-top:4px solid #d72830;border-radius:20px;background:#fff;color:#163246;font:14px/1.5 EyfSans,system-ui;box-shadow:0 20px 90px #071b2b40}
  .eyf-confirm-dialog::backdrop{background:#071b2bbf;backdrop-filter:blur(3px)}.eyf-confirm-dialog *{box-sizing:border-box}.eyf-confirm-dialog h2{font:600 27px/1.2 EyfSans,system-ui;letter-spacing:-.7px;margin:0 0 10px;color:#102e42}.eyf-confirm-dialog>p{color:#657987;margin:0 0 22px;font-size:13px}.eyf-confirm-dialog dl{margin:0;border:1px solid #dde6eb;border-radius:12px;overflow:hidden}.eyf-confirm-dialog dl>div{display:grid;grid-template-columns:100px 1fr;gap:12px;padding:10px 15px;border-bottom:1px solid #e9eff2}.eyf-confirm-dialog dl>div:last-child{border-bottom:0}.eyf-confirm-dialog dt{color:#657987;font-size:12px}.eyf-confirm-dialog dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}.eyf-confirm-people{padding:14px 18px;list-style:none;margin:16px 0 20px;border-radius:11px;background:#f4f8fa;color:#476273;font-size:12px}.eyf-confirm-people li+li{margin-top:7px}.eyf-dialog-actions{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}.eyf-dialog-actions button{width:auto!important;min-height:43px;padding:10px 17px!important;border:1px solid #cbd8e0!important;border-radius:10px!important;background:#fff!important;color:#476273!important;font:600 12px EyfSans,system-ui!important;cursor:pointer}.eyf-dialog-actions #eyf-confirm-submit{background:#d72830!important;border-color:#d72830!important;color:#fff!important}.eyf-confirm-dialog :focus-visible{outline:3px solid #789cac!important;outline-offset:3px}
  #eyf-emission-progress{max-width:1200px;margin:20px auto;padding:22px 26px;border:1px solid #dbe5eb;border-radius:16px;background:white;color:#163246;font:13px/1.5 EyfSans,system-ui}#eyf-emission-progress[hidden]{display:none!important}.eyf-progress-track{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(5,1fr);gap:12px;counter-reset:stage}.eyf-progress-track li{counter-increment:stage;display:flex;align-items:center;gap:8px;color:#758792;font-size:12px;font-weight:600}.eyf-progress-track li:before{content:counter(stage);width:27px;height:27px;border-radius:50%;display:grid;place-items:center;background:#eef3f5;color:#758792;flex:none}.eyf-progress-track li[data-state=active]{color:#102e42}.eyf-progress-track li[data-state=active]:before{background:#102e42;color:white}.eyf-progress-track li[data-state=done]{color:#276346}.eyf-progress-track li[data-state=done]:before{content:'✓';background:#e6f2ea;color:#276346}#eyf-emission-progress p{margin:15px 0 0;color:#657987;font-size:12px}#eyf-emission-progress[data-state=error]{border-color:#e8b4b4}#eyf-emission-progress[data-state=error] p{color:#b42318}
  #eyf-number-options{margin:18px 0 0;padding:12px 15px;border:1px solid #dce6eb;border-radius:11px;background:#f8fafb;color:#657987;font:12px/1.5 EyfSans,system-ui}#eyf-number-options summary{font-weight:600;cursor:pointer;color:#476273}#eyf-number-options label{display:flex;align-items:center;gap:9px;font-size:12px;margin:14px 0 7px}#eyf-number-options input{width:17px;height:17px;margin:0;accent-color:#102e42}#eyf-number-options p{margin:0;font-size:12px}input[aria-label='Siguiente registro automático'][readonly]{background:#eef4f6!important;color:#35576b!important}
  @media(max-width:650px){.eyf-confirm-dialog{padding:23px 20px}.eyf-confirm-dialog h2{font-size:23px}.eyf-confirm-dialog dl>div{grid-template-columns:82px 1fr;padding:10px 12px;gap:8px}.eyf-dialog-actions{display:grid;grid-template-columns:1fr 1fr}.eyf-dialog-actions button{padding:10px!important}#eyf-emission-progress{padding:18px}.eyf-progress-track{grid-template-columns:repeat(5,1fr);gap:4px}.eyf-progress-track li{display:flex;flex-direction:column;text-align:center;gap:6px;font-size:9px}.eyf-progress-track li:before{width:25px;height:25px;font-size:11px}}
  `;
  let current='review';
  function stage(name,message){
    current=name;mount();
    bar.hidden=false;bar.dataset.state=name;
    const index=labels.findIndex(x=>x[0]===name);
    if(index>=0)bar.querySelectorAll('[data-stage]').forEach((el,i)=>{el.dataset.state=i<index||name==='done'?'done':i===index?'active':'pending';});
    detail.setAttribute('role',name==='error'?'alert':'status');detail.style.whiteSpace=name==='error'?'pre-line':'';detail.textContent=message||'';
  }
  function mount(){
    if(dialog)return;
    const style=document.createElement('style');style.id='eyf-experience-style';style.textContent=CSS;document.head.append(style);
    dialog=document.createElement('dialog');dialog.id='eyf-confirm';dialog.setAttribute('aria-label','Confirmar emisión');
    dialog.className='eyf-confirm-dialog';
    const title=document.createElement('h2');title.textContent='Confirma tu emisión';
    const intro=document.createElement('p');intro.textContent='Revisa estos datos antes de guardar los registros y crear los certificados.';
    details=document.createElement('div');details.id='eyf-confirm-details';
    const actions=document.createElement('div');actions.className='eyf-dialog-actions';
    cancel=document.createElement('button');cancel.type='button';cancel.textContent='Volver a revisar';cancel.id='eyf-confirm-cancel';
    submit=document.createElement('button');submit.type='button';submit.textContent='Confirmar y emitir';submit.id='eyf-confirm-submit';
    actions.append(cancel,submit);dialog.append(title,intro,details,actions);document.body.append(dialog);
    bar=document.createElement('section');bar.id='eyf-emission-progress';bar.hidden=true;bar.setAttribute('aria-label','Estado de la emisión');
    const track=document.createElement('ol');track.className='eyf-progress-track';
    for(const [id,label] of labels){const item=document.createElement('li');item.dataset.stage=id;item.textContent=label;track.append(item);}
    detail=document.createElement('p');detail.setAttribute('role','status');detail.setAttribute('aria-live','polite');bar.append(track,detail);
    const original=document.querySelector('.wrap');if(original)original.insertAdjacentElement('afterend',bar);else document.body.append(bar);
    if(typeof regInicioInput!=='undefined'){
      const holder=document.createElement('details');holder.id='eyf-number-options';
      const summary=document.createElement('summary');summary.textContent='Ajuste avanzado de numeración';
      const label=document.createElement('label');manualInput=document.createElement('input');manualInput.type='checkbox';manualInput.id='eyf-manual-rgi';
      label.append(manualInput,document.createTextNode(' Ajustar el registro inicial manualmente'));
      const note=document.createElement('p');note.textContent='La numeración continúa automáticamente desde el último registro guardado. El ajuste manual conserva el control de duplicados.';
      holder.append(summary,label,note);
      const first=document.getElementById('wrapRegNormal'),other=document.getElementById('wrapRegBavaria');
      if(other)other.insertAdjacentElement('afterend',holder);else regInicioInput.parentElement.append(holder);
      if(first){first.querySelector('label').textContent='Siguiente registro';const hints=first.querySelectorAll('.hint');if(hints[0])hints[0].textContent='Continuamos desde el último registro guardado en línea:';if(hints[1])hints[1].textContent='La numeración se actualiza automáticamente antes de emitir y continúa en tu próxima emisión.';}
      const otherHint=document.querySelector('#regBavariaInputWrap .hint');if(otherHint)otherHint.textContent='Siguiente registro disponible (automático):';
      for(const field of [regInicioInput,regInicioBavariaInput]){field.readOnly=true;field.setAttribute('aria-label','Siguiente registro automático');}
      manualInput.onchange=()=>{for(const field of [regInicioInput,regInicioBavariaInput])field.readOnly=!manualInput.checked;};
    }
    const status=document.getElementById('certbridge-status');
    if(status)new MutationObserver(()=>{if(['publish','cloud'].includes(current))detail.textContent=status.textContent;}).observe(status,{childList:true,characterData:true,subtree:true});
  }
  async function confirmEmission(summary){
    mount();details.replaceChildren();
    const list=document.createElement('dl');
    for(const [label,value] of [['Modo',summary.mode||'Producción'],['Personas',summary.people.length],['Plantilla',summary.template],['Curso',summary.course],['Lugar',summary.place],['Fecha',summary.date],['Duración',summary.hours+' horas'],['Numeración',summary.rgi||'Sin Rgi']]){
      const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);row.append(dt,dd);list.append(row);
    }
    const people=document.createElement('ul');people.className='eyf-confirm-people';
    for(const [name,id] of summary.people.slice(0,5)){const item=document.createElement('li');item.textContent=name+' · '+id;people.append(item);}
    if(summary.people.length>5){const item=document.createElement('li');item.textContent='Y '+(summary.people.length-5)+' personas más.';people.append(item);}
    details.append(list,people);
    return new Promise(resolve=>{
      const finish=answer=>{dialog.oncancel=null;submit.onclick=null;cancel.onclick=null;dialog.close();resolve(answer);};
      submit.onclick=()=>finish(true);cancel.onclick=()=>finish(false);dialog.oncancel=event=>{event.preventDefault();finish(false);};dialog.showModal();
    });
  }
  global.EyfExperience=Object.freeze({mount,stage,confirm:confirmEmission,manual:()=>!!manualInput?.checked});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
