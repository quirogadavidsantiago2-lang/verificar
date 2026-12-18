import {test,expect} from '@playwright/test';
import {resolve,join} from 'node:path';
import {extendedCourse,tenParticipants} from './ten-participants.mjs';
const root=resolve(import.meta.dirname,'../..');

test('texto largo: tamaños persistidos caben en nombre, curso, fecha e instructor sin truncar',async({page})=>{
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Ajuste de texto sintético</title></head><body></body></html>'}));
  await page.goto('http://127.0.0.1:4173/text-fit-fixture');
  await page.addScriptTag({path:join(root,'generador/integracion.js')});
  const result=await page.evaluate(({name,course,instructor})=>{
    const A='http://schemas.openxmlformats.org/drawingml/2006/main',P='http://schemas.openxmlformats.org/presentationml/2006/main';
    const esc=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const run=(text,size=1800,face='Arial')=>'<a:r><a:rPr sz="'+size+'"><a:latin typeface="'+face+'"/></a:rPr><a:t>'+esc(text)+'</a:t></a:r>';
    const fields=[
      {label:'nombre',width:500,height:36.35,paragraphs:[run(name,2400,'Algerian')]},
      {label:'curso',width:691,height:50.89,paragraphs:[run('Aprobó satisfactoriamente la formación y capacitación en '+course+', con una intensidad de 20 horas de trabajo teórico práctico.')]},
      {label:'instructor',width:230.9,height:50.89,paragraphs:[run(instructor),run('Instructor')]},
      {label:'fecha',width:489,height:24.23,paragraphs:[run('Dado en SAN JOSÉ DE CÚCUTA, a los 17 y 18 días del mes de diciembre de 2026.',1400),run('Registro número Rgi.1011',1400)]},
    ];
    return fields.map(field=>{
      const xml='<p:sp xmlns:p="'+P+'" xmlns:a="'+A+'"><p:spPr><a:xfrm><a:off x="100" y="200"/><a:ext cx="'+Math.round(field.width*12700)+'" cy="'+Math.round(field.height*12700)+'"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr>'+field.paragraphs.map(p=>'<a:p>'+p+'</a:p>').join('')+'</p:txBody></p:sp>';
      const fitted=bridgeFitCertificateText(xml,field.label==='fecha'?'bavaria':'normal');
      const parsed=new DOMParser().parseFromString(fitted,'application/xml'),extent=parsed.getElementsByTagNameNS(A,'ext')[0];
      const box=document.createElement('div');box.style.cssText='box-sizing:border-box;overflow:hidden;padding:3.6pt 7.2pt;line-height:1.2;';
      box.style.width=Number(extent.getAttribute('cx'))/12700+'pt';box.style.height=Number(extent.getAttribute('cy'))/12700+'pt';
      if(field.label==='nombre')box.style.whiteSpace='nowrap';
      for(const p of parsed.getElementsByTagNameNS(A,'p')){
        const paragraph=document.createElement('div');paragraph.style.margin='0';
        for(const r of p.getElementsByTagNameNS(A,'r')){
          const props=r.getElementsByTagNameNS(A,'rPr')[0],span=document.createElement('span');
          span.style.fontSize=Number(props?.getAttribute('sz')||1800)/100+'pt';span.style.fontFamily='"'+(r.getElementsByTagNameNS(A,'latin')[0]?.getAttribute('typeface')||'Arial')+'",Arial';
          span.textContent=r.getElementsByTagNameNS(A,'t')[0].textContent;paragraph.append(span);
        }
        box.append(paragraph);
      }
      document.body.append(box);
      return {label:field.label,text:box.textContent,overflowX:box.scrollWidth-box.clientWidth,overflowY:box.scrollHeight-box.clientHeight,explicitFontSize:/sz="\d+"/.test(fitted),normalFit:fitted.includes('<a:normAutofit/>')};
    });
  },{name:tenParticipants[9][0],course:extendedCourse.course,instructor:extendedCourse.instructor});
  for(const field of result){expect(field.overflowX,field.label).toBeLessThanOrEqual(1);expect(field.overflowY,field.label).toBeLessThanOrEqual(1);expect(field.explicitFontSize).toBe(true);expect(field.normalFit).toBe(true);}
  expect(result[0].text).toBe(tenParticipants[9][0]);expect(result[1].text).toContain(extendedCourse.course);expect(result[2].text).toContain(extendedCourse.instructor);
});
