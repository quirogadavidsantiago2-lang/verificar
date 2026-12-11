import {test,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pngDataURLCode} from './artifact-qr.mjs';

const root=resolve(import.meta.dirname,'../..'),prefix='/repos/quirogadavidsantiago2-lang/verificar';
const token='github_pat_TESTONLY000000000000',baseURL='https://quirogadavidsantiago2-lang.github.io/verificar/';
const people=Array.from({length:10},(_,index)=>({n:'PERSONA PRIVADA SINTÉTICA '+(index+1),d:'***'+(100+index),c:'CURSO SINTÉTICO',h:'8',l:'Ciudad',f:'9 de diciembre de 2026',i:'INSTRUCTOR SINTÉTICO',r:'Rgi.'+(1006+index)}));
const digest=value=>createHash('sha1').update(value).digest('hex');
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64');

// This mock is intentionally independent of the legacy transport fixture. Every
// request is intercepted and every write stays in memory, including main advance.
async function mockV2GitHub(page,options={}){
  const legacy={lote:'DEMO',creado:'2026-12-02T00:00:00Z',registros:{AAAA:{n:'Histórico sintético',d:'***001',c:'Curso',h:'8',l:'Ciudad',f:'2026-12-02',i:'Instructor',r:'Rgi.1001'}}};
  const protectedSeed={v:2,lote:'HIST',creado:'2026-12-08T12:00:00Z',registros:{BBBB:{iv:Buffer.alloc(12).toString('base64'),data:Buffer.alloc(32).toString('base64')}}};
  const protectedIndex={v:2,lote:'HIST',registros:{BBBB:{r:'Rgi.1005'}}};
  const initial=new Map([['data/DEMO.json',legacy],['data/HIST.v2.json',protectedSeed],['data/HIST.indice.json',protectedIndex]]);
  const blobs=new Map(),commits=new Map(),trees=new Map(),branches=new Map();let revision=0;
  const state={writes:[],requests:[],unexpected:[],main:false,pages:false,checks:[],initialPaths:[...initial.keys()]};
  function tree(files){const id=digest('tree-'+(++revision));trees.set(id,new Map(files));return id;}
  function commit(files){const id=digest('commit-'+(++revision));commits.set(id,{tree:tree(files),files:new Map(files)});return id;}
  let mainHead=commit(initial);
  function fileSha(value){const body=JSON.stringify(value),sha=digest('blob '+Buffer.byteLength(body)+'\0'+body);blobs.set(sha,value);return sha;}
  function filesFor(ref='main'){if(ref==='main')return commits.get(mainHead).files;const head=branches.get(ref)?.head||ref;return commits.get(head)?.files;}
  const content=value=>({type:'file',encoding:'base64',content:encode(value),sha:fileSha(value)});
  state.mainFiles=()=>new Map(commits.get(mainHead).files);
  state.changePublishedIndex=lote=>{const files=new Map(commits.get(mainHead).files),name='data/'+lote+'.indice.json',value=structuredClone(files.get(name));value.registros[Object.keys(value.registros)[0]].r='Rgi.999999';files.set(name,value);mainHead=commit(files);};
  state.branchFiles=()=>[...branches.values()].map(branch=>new Map(commits.get(branch.head).files));
  await page.route('https://api.github.com/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=decodeURIComponent(url.pathname),method=req.method();
    state.requests.push({method,path,search:url.search});let status=200,json;
    if(path===prefix+'/git/ref/heads/main'&&method==='GET')json={object:{sha:mainHead,type:'commit'}};
    else if(path.startsWith(prefix+'/git/ref/heads/')&&method==='GET'){
      const branch=branches.get(path.slice((prefix+'/git/ref/heads/').length));json=branch?{object:{sha:branch.head,type:'commit'}}:null;if(!json)status=404;
    }else if(path.startsWith(prefix+'/git/commits/')&&method==='GET'){
      const value=commits.get(path.split('/').at(-1));json=value?{tree:{sha:value.tree}}:null;if(!json)status=404;
    }else if(path.startsWith(prefix+'/git/trees/')&&method==='GET'){
      const files=trees.get(path.split('/').at(-1));json=files?{truncated:false,tree:[...files].map(([name,value])=>({path:name,type:'blob',mode:'100644',sha:fileSha(value),size:Buffer.byteLength(JSON.stringify(value))}))}:null;if(!json)status=404;
    }else if(path.startsWith(prefix+'/git/blobs/')&&method==='GET'){
      const value=blobs.get(path.split('/').at(-1));json=value?content(value):null;if(!json)status=404;
    }else if(path===prefix+'/git/refs'&&method==='POST'){
      const body=req.postDataJSON();assert.notEqual(body.ref,'refs/heads/main');assert.equal(body.sha,mainHead);
      const name=body.ref.replace('refs/heads/','');branches.set(name,{head:mainHead});state.writes.push({method,path,body});json={ref:body.ref,object:{sha:mainHead}};status=201;
    }else if(path.startsWith(prefix+'/contents/data/')&&method==='PUT'){
      const body=req.postDataJSON(),name=path.slice((prefix+'/contents/').length),branch=branches.get(body.branch);assert.ok(branch);assert.notEqual(body.branch,'main');assert.equal(body.sha,undefined);
      const value=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));state.writes.push({method,path,body});
      if(options.failIndex&&name.endsWith('.indice.json')){status=403;json={message:'Synthetic index failure'};}
      else{const files=new Map(commits.get(branch.head).files);assert.equal(files.has(name),false);files.set(name,value);branch.head=commit(files);json={content:{path:name,sha:fileSha(value)},commit:{sha:branch.head}};status=201;}
    }else if(path.startsWith(prefix+'/contents/data/')&&method==='GET'){
      const name=path.slice((prefix+'/contents/').length),ref=url.searchParams.get('ref')||'main',value=filesFor(ref)?.get(name);
      if(value){let answer=value;if(options.badReadbackIndex&&name.endsWith('.indice.json')&&name!=='data/HIST.indice.json'&&ref!=='main'){answer=structuredClone(value);answer.registros[Object.keys(answer.registros)[0]].r='Rgi.999999';}json=content(answer);}else{status=404;json={message:'Not Found'};}
    }else if(path.startsWith(prefix+'/compare/')&&method==='GET'){
      const [before,head]=path.slice((prefix+'/compare/').length).split('...'),previous=commits.get(before)?.files,current=commits.get(head)?.files;assert.ok(previous&&current);
      json={status:'ahead',behind_by:0,files:[...current].filter(([name])=>!previous.has(name)).map(([filename])=>({filename,status:'added'}))};
    }else if(path.includes('/check-runs')&&method==='GET'){
      assert.equal(req.headers().authorization,undefined);const head=path.split('/commits/')[1].split('/')[0];state.checks.push(head);json={check_runs:[{name:'validar',head_sha:head,app:{slug:'github-actions'},status:'completed',conclusion:options.failedCI?'failure':'success'}]};
    }else if(path===prefix+'/git/refs/heads/main'&&method==='PATCH'){
      const body=req.postDataJSON();assert.equal(body.force,false);assert.ok(commits.has(body.sha));state.writes.push({method,path,body});mainHead=body.sha;state.main=true;state.pages=!options.holdPages;json={object:{sha:mainHead}};
    }else{state.unexpected.push({method,path});status=500;json={message:'Unexpected synthetic request'};}
    await route.fulfill({status,json:json||{message:'Not Found'},headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.route('https://quirogadavidsantiago2-lang.github.io/**',async route=>{
    const path=new URL(route.request().url()).pathname.replace('/verificar/',''),value=state.pages?filesFor('main').get(path):null;
    let answer=value;if(value&&state.badPagesIndex&&path.endsWith('.indice.json')){answer=structuredClone(value);answer.registros[Object.keys(answer.registros)[0]].r='Rgi.999999';}
    await route.fulfill(answer?{json:answer}:{status:404,body:'Not Found'});
  });
  return state;
}
async function harness(page,options={}){
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4174/')?route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><h1>Prueba sintética v2</h1></body></html>'}):route.abort('blockedbyclient'));
  const api=await mockV2GitHub(page,options);await page.goto('http://127.0.0.1:4174/');
  const rules=readFileSync(join(root,'scripts/reglas-datos.mjs'),'utf8').replace(/^export\s+/gm,'');
  await page.addScriptTag({content:'(function(){'+rules+'\nwindow.EyfDataRules=Object.freeze({validarLoteNuevo,validarRegistroNuevo});})();'});
  for(const script of ['vendor/qrcode-generator.js','generador/registros-v2.js','generador/puente.js'])await page.addScriptTag({path:join(root,script)});
  await page.evaluate(({token,baseURL})=>{window.bridge=CertBridge.create({pollMs:10,pollAttempts:10,config:{privacyVersion:2,publicationMode:'automatic',baseURL}});bridge.mount();bridge.setToken(token);},{token,baseURL});return api;
}
function validatePair(payload,index){
  const parent=resolve(tmpdir()),dir=mkdtempSync(join(parent,'eyf-browser-v2-'));
  try{writeFileSync(join(dir,payload.lote+'.v2.json'),JSON.stringify(payload));writeFileSync(join(dir,payload.lote+'.indice.json'),JSON.stringify(index));const result=spawnSync(process.execPath,[join(root,'scripts/validate-data.mjs'),dir],{cwd:dir,encoding:'utf8'});expect(result.status,result.stdout+result.stderr).toBe(0);}
  finally{assert.ok(dir.startsWith(parent+sep));rmSync(dir,{recursive:true,force:true});}
}

