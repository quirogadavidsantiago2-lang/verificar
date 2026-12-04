import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../..');
async function setup(page,failure=''){
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4173/')?r.fulfill({contentType:'text/html',body:'<!doctype html><body>Transporte sintético</body>'}):r.abort());
  await page.goto('/');await page.addScriptTag({path:root+'/vendor/qrcode-generator.js'});await page.addScriptTag({path:root+'/generador/puente.js'});
  await page.evaluate(failure=>{
    const main='a'.repeat(40),branch='c'.repeat(40),archived='d'.repeat(40),tree='b'.repeat(40),newtree='e'.repeat(40);
    const state=window.transport={writes:[],blobs:{},files:[],main:false,batch:null,head:branch,branch:'',failure};let counter=1;
    const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
    const content=value=>({encoding:'base64',content:btoa(unescape(encodeURIComponent(JSON.stringify(value))))});
    const files=()=>[{path:'data/'+state.batch.lote+'.json',type:'blob',mode:'100644',sha:'f'.repeat(40)},...state.files];
    const fetcher=async(input,init={})=>{
      const url=new URL(input),path=decodeURIComponent(url.pathname).replace('/repos/quirogadavidsantiago2-lang/verificar',''),method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
      if(method!=='GET')state.writes.push({path,method,body});
      if(url.hostname.endsWith('github.io'))return state.main?response(state.batch):response({},404);
      if(path===''&&method==='GET')return response({default_branch:'main',permissions:{push:true}});
      if(path==='/git/ref/heads/main')return response({object:{sha:state.main?state.head:main}});
      if(path.startsWith('/git/ref/heads/certificados/'))return response({object:{sha:state.head}});
      if(path.startsWith('/git/commits/')&&method==='GET')return response({tree:{sha:path.endsWith(main)?tree:newtree}});
      if(path.startsWith('/git/trees/')&&method==='GET')return response({truncated:false,tree:path.endsWith(tree)&&!state.main?[]:files()});
      if(path==='/git/refs'&&method==='POST'){state.branch=body.ref.slice(11);return response({object:{sha:main}},201);}
      if(path.startsWith('/contents/data/')&&method==='PUT'){state.batch=JSON.parse(decodeURIComponent(escape(atob(body.content))));return response({content:{sha:'f'.repeat(40)},commit:{sha:branch}},201);}
      if(path.startsWith('/contents/data/')&&method==='GET')return state.batch?response(content(state.batch)):response({},404);
      if(path==='/git/blobs'&&method==='POST'){if(failure==='upload')return response({},403);const sha=(counter++).toString(16).padStart(40,'0');state.blobs[sha]=JSON.parse(body.content);return response({sha},201);}
      if(path.startsWith('/git/blobs/')&&method==='GET'){const id=path.split('/').at(-1);return response(content(id==='f'.repeat(40)?state.batch:state.blobs[id]));}
      if(path==='/git/trees'&&method==='POST'){state.files=body.tree;return response({sha:newtree},201);}
      if(path==='/git/commits'&&method==='POST')return response({sha:archived},201);
      if(path.startsWith('/git/refs/heads/certificados/')&&method==='PATCH'){state.head=body.sha;if(failure==='readback')state.files=[];return response({object:{sha:body.sha}});}
      if(path.startsWith('/compare/'))return response({status:'ahead',behind_by:0,files:files().map(f=>({filename:f.path,status:'added'}))});
      if(path.endsWith('/check-runs'))return response({check_runs:[{name:'validar',head_sha:state.head,app:{slug:'github-actions'},status:'completed',conclusion:failure==='ci'?'failure':'success'}]});
      if(path==='/git/refs/heads/main'&&method==='PATCH'){if(body.force!==false)throw Error('force');state.main=true;if(failure==='mainMissing')state.files=[];return response({object:{sha:state.head}});}
      throw Error('Unexpected synthetic API '+method+' '+path);
    };
    window.bridge=CertBridge.create({fetch:fetcher,pollMs:0,pollAttempts:1});bridge.mount();bridge.setToken('github_pat_TESTONLY000000');
    window.envelope={v:1,alg:'AES-GCM',salt:btoa('s'.repeat(16)),iv:btoa('i'.repeat(12)),data:btoa('c'.repeat(32))};
  },failure);
}
const row={n:'Persona sintética',d:'***123',c:'Prueba',h:'8',l:'Tunja',f:'2026-12-04',i:'Prueba',r:'Rgi.1'};
test('transporte real: lote y dos sobres nuevos, CI de la misma revisión y recuperación sin regenerar',async({page})=>{
  await setup(page);await page.evaluate(async row=>{window.batch=await bridge.prepare([row]);await bridge.publish(batch);window.saved=await bridge.stageArchive(batch,envelope,envelope);window.delivered=false;bridge.waitForPublication(batch).then(()=>window.delivered=true);},row);
  await expect.poll(()=>page.evaluate(()=>transport.main)).toBe(true);expect(await page.evaluate(()=>delivered)).toBe(false);
  await expect(page.locator('#certbridge-check')).toBeEnabled();await page.evaluate(()=>bridge.checkPublicationNow());await expect.poll(()=>page.evaluate(()=>delivered)).toBe(true);
  const details=await page.evaluate(async()=>({saved,files:await bridge.listLibrary(),envelope:await bridge.readLibraryFile(saved.filePath),writes:transport.writes,ids:batch.codes.map(x=>x.code)}));
  expect(details.files).toHaveLength(1);expect(details.envelope.alg).toBe('AES-GCM');
  expect(details.writes.filter(x=>x.path==='/git/blobs')).toHaveLength(2);
  for(const write of details.writes.filter(x=>x.path==='/git/blobs'))expect(Object.keys(JSON.parse(write.body.content)).sort()).toEqual(['alg','data','iv','salt','v']);
  const before=details.writes.length;
  expect(await page.evaluate(async()=>{const resumed=await bridge.resumeArchived({lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros}});return resumed.codes.map(x=>x.code);})).toEqual(details.ids);
  expect(await page.evaluate(()=>transport.writes.length)).toBe(before);
});
for(const failure of ['upload','readback','ci'])test('bloquea publicación ante fallo de '+failure,async({page})=>{
  await setup(page,failure);await page.evaluate(async row=>{window.batch=await bridge.prepare([row]);await bridge.publish(batch);window.failed=false;try{await bridge.stageArchive(batch,envelope,envelope);await bridge.waitForPublication(batch);}catch{window.failed=true;}},row);
  expect(await page.evaluate(()=>failed)).toBe(true);expect(await page.evaluate(()=>transport.main)).toBe(false);
});
test('recuperación cancelada no publica ni descarga',async({page})=>{
  await setup(page);const error=await page.evaluate(async row=>{const batch=await bridge.prepare([row]);await bridge.publish(batch);await bridge.stageArchive(batch,envelope,envelope);const meta={lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros}};transport.blobs[transport.files[0].sha]={...envelope,data:btoa('different ciphertext')};const controller=new AbortController();controller.abort();try{await bridge.resumeArchived(meta,batch.branch,null,{signal:controller.signal});}catch(e){return e.message;}},row);
  expect(error).toMatch(/cancelada/);expect(await page.evaluate(()=>transport.main)).toBe(false);
});
test('no entrega si main contiene el lote pero falta su copia cifrada',async({page})=>{
  await setup(page,'mainMissing');await page.evaluate(async row=>{window.batch=await bridge.prepare([row]);await bridge.publish(batch);await bridge.stageArchive(batch,envelope,envelope);window.failed=false;window.delivered=false;bridge.waitForPublication(batch).then(()=>window.delivered=true,()=>window.failed=true);},row);
  await expect.poll(()=>page.evaluate(()=>transport.main)).toBe(true);await expect(page.locator('#certbridge-check')).toBeEnabled();await page.evaluate(()=>bridge.checkPublicationNow());
  await expect.poll(()=>page.evaluate(()=>failed)).toBe(true);expect(await page.evaluate(()=>delivered)).toBe(false);
});
test('un segundo archivo diferente no reemplaza la copia existente',async({page})=>{
  await setup(page);const result=await page.evaluate(async row=>{const batch=await bridge.prepare([row]);await bridge.publish(batch);await bridge.stageArchive(batch,envelope,envelope);const before=transport.writes.length;try{await bridge.stageArchive(batch,envelope,{...envelope,data:btoa('x'.repeat(32))});return {error:false};}catch(e){return {error:e.message,writes:transport.writes.length-before};}},row);
  expect(result.error).toMatch(/No se sobrescribirá/);expect(result.writes).toBe(0);
});
