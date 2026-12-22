import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {cloudFixture,libraryPage,originalBytes} from './vault-harness.mjs';

function numberingCloud(options={}){
  const cloud=cloudFixture(options),original=cloud.call;
  Object.assign(cloud,{nextRgi:1006,prepared:[],published:[],waited:[],delivered:[]});
  cloud.call=async request=>{
    const {method,args=[]}=request;
    if(method==='suggestNextRgi')return cloud.nextRgi;
    if(method==='prepare'){
      const records=args[0],lote='T'+String(cloud.prepared.length+1).padStart(3,'0');
      const batch={lote,creado:'2026-12-04T12:00:00Z',registros:Object.fromEntries(records.map((r,i)=>['R'+String(i+1).padStart(3,'0'),r])),branch:'certificados/lote-'+lote+'-AAAA'};
      cloud.prepared.push(batch);return batch;
    }
    if(method==='publish'){cloud.published.push(args[0]);return args[0];}
    if(method==='waitForPublication'){
      cloud.waited.push(args[0]);if(options.failPages)throw Error('Pages aún no confirma los registros.');
      const numbers=Object.values(args[0].registros).map(r=>Number(r.r?.replace('Rgi.',''))).filter(Number.isSafeInteger);
      if(numbers.length)cloud.nextRgi=Math.max(cloud.nextRgi,...numbers.map(n=>n+1));return args[0];
    }
    if(method==='deliver'){cloud.delivered.push(args);return;}
    return original(request);
  };
  return cloud;
}

async function numberingPage(browserOrContext,cloud){
  const page=await libraryPage(browserOrContext,cloud);
  await page.evaluate(()=>{
    document.querySelector('.wrap').insertAdjacentHTML('beforeend','<div id="wrapRegNormal"><input id="regInicio" value="1"></div><div><input id="regInicioBavaria" value="1"></div>');
    Object.assign(window,{regInicioInput:document.querySelector('#regInicio'),regInicioBavariaInput:document.querySelector('#regInicioBavaria'),incluirRegBavaria:{checked:true},currentTemplate:'normal',generating:false,
      horasInput:{value:'20'},ciudadInput:{value:'Tunja'},instructorNombreInput:{value:'INSTRUCTOR FICTICIO'},cursoInput:{value:'BRIGADAS DE PRUEBA'},
      monthNames:['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],templateNames:{normal:'E&F',bavaria:'Bavaria',bolivar:'Bolívar',bomberos:'Bomberos'},
      courseDate:()=>({valid:true,day:4,second:null,month:12,year:2026}),updateLivePreview:()=>{},setStatus:()=>{},
      leerRgi:key=>Number(sessionStorage.getItem('fixture.rgi.'+key)||0),guardarRgi:(key,value)=>sessionStorage.setItem('fixture.rgi.'+key,String(value)),
      downloadCertificate:(blob,name)=>window.__cloudVaultCall({method:'deliver',args:[name,blob.size]}),
    });
    for(const method of ['suggestNextRgi','prepare','publish','waitForPublication'])CertBridge[method]=(...args)=>window.__cloudVaultCall({method,args});
    CertBridge.mount=()=>{};
  });
  await page.addScriptTag({path:resolve(import.meta.dirname,'../../generador/reglas-datos.js')});
  await page.addScriptTag({path:process.env.VAULT_EXPERIENCE_SCRIPT||resolve(import.meta.dirname,'../../generador/experiencia.js')});
  await page.addScriptTag({path:process.env.VAULT_INTEGRATION_SCRIPT||resolve(import.meta.dirname,'../../generador/integracion.js')});
  await page.evaluate(()=>{window.bridgeNormalizePptx=async blob=>blob;});
  return page;
}

async function begin(page,count=10){
  await page.evaluate(count=>{window.fixtureEmission=bridgeBeginEmission(Array.from({length:count},(_,i)=>['PERSONA FICTICIA '+(i+1),'***'+String(i+1).padStart(3,'0')]));},count);
  await expect(page.locator('#eyf-confirm')).toBeVisible();
}

async function finish(page){
  return page.evaluate(async content=>{
    const batch=await fixtureEmission;
    try{await bridgeFinishEmission(batch,new Blob([Uint8Array.from(content)]),'Certificados_Prueba.pptx');return {ok:true};}
    catch(error){return {ok:false,error:error.message};}
  },[...originalBytes]);
}

test('Rgi automático: diez certificados continúan y otro equipo comienza en el siguiente sin escribirlo',async({browser})=>{
  const cloud=numberingCloud(),context=await browser.newContext(),page=await numberingPage(context,cloud);
  await expect(page.locator('#regInicio')).toHaveAttribute('readonly','');
  await begin(page,10);await expect(page.locator('#eyf-confirm-details')).toContainText('Rgi.1006 a Rgi.1015');
  await page.locator('#eyf-confirm-submit').click();
  expect((await finish(page)).ok).toBe(true);
  expect(Object.values(cloud.prepared[0].registros).map(r=>r.r)).toEqual(Array.from({length:10},(_,i)=>'Rgi.'+(1006+i)));
  await expect(page.locator('#regInicio')).toHaveValue('1016');await expect(page.locator('#regInicioBavaria')).toHaveValue('1016');
  expect(cloud.delivered).toHaveLength(1);await context.close();
  const next=await browser.newContext(),remote=await numberingPage(next,cloud);
  await begin(remote,1);await expect(remote.locator('#eyf-confirm-details')).toContainText('Rgi.1016 a Rgi.1016');
  await remote.locator('#eyf-confirm-submit').click();expect((await finish(remote)).ok).toBe(true);
  expect(Object.values(cloud.prepared[1].registros)[0].r).toBe('Rgi.1016');expect(cloud.stages).toHaveLength(2);await next.close();
});

test('cancelar la confirmación no crea registros ni archivos en la nube',async({browser})=>{
  const cloud=numberingCloud(),page=await numberingPage(browser,cloud);
  await begin(page,3);await page.locator('#eyf-confirm-cancel').click();
  expect(await page.evaluate(()=>fixtureEmission)).toBeNull();
  expect(cloud.prepared).toHaveLength(0);expect(cloud.published).toHaveLength(0);expect(cloud.stages).toHaveLength(0);expect(cloud.delivered).toHaveLength(0);await page.close();
});

for(const failure of ['failUpload','failPages'])test('no entrega certificados si falla '+failure,async({browser})=>{
  const cloud=numberingCloud({[failure]:true}),page=await numberingPage(browser,cloud);
  await begin(page,3);await page.locator('#eyf-confirm-submit').click();
  expect((await finish(page)).ok).toBe(false);expect(cloud.delivered).toHaveLength(0);
  if(failure==='failUpload')expect(cloud.waited).toHaveLength(0);
  expect(await page.evaluate(()=>leerRgi('ef'))).toBe(0);await page.close();
});
