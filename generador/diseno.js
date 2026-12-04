/* Identidad visual pública E&F. No contiene plantillas ni datos de participantes. */
(function(){
  'use strict';
  const script=document.currentScript;
  const base=new URL('../',script&&script.src?script.src:window.CertBridge.CONFIG.baseURL+'generador/diseno.js');
  function apply(){
    if(document.body.dataset.eyfApp==='generator')return;
    document.body.dataset.eyfApp='generator';
    if(!document.querySelector('[data-eyf-theme]')){
      const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('assets/portal.css?v=eyf-profesional-1',base).href;css.dataset.eyfTheme='';document.head.append(css);
    }
    const brand=document.querySelector('.brandbar .logo');if(brand){brand.src=new URL('assets/logo-eyf.png',base).href;brand.alt='E&F Grupo Empresarial';}
    const title=document.querySelector('.brand-title');if(title)title.textContent='E&F Grupo Empresarial';
    const subtitle=document.querySelector('.brand-sub');if(subtitle)subtitle.textContent='Centro de certificación';
    for(const features of document.querySelectorAll('.template-card .features')){
      const details=document.createElement('details');details.className='eyf-template-details';
      const summary=document.createElement('summary');summary.textContent='Ver detalles';summary.addEventListener('click',e=>e.stopPropagation());
      features.replaceWith(details);details.append(summary,features);
    }
    const header=document.querySelector('.brandbar');
    if(header){
      const link=document.createElement('a');link.className='eyf-verifier-link';link.href=base.href;link.textContent='Verificar un certificado ↗';header.append(link);
      const intro=document.createElement('section');intro.className='eyf-generator-intro';intro.setAttribute('aria-label','Generador de certificados');
      const content=document.createElement('div');
      const kicker=document.createElement('div');kicker.className='eyf-kicker';kicker.textContent='Formación que deja huella';
      const heading=document.createElement('h1');heading.textContent='Cada aprendizaje merece un respaldo.';
      const text=document.createElement('p');text.textContent='Crea certificados con identidad institucional y un código único para verificar cada logro. De la formación al documento, en un solo lugar.';
      const tags=document.createElement('div');tags.className='eyf-intro-tags';
      for(const label of ['4 plantillas','Emisión por lotes','QR verificable']){const tag=document.createElement('span');tag.textContent=label;tags.append(tag);}
      content.append(kicker,heading,text,tags);
      const illustration=document.createElement('img');illustration.src=new URL('assets/bombero.svg',base).href;illustration.alt='Ilustración de un bombero en labores de prevención y respuesta';illustration.width=270;illustration.height=215;
      intro.append(content,illustration);header.insertAdjacentElement('afterend',intro);
    }
    const footer=document.createElement('footer');footer.className='eyf-footer';
    const name=document.createElement('span');name.textContent='E&F Grupo Empresarial';
    const note=document.createElement('span');note.textContent='Capacitación · Prevención · Respuesta';footer.append(name,note);
    const wrap=document.querySelector('.wrap');if(wrap)wrap.append(footer);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});else apply();
})();
