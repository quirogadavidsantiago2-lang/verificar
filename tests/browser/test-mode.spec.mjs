import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import JSZip from 'jszip';
import {pptxQRCodes} from './artifact-qr.mjs';

const root=resolve(import.meta.dirname,'../..');
const words=['UNO','DOS','TRES','CUATRO','CINCO','SEIS','SIETE','OCHO','NUEVE','DIEZ'];
const people=words.map((word,index)=>['PERSONA FICTICIA '+word,'***'+String(index+1).padStart(3,'0')]);
const slideXml='<?xml version="1.0"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name="Fixture sin firmas"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sld>';
const slideRels='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

async function setup(browser,{failure='',dropCloud=false,mode=true,numericIds=false}={}){
  const page=await browser.newPage(),network=[];
  await page.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!=='http://127.0.0.1:4182'||request.method()!=='GET'){network.push({method:request.method(),origin:url.origin});return route.abort('blockedbyclient');}
    return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Fixture modo emisión</title></head><body><div class="wrap"><div id="wrapRegNormal"><label for="regInicio">Registro</label><input id="regInicio" value="5000"><p class="hint"></p><p class="hint"></p></div><div id="wrapRegBavaria"><label for="regInicioBavaria">Registro</label><input id="regInicioBavaria" value="6000"></div><button id="genBtn">Generar</button></div></body></html>'});
  });
  await page.goto('http://127.0.0.1:4182/');
  await page.addScriptTag({path:join(root,'vendor/qrcode-generator.js')});
  await page.addScriptTag({path:join(root,'generador/reglas-datos.js')});
  await page.addScriptTag({path:join(root,'generador/puente.js')});
  await page.evaluate(({failure,dropCloud,numericIds})=>{
    let digit=9;
    const real=numericIds?CertBridge.create({randomBytes:bytes=>{bytes.fill(26+digit--);return bytes;}}):CertBridge;
    window.fixtureCalls={test:0,remote:0,prepare:0,publish:0,archive:0,wait:0,mark:0,saved:[],downloads:[],warnings:0,order:[]};
    localStorage.setItem('fixture.rgi.ef','5000');localStorage.setItem('fixture.rgi.bav','6000');
    Object.assign(window,{currentTemplate:'normal',generating:false,regInicioInput:document.getElementById('regInicio'),regInicioBavariaInput:document.getElementById('regInicioBavaria'),incluirRegBavaria:{checked:true},
      horasInput:{value:'20'},ciudadInput:{value:'CIUDAD FICTICIA'},instructorNombreInput:{value:'INSTRUCTOR FICTICIO'},cursoInput:{value:'CURSO FICTICIO'},
      monthNames:['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],templateNames:{normal:'E&F',bavaria:'Bavaria',bomberos:'Bomberos',bolivar:'Bolívar'},
      courseDate:()=>({valid:true,day:9,second:null,month:12,year:2026}),updateLivePreview:()=>{},setStatus:()=>{},
      leerRgi:key=>Number(localStorage.getItem('fixture.rgi.'+key)||0),guardarRgi:(key,value)=>{fixtureCalls.saved.push({key,value});localStorage.setItem('fixture.rgi.'+key,String(value));},
      b64ToUint8:text=>Uint8Array.from(atob(text),char=>char.charCodeAt(0)),
      downloadCertificate:(blob,name)=>{fixtureCalls.downloads.push({name,size:blob.size});const href=URL.createObjectURL(blob),link=document.createElement('a');link.href=href;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),2000);},
    });
    window.confirm=()=>{fixtureCalls.warnings++;return false;};
    window.CertBridge={...real,mount:()=>{},
      prepareTest:async records=>{fixtureCalls.test++;return real.prepareTest(records);},
      suggestNextRgi:async()=>{fixtureCalls.remote++;return 1002;},
      prepare:async records=>{fixtureCalls.prepare++;fixtureCalls.order.push('prepare');return {lote:'P123',creado:'2026-12-09T12:00:00Z',registros:Object.fromEntries(records.map((row,index)=>['R'+String(index+1).padStart(3,'0'),row])),codes:[],branch:'certificados/lote-P123-AAAA'};},
      publish:async batch=>{fixtureCalls.publish++;fixtureCalls.order.push('publish');return batch;},
      waitForPublication:async()=>{fixtureCalls.wait++;fixtureCalls.order.push('wait');if(failure==='ci')throw Error('La validación CI no confirmó la publicación.');},
    };
    window.EyfVaultCrypto={};window.EyfLibrary={archive:async()=>{fixtureCalls.archive++;fixtureCalls.order.push('archive');if(failure==='archive')throw Error('La copia privada no se pudo guardar.');},markPublished:async()=>{fixtureCalls.mark++;}};
    if(dropCloud){delete window.EyfVaultCrypto;delete window.EyfLibrary;}
  },{failure,dropCloud,numericIds});
  if(mode)await page.addScriptTag({path:join(root,'generador/modo-emision.js')});
  await page.addScriptTag({path:join(root,'generador/experiencia.js')});
  await page.addScriptTag({path:join(root,'generador/integracion.js')});
  // This fixture tests emission state with synthetic bytes. The real PPTX
  // normalizer is exercised separately with complete packages.
  await page.evaluate(()=>{window.bridgeNormalizePptx=async blob=>blob;});
  await page.evaluate(()=>document.dispatchEvent(new Event('DOMContentLoaded')));
  return {page,network};
}
async function begin(page,participants=people){
  await page.evaluate(participants=>{window.fixtureEmission=bridgeBeginEmission(participants);},participants);
  await expect(page.locator('#eyf-confirm')).toBeVisible();
}
async function confirm(page){await page.locator('#eyf-confirm-submit').click();return page.evaluate(()=>fixtureEmission);}
async function finish(page,bytes=new Uint8Array([1,2,3])){
  return page.evaluate(async encoded=>{try{const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));await bridgeFinishEmission(await fixtureEmission,new Blob([bytes]),'Certificados_Ficticios.pptx');return {ok:true};}catch(error){return {ok:false,error:error.message};}},Buffer.from(bytes).toString('base64'));
}