test('v2 real del puente: diez personas, dos archivos públicos, QR y Rgi desde índice cifrado',async({page})=>{
  const api=await harness(page);expect(await page.evaluate(()=>bridge.suggestNextRgi())).toBe(1006);
  const result=await page.evaluate(async rows=>{const batch=await bridge.prepare(rows);window.delivered=false;await bridge.publish(batch);await bridge.waitForPublication(batch);window.delivered=true;return {lote:batch.lote,payload:batch.publicPayload,index:batch.publicIndex,codes:batch.codes};},people);
  expect(await page.evaluate(()=>window.delivered)).toBe(true);expect(api.main).toBe(true);expect(api.unexpected).toEqual([]);expect(api.checks.length).toBeGreaterThan(0);
  const additions=[...api.mainFiles()].filter(([name])=>!api.initialPaths.includes(name));expect(additions.map(([name])=>name).sort()).toEqual(['data/'+result.lote+'.indice.json','data/'+result.lote+'.v2.json']);
  validatePair(result.payload,result.index);expect(Object.keys(result.payload.registros)).toHaveLength(10);expect(Object.keys(result.index.registros)).toHaveLength(10);
  const publicData=JSON.stringify(additions),httpRequests=JSON.stringify(api.requests);const keys=[];
  for(const item of result.codes){expect(pngDataURLCode(item.qrDataUrl)).toBe(item.url);const url=new URL(item.url);expect(url.search).toBe('?c='+item.code);expect(url.hash).toMatch(/^#k=[A-Za-z0-9_-]{43}$/);keys.push(url.hash);expect(publicData).not.toContain(url.hash.slice(3));expect(httpRequests).not.toContain(url.hash.slice(3));}
  expect(new Set(keys).size).toBe(10);for(const row of people){expect(publicData).not.toContain(row.n);expect(publicData).not.toContain(row.d);expect(publicData).not.toContain(row.i);}
  expect(await page.evaluate(()=>bridge.suggestNextRgi())).toBe(1016);
  expect(api.writes.filter(write=>write.method==='PUT')).toHaveLength(2);expect(api.writes.filter(write=>write.method==='PATCH')).toHaveLength(1);
});
for(const scenario of ['failIndex','badReadbackIndex','failedCI'])test('v2 bloquea certificados ante '+scenario,async({page})=>{
  const api=await harness(page,{[scenario]:true});const message=await page.evaluate(async rows=>{window.delivered=false;try{const batch=await bridge.prepare(rows);await bridge.publish(batch);await bridge.waitForPublication(batch);window.delivered=true;return 'unexpected success';}catch(error){return error.message;}},people);
  expect(message).not.toBe('unexpected success');expect(await page.evaluate(()=>window.delivered)).toBe(false);expect(api.main).toBe(false);expect(api.writes.filter(write=>write.method==='PATCH')).toHaveLength(0);expect(api.unexpected).toEqual([]);
  expect([...api.mainFiles().keys()]).toEqual(api.initialPaths);
});
for(const timing of ['antes de publicar','después de publicar'])for(const target of ['índice','enlace'])test('v2 rechaza alterar '+target+' '+timing,async({page})=>{
  const api=await harness(page);const message=await page.evaluate(async({rows,timing,target})=>{
    const batch=await bridge.prepare(rows);window.delivered=false;
    if(timing==='después de publicar')await bridge.publish(batch);
    const id=Object.keys(batch.registros)[0];
    if(target==='índice')batch.publicIndex.registros[id].r='Rgi.900001';
    else batch.verificationUrls[id]=batch.verificationUrls[id].replace(/#k=.*/,'#k='+'A'.repeat(43));
    try{if(timing==='antes de publicar')await bridge.publish(batch);await bridge.waitForPublication(batch);window.delivered=true;return 'unexpected success';}catch(error){return error.message;}
  },{rows:people,timing,target});
  expect(message).not.toBe('unexpected success');expect(await page.evaluate(()=>window.delivered)).toBe(false);expect(api.main).toBe(false);expect(api.writes.filter(write=>write.method==='PATCH')).toHaveLength(0);expect(api.unexpected).toEqual([]);
  if(timing==='antes de publicar')expect(api.writes).toEqual([]);
  else expect(api.writes.filter(write=>write.method==='PUT')).toHaveLength(2);
});

async function publishedMetadata(page){
  return page.evaluate(async rows=>{
    const batch=await bridge.prepare(rows);await bridge.publish(batch);await bridge.waitForPublication(batch);
    return {lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros},publicPayload:batch.publicPayload,publicIndex:batch.publicIndex,verificationUrls:batch.verificationUrls};
  },people);
}
test('recuperación publicada v2 bloquea índice distinto en main aunque el payload siga idéntico',async({page})=>{
  const api=await harness(page),meta=await publishedMetadata(page),before=api.writes.length;
  api.changePublishedIndex(meta.lote);
  const result=await page.evaluate(async meta=>{try{await bridge.resumeArchived(meta,null,null,{privateArchive:true});return {delivered:true};}catch(error){return {delivered:false,message:error.message};}},meta);
  expect(result.delivered).toBe(false);expect(result.message).not.toBe('');expect(api.writes).toHaveLength(before);expect(api.unexpected).toEqual([]);
});

test('recuperación espera el índice exacto de Pages y continúa cuando se actualiza',async({page})=>{
  const api=await harness(page),meta=await publishedMetadata(page),before=api.writes.length;api.badPagesIndex=true;
  await page.evaluate(meta=>{window.recoveryDelivered=false;window.recoveryError='';window.recoveryPromise=bridge.resumeArchived(meta,null,null,{privateArchive:true}).then(()=>{recoveryDelivered=true;},error=>{recoveryError=error.message;});},meta);
  await expect(page.locator('#certbridge-status')).toContainText('índice exacto');
  expect(await page.evaluate(()=>recoveryDelivered)).toBe(false);expect(await page.evaluate(()=>recoveryError)).toBe('');
  api.badPagesIndex=false;await page.evaluate(()=>bridge.checkPublicationNow());await expect.poll(()=>page.evaluate(()=>recoveryDelivered)).toBe(true);
  expect(api.writes).toHaveLength(before);expect(api.unexpected).toEqual([]);
});

test('recuperación publicada desde Cloudflare conserva los enlaces y claves originales de GitHub',async({page})=>{
  const api=await harness(page),meta=await publishedMetadata(page),before=api.writes.length;
  await page.route('https://grupo-eyf.pages.dev/**',route=>{
    const path=new URL(route.request().url()).pathname.slice(1),value=api.mainFiles().get(path);
    return route.fulfill(value?{json:value}:{status:404});
  });
  const result=await page.evaluate(async meta=>{
    const other=CertBridge.create({pollMs:10,pollAttempts:10,config:{privacyVersion:2,baseURL:'https://grupo-eyf.pages.dev/'}});
    const recovered=await other.resumeArchived(meta,null,null,{privateArchive:true});return recovered.codes;
  },meta);
  expect(result).toHaveLength(10);for(const item of result){expect(item.url).toBe(meta.verificationUrls[item.registro]);expect(pngDataURLCode(item.qrDataUrl)).toBe(item.url);}
  expect(api.writes).toHaveLength(before);expect(api.unexpected).toEqual([]);
});

test('recuperación rechaza un clon del dominio antes de consultar o entregar el archivo',async({page})=>{
  const api=await harness(page),meta=await publishedMetadata(page),beforeWrites=api.writes.length,beforeReads=api.requests.length;
  for(const id of Object.keys(meta.verificationUrls))meta.verificationUrls[id]=meta.verificationUrls[id].replace('https://quirogadavidsantiago2-lang.github.io/verificar/','https://grupo-eyf.pages.dev.evil.test/');
  const message=await page.evaluate(async meta=>{try{await bridge.resumeArchived(meta,null,null,{privateArchive:true});return 'unexpected success';}catch(error){return error.message;}},meta);
  expect(message).toContain('enlace de recuperación');expect(api.requests).toHaveLength(beforeReads);expect(api.writes).toHaveLength(beforeWrites);
});
