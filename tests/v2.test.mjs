import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,sep} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import * as rules from '../scripts/reglas-datos.mjs';
import '../generador/registros-v2.js';
import {validarNuevos} from '../scripts/validate-new-data.mjs';
import {validateLibraryHistory} from '../scripts/biblioteca-inmutable.mjs';
globalThis.EyfDataRules=rules;
const v2=globalThis.EyfRecordsV2,base='https://example.test/verificar/';
const row={n:'Persona sintética',d:'***123',c:'Curso sintético',h:'8',l:'Ciudad',f:'8 de diciembre de 2026',i:'Instructor',r:'Rgi.1002'};
const lot=()=>({lote:'TEST',creado:'2026-12-08T12:00:00Z',registros:{P001:{...row},P002:{...row,n:'Segunda persona',r:'Rgi.1003'}}});
const bytes64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function decrypt(entry,url,code=new URL(url).searchParams.get('c')){
  const secret=new URLSearchParams(new URL(url).hash.slice(1)).get('k');
  const key=await crypto.subtle.importKey('raw',bytes64(secret.replace(/-/g,'+').replace(/_/g,'/')+'='),'AES-GCM',false,['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes64(entry.iv),additionalData:new TextEncoder().encode('E&F certificado v2|'+code)},key,bytes64(entry.data))));
}
function fixture(t){const temp=resolve(tmpdir()),root=mkdtempSync(join(temp,'eyf-v2-'));t.after(()=>{assert.ok(root.startsWith(temp+sep));rmSync(root,{recursive:true,force:true});});return root;}
function gitFixture(t){
  const root=fixture(t),run=(args,options={})=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],...options}).trim(),git=(...args)=>run(args);
  const put=(path,value)=>{const sha=run(['hash-object','-w','--stdin'],{input:JSON.stringify(value)});git('update-index','--add','--cacheinfo','100644,'+sha+','+path);};
  const commit=()=>{git('commit','-m','fixture sintética');return git('rev-parse','HEAD');};
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');put('fixture.json',{});const initial=commit();
  return {root,git,put,commit,initial};
}
test('v2: cifra cada persona, publica solo sobres e índice Rgi y usa fragmento de 43 caracteres',async()=>{
  const original=lot(),result=await v2.seal(original,base);
  assert.deepEqual(v2.validatePublic(result.payload,result.index),[]);
  assert.deepEqual(await decrypt(result.payload.registros.P001,result.urls.P001),original.registros.P001);
  assert.deepEqual(await decrypt(result.payload.registros.P002,result.urls.P002),original.registros.P002);
  assert.notEqual(new URL(result.urls.P001).hash,new URL(result.urls.P002).hash);
  for(const [id,url] of Object.entries(result.urls)){const parsed=new URL(url);assert.equal(parsed.search,'?c=TEST-'+id);assert.match(parsed.hash,/^#k=[A-Za-z0-9_-]{43}$/);}
  const publicJSON=JSON.stringify({payload:result.payload,index:result.index});
  for(const value of [row.n,row.d,row.c,row.i,new URL(result.urls.P001).hash.slice(3)])assert.equal(publicJSON.includes(value),false);
  assert.equal(JSON.stringify(original),JSON.stringify(lot()),'No modifica los registros originales.');
});
test('v2: no cruza persona/lote y rechaza clave o cifrado alterados',async()=>{
  const r=await v2.seal(lot(),base);
  await assert.rejects(decrypt(r.payload.registros.P001,r.urls.P002));
  await assert.rejects(decrypt(r.payload.registros.P001,r.urls.P001,'OTRO-P001'));
  const altered={...r.payload.registros.P001,data:btoa('x'.repeat(32))};await assert.rejects(decrypt(altered,r.urls.P001));
});
test('v2: valida antes de cifrar y no acepta URLs peligrosas',async()=>{
  const bad=lot();bad.registros.P001.d='123456789';await assert.rejects(v2.seal(bad,base));
  for(const url of ['javascript:alert(1)','https://user:pass@example.test/','https://example.test/?token=secret','https://example.test/#secret','https://example.test/verificar','http://example.test/'])await assert.rejects(v2.seal(lot(),url));
  const result=await v2.seal(lot(),'http://127.0.0.1/');assert.match(result.urls.P001,/^http:\/\/127\.0\.0\.1\//);
  const saved=globalThis.EyfDataRules;delete globalThis.EyfDataRules;try{await assert.rejects(v2.seal(lot(),base),/reglas/);}finally{globalThis.EyfDataRules=saved;}
});
test('v2: esquema estricto, Rgi uniforme y cifrado acotado',async()=>{
  const r=await v2.seal(lot(),base);
  for(const mutate of [x=>x.payload.nombre='no',x=>x.index.registros.P001.n='no',x=>x.payload.registros.P001.key='no',x=>x.payload.registros.P001.iv=btoa('x'),x=>x.payload.registros.P001.data=btoa('x'.repeat(v2.MAX_CIPHER+1)),x=>delete x.index.registros.P002,x=>x.index.registros.P002.r='Rgi.1002',x=>x.index.registros.P002={},x=>x.payload.creado='2026-02-30T12:00:00Z']){
    const clone=structuredClone(r);mutate(clone);assert.ok(v2.validatePublic(clone.payload,clone.index).length);
  }
  const large=lot();large.registros.P001.c='x'.repeat(v2.MAX_PLAIN);await assert.rejects(v2.seal(large,base),/tamaño/);
  const noRgi=lot();for(const row of Object.values(noRgi.registros))delete row.r;const clean=await v2.seal(noRgi,base);assert.deepEqual(v2.validatePublic(clean.payload,clean.index),[]);
});
test('v2 CLI: pareja válida; detecta Rgi duplicado con lote antiguo y formato paralelo',async t=>{
  const root=fixture(t),data=join(root,'data');mkdirSync(data);const r=await v2.seal(lot(),base);
  writeFileSync(join(data,'TEST.v2.json'),JSON.stringify(r.payload));writeFileSync(join(data,'TEST.indice.json'),JSON.stringify(r.index));
  const check=()=>spawnSync(process.execPath,[resolve(import.meta.dirname,'../scripts/validate-data.mjs'),data],{encoding:'utf8'});
  let result=check();assert.equal(result.status,0,result.stdout+result.stderr);
  const legacy={lote:'OTRO',creado:lot().creado,registros:{P003:{...row}}};writeFileSync(join(data,'OTRO.json'),JSON.stringify(legacy));assert.equal(check().status,1);
  rmSync(join(data,'OTRO.json'));writeFileSync(join(data,'TEST.json'),JSON.stringify(lot()));assert.equal(check().status,1);
});
test('v2 Git: alta cifrada válida e inmutable y anulaciones sobre índice existente',async t=>{
  const f=gitFixture(t),r=await v2.seal(lot(),base);f.put('data/TEST.v2.json',r.payload);f.put('data/TEST.indice.json',r.index);const published=f.commit();
  assert.equal(validarNuevos(f.initial,'HEAD',{cwd:f.root}),1);assert.deepEqual(validateLibraryHistory(f.initial,'HEAD',{cwd:f.root}),{removedLots:0});
  f.put('data/anulados.json',{version:1,anulados:{'TEST-P001':{fecha:lot().creado,motivo:'Prueba sintética'}}});f.commit();assert.deepEqual(validateLibraryHistory(published,'HEAD',{cwd:f.root}),{removedLots:0});
  r.payload.registros.P001.data=btoa('x'.repeat(32));f.put('data/TEST.v2.json',r.payload);f.commit();assert.throws(()=>validarNuevos(published,'HEAD',{cwd:f.root}),/modificar/);assert.throws(()=>validateLibraryHistory(published,'HEAD',{cwd:f.root}),/data\//);
});
test('v2 Git: retirar biblioteca conserva payload e índice intactos',async t=>{
  const f=gitFixture(t),r=await v2.seal(lot(),base),envelope={v:1,alg:'AES-GCM',salt:btoa('s'.repeat(16)),iv:btoa('i'.repeat(12)),data:btoa('c'.repeat(32))};
  f.put('data/TEST.v2.json',r.payload);f.put('data/TEST.indice.json',r.index);f.put('biblioteca/entradas/TEST.eyf',envelope);f.put('biblioteca/archivos/TEST.eyf',envelope);const published=f.commit();
  f.git('update-index','--force-remove','--','biblioteca/entradas/TEST.eyf','biblioteca/archivos/TEST.eyf');f.commit();
  assert.deepEqual(validateLibraryHistory(published,'HEAD',{cwd:f.root}),{removedLots:1});
  r.index.registros.P001.r='Rgi.9000';f.put('data/TEST.indice.json',r.index);f.commit();assert.throws(()=>validateLibraryHistory(published,'HEAD',{cwd:f.root}),/data\//);
});
test('política privada: bloquea la pestaña antigua y conserva la política revisada',async t=>{
  const f=gitFixture(t),policy={version:1,bibliotecaPrivada:true,nuevosLotesCifrados:true};f.put('config/seguridad.json',policy);const initial=f.commit();
  const old=lot();old.lote='OTRO';f.put('data/OTRO.json',old);f.commit();assert.throws(()=>validarNuevos(initial,'HEAD',{cwd:f.root}),/política exige/);
  f.git('update-index','--force-remove','--','data/OTRO.json');const r=await v2.seal(lot(),base);f.put('data/TEST.v2.json',r.payload);f.put('data/TEST.indice.json',r.index);f.commit();assert.equal(validarNuevos(initial,'HEAD',{cwd:f.root}),1);
  f.put('config/seguridad.json',{...policy,nuevosLotesCifrados:false});f.commit();assert.throws(()=>validateLibraryHistory(initial,'HEAD',{cwd:f.root}),/manifiestos revisados/);
});
test('política privada: no admite archivos de biblioteca en el árbol público',t=>{
  const root=fixture(t),library=join(root,'biblioteca');mkdirSync(join(root,'config'));mkdirSync(library);mkdirSync(join(library,'entradas'));mkdirSync(join(library,'archivos'));
  writeFileSync(join(root,'config','seguridad.json'),JSON.stringify({version:1,bibliotecaPrivada:true,nuevosLotesCifrados:true}));
  const envelope={v:1,alg:'AES-GCM',salt:btoa('s'.repeat(16)),iv:btoa('i'.repeat(12)),data:btoa('c'.repeat(32))};
  for(const dir of ['entradas','archivos'])writeFileSync(join(library,dir,'TEST.eyf'),JSON.stringify(envelope));
  const check=()=>spawnSync(process.execPath,[resolve(import.meta.dirname,'../scripts/validate-library.mjs'),library],{cwd:root,encoding:'utf8'});
  assert.equal(check().status,1);
  for(const dir of ['entradas','archivos'])rmSync(join(library,dir,'TEST.eyf'));const result=check();assert.equal(result.status,0,result.stdout+result.stderr);
});