test('API automatizada prepareTest conserva QR y sellos sin publicar ni consumir Rgi',async({browser})=>{
  test.setTimeout(90000);
  const {page,network}=await setup(browser,{dropCloud:true,numericIds:true});
  await expect(page.locator('#eyf-test-mode')).toHaveCount(0);expect(await page.evaluate(()=>EyfEmissionMode.isTest())).toBe(false);
  const batch=await page.evaluate(async participants=>{
    fixtureCalls.remote=0;
    window.fixtureEmission=CertBridge.prepareTest(participants.map(([n,d],index)=>({n,d,c:'CURSO FICTICIO',h:'20',l:'CIUDAD FICTICIA',f:'9 de diciembre de 2026',i:'INSTRUCTOR FICTICIO',r:'Rgi.'+(index+1)})));
    return fixtureEmission;
  },people);expect(batch.test).toBe(true);expect(batch.lote).toBe('TEST');expect(batch.codes).toHaveLength(10);
  expect(new Set(batch.codes.map(item=>item.code)).size).toBe(10);expect(batch.codes.every(item=>item.isTest&&/^TEST-[A-Z0-9]{4}$/.test(item.code))).toBe(true);
  // Numeric object keys are enumerated numerically; certificate order is held by codes.
  expect(batch.codes.map(item=>item.registro)).toEqual(['9999','8888','7777','6666','5555','4444','3333','2222','1111','0000']);
  expect(batch.codes.map(item=>({n:batch.registros[item.registro].n,r:batch.registros[item.registro].r}))).toEqual(words.map((word,index)=>({n:'PERSONA FICTICIA '+word,r:'Rgi.'+(index+1)})));
  const slides=await page.evaluate(({xml,rels})=>(fixtureEmission.then(batch=>batch.codes.map((certificate,index)=>{
    const media=[];const zip={file:(path,bytes)=>{let text='';for(let start=0;start<bytes.length;start+=32768)text+=String.fromCharCode(...bytes.subarray(start,start+32768));media.push({path,base64:btoa(text)});}};
    return {...bridgeDecoratePptxSlide(zip,xml,rels,index+1,certificate,'normal'),media};
  }))),{xml:slideXml,rels:slideRels});
  const zip=new JSZip();for(const [index,slide] of slides.entries()){
    expect(slide.xml).toContain('PRUEBA SIN VALIDEZ');expect(slide.xml).toContain(batch.codes[index].code);
    zip.file('ppt/slides/slide'+(index+1)+'.xml',slide.xml);zip.file('ppt/slides/_rels/slide'+(index+1)+'.xml.rels',slide.rels);
    for(const media of slide.media)zip.file(media.path,media.base64,{base64:true});
  }
  const bytes=await zip.generateAsync({type:'uint8array'}),decoded=await pptxQRCodes(bytes);
  expect(decoded.flatMap(slide=>slide.decoded).sort()).toEqual(batch.codes.map(item=>item.url).sort());
  const event=page.waitForEvent('download');expect((await finish(page,bytes)).ok).toBe(true);const download=await event;
  expect(download.suggestedFilename()).toBe('PRUEBA_NO_VALIDA_Certificados_Ficticios.pptx');expect(readFileSync(await download.path())).toEqual(Buffer.from(bytes));
  const calls=await page.evaluate(()=>fixtureCalls);expect(calls).toMatchObject({test:1,remote:0,prepare:0,publish:0,archive:0,wait:0,mark:0,saved:[],warnings:0});
  expect(await page.evaluate(()=>[localStorage.getItem('fixture.rgi.ef'),localStorage.getItem('fixture.rgi.bav')])).toEqual(['5000','6000']);
  await expect(page.locator('#eyf-emission-progress')).toContainText('PRUEBA SIN VALIDEZ');expect(network).toEqual([]);await page.close();
});

