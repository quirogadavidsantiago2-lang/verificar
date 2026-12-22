import {test,expect} from '@playwright/test';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'../..');

test('PowerPoint recompone un ZIP legible y rechaza XML incompleto',async({page})=>{
  await page.route('**/pptx-package-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>PowerPoint</title></head><body></body></html>'}));
  await page.goto('/pptx-package-fixture');
  await page.addScriptTag({path:join(root,'node_modules/jszip/dist/jszip.min.js')});
  await page.addScriptTag({path:join(root,'generador/integracion.js')});
  const result=await page.evaluate(async()=>{
    const zip=new JSZip();
    for(const path of ['[Content_Types].xml','_rels/.rels','ppt/presentation.xml','ppt/_rels/presentation.xml.rels','ppt/slides/slide1.xml'])
      zip.file(path,'<root>José &amp; compañía</root>');
    const original=await zip.generateAsync({type:'blob'});
    const normalized=await bridgeNormalizePptx(original);
    const read=await JSZip.loadAsync(await normalized.arrayBuffer(),{checkCRC32:true});
    const text=await read.file('ppt/slides/slide1.xml').async('string');
    zip.file('ppt/slides/slide1.xml','<root>');
    let error='';try{await bridgeNormalizePptx(await zip.generateAsync({type:'blob'}));}catch(e){error=e.message;}
    return {text,error,type:normalized.type};
  });
  expect(result.text).toBe('<root>José &amp; compañía</root>');
  expect(result.error).toContain('No se pudo preparar un PowerPoint válido');
  expect(result.type).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
});