test('el generador oficial emite en producción sin panel ni casilla y continúa el Rgi remoto',async({browser})=>{
  const {page,network}=await setup(browser);
  await expect(page.locator('#eyf-test-mode')).toHaveCount(0);await expect(page.locator('#eyf-emission-mode')).toHaveCount(0);
  expect(await page.evaluate(()=>EyfEmissionMode.isTest())).toBe(false);
  await begin(page,people.slice(0,3));await expect(page.locator('#eyf-confirm-details')).toContainText('Producción');
  const batch=await confirm(page);expect(Object.values(batch.registros).map(row=>row.r)).toEqual(['Rgi.1002','Rgi.1003','Rgi.1004']);
  const download=page.waitForEvent('download');expect((await finish(page)).ok).toBe(true);expect((await download).suggestedFilename()).toBe('Certificados_Ficticios.pptx');
  const calls=await page.evaluate(()=>fixtureCalls);expect(calls.test).toBe(0);expect(calls.order).toEqual(['prepare','publish','archive','wait']);expect(calls.mark).toBe(1);expect(calls.saved).toEqual([{key:'ef',value:1005}]);
  await expect(page.locator('#regInicio')).toHaveValue('1005');await expect(page.locator('#regInicioBavaria')).toHaveValue('1005');expect(network).toEqual([]);await page.close();
});

for(const failure of ['archive','ci'])test('producción no descarga ni avanza Rgi si falla '+failure,async({browser})=>{
  const {page}=await setup(browser,{failure});await begin(page,people.slice(0,3));await confirm(page);
  expect((await finish(page)).ok).toBe(false);const calls=await page.evaluate(()=>fixtureCalls);
  expect(calls.downloads).toHaveLength(0);expect(calls.saved).toEqual([]);expect(calls.mark).toBe(0);expect(calls.archive).toBe(1);expect(calls.wait).toBe(failure==='archive'?0:1);await page.close();
});

test('volver a revisar la emisión oficial no prepara códigos ni entrega archivos',async({browser})=>{
  const {page,network}=await setup(browser);await begin(page);await page.locator('#eyf-confirm-cancel').click();expect(await page.evaluate(()=>fixtureEmission)).toBeNull();
  expect(await page.evaluate(()=>fixtureCalls)).toMatchObject({test:0,prepare:0,publish:0,saved:[],downloads:[]});expect(network).toEqual([]);await page.close();
});

test('el ajuste manual conserva la advertencia local en producción',async({browser})=>{
  const {page}=await setup(browser);await page.locator('#eyf-number-options summary').click();await page.locator('#eyf-manual-rgi').check();
  await page.locator('#regInicio').fill('1002');
  expect(await page.evaluate(participants=>bridgeBeginEmission(participants),people.slice(0,1))).toBeNull();
  expect(await page.evaluate(()=>fixtureCalls)).toMatchObject({warnings:1,prepare:0,publish:0,saved:[],downloads:[]});await page.close();
});

test('las cuatro plantillas muestran el sello solo en pruebas dentro del recuadro QR',async({browser})=>{
  const {page}=await setup(browser);const result=await page.evaluate(async({xml,rels,person})=>{
    const batch=await CertBridge.prepareTest([{n:person,d:'***123',c:'CURSO FICTICIO',h:'20',l:'CIUDAD FICTICIA',f:'9 de diciembre de 2026',i:'INSTRUCTOR FICTICIO'}]);
    const test=batch.codes[0],production={...test,isTest:false};
    const variants=['normal','bavaria','bomberos'].map(template=>({template,test:bridgeDecoratePptxSlide({file:()=>{}},xml,rels,1,test,template).xml,production:bridgeDecoratePptxSlide({file:()=>{}},xml,rels,1,production,template).xml}));
    function pptx(certificate){const calls=[];bridgeAddBolivarPptx({addShape:()=>{},addImage:()=>{},addText:(text,options)=>calls.push({text,...options})},certificate);return calls;}
    window.PDFLib={rgb:(r,g,b)=>({r,g,b})};window.BOLIVAR_HEIGHT=612;
    async function pdf(certificate){const calls=[];await bridgeAddBolivarPdf({drawRectangle:()=>{},drawImage:()=>{},drawText:(text,options)=>calls.push({text,x:options.x,y:options.y,size:options.size})},{embedPng:async()=>({})},{widthOfTextAtSize:(text,size)=>text.length*size/2},certificate);return calls;}
    return {variants,pptxTest:pptx(test),pptxProduction:pptx(production),pdfTest:await pdf(test),pdfProduction:await pdf(production)};
  },{xml:slideXml,rels:slideRels,person:people[0][0]});
  for(const variant of result.variants){expect(variant.test).toContain('PRUEBA SIN VALIDEZ');expect(variant.production).not.toContain('PRUEBA SIN VALIDEZ');}
  const pptxStamp=result.pptxTest.find(call=>call.text==='PRUEBA SIN VALIDEZ');expect(pptxStamp).toBeTruthy();expect(pptxStamp.y*72).toBeGreaterThanOrEqual(285);expect((pptxStamp.y+pptxStamp.h)*72).toBeLessThanOrEqual(382);
  const pdfStamp=result.pdfTest.find(call=>call.text==='PRUEBA SIN VALIDEZ');expect(pdfStamp).toBeTruthy();expect(pdfStamp.y).toBeGreaterThanOrEqual(612-382);expect(pdfStamp.y+pdfStamp.size).toBeLessThanOrEqual(612-285);
  expect(result.pptxProduction.some(call=>call.text==='PRUEBA SIN VALIDEZ')).toBe(false);expect(result.pdfProduction.some(call=>call.text==='PRUEBA SIN VALIDEZ')).toBe(false);await page.close();
});

test('producción es estable entre sesiones y montar otra vez no guarda opciones ni intercepta el contador',async({browser})=>{
  const first=await setup(browser);
  await first.page.evaluate(()=>{generating=true;window.fixtureSave=guardarRgi;});
  await first.page.addScriptTag({path:join(root,'generador/modo-emision.js')});
  await first.page.evaluate(()=>{EyfEmissionMode.mount();guardarRgi('ef',1002);});
  expect(await first.page.evaluate(()=>({test:EyfEmissionMode.isTest(),setTest:typeof EyfEmissionMode.setTest,sameSave:fixtureSave===guardarRgi,keys:Object.keys(localStorage).sort()}))).toEqual({test:false,setTest:'undefined',sameSave:true,keys:['fixture.rgi.bav','fixture.rgi.ef']});
  await expect(first.page.locator('#eyf-emission-mode')).toHaveCount(0);await expect(first.page.locator('#eyf-emission-mode-style')).toHaveCount(0);
  expect(await first.page.evaluate(()=>fixtureCalls.saved)).toEqual([{key:'ef',value:1002}]);await first.page.close();
  const second=await setup(browser);expect(await second.page.evaluate(()=>EyfEmissionMode.isTest())).toBe(false);await expect(second.page.locator('#eyf-test-mode')).toHaveCount(0);await second.page.close();
});

test('una interfaz anterior de pruebas se retira y avisa producción una sola vez',async({browser})=>{
  const {page}=await setup(browser);
  await page.evaluate(()=>{
    window.fixtureModes=[];document.addEventListener('eyf:emission-mode',event=>fixtureModes.push(event.detail.test));
    window.EyfEmissionMode={isTest:()=>true,mount:()=>{}};
    const panel=document.createElement('section');panel.id='eyf-emission-mode';panel.textContent='MODO PRUEBA';document.body.append(panel);
    const style=document.createElement('style');style.id='eyf-emission-mode-style';document.head.append(style);
  });
  await page.addScriptTag({path:join(root,'generador/modo-emision.js')});await page.evaluate(()=>EyfEmissionMode.mount());
  expect(await page.evaluate(()=>({test:EyfEmissionMode.isTest(),events:fixtureModes}))).toEqual({test:false,events:[false]});
  await expect(page.locator('#eyf-emission-mode')).toHaveCount(0);await expect(page.locator('#eyf-emission-mode-style')).toHaveCount(0);await page.close();
});

test('la transición de una versión anterior libera también su contador de Rgi',async({browser})=>{
  const {page}=await setup(browser);
  await page.evaluate(()=>{
    let test=true;const save=guardarRgi;
    window.guardarRgi=(...args)=>{if(!test)return save(...args);};
    window.fixtureModes=[];document.addEventListener('eyf:emission-mode',event=>fixtureModes.push(event.detail.test));
    window.EyfEmissionMode={isTest:()=>test,setTest:value=>{test=value;document.dispatchEvent(new CustomEvent('eyf:emission-mode',{detail:{test}}));return test;}};
  });
  await page.addScriptTag({path:join(root,'generador/modo-emision.js')});await page.evaluate(()=>{EyfEmissionMode.mount();guardarRgi('ef',1002);});
  expect(await page.evaluate(()=>({test:EyfEmissionMode.isTest(),events:fixtureModes,saved:fixtureCalls.saved}))).toEqual({test:false,events:[false],saved:[{key:'ef',value:1002}]});
  await expect(page.locator('#eyf-emission-mode')).toHaveCount(0);await page.close();
});
