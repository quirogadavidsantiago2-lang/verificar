import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {validarNuevos} from '../scripts/validate-new-data.mjs';
import {validateLibraryHistory} from '../scripts/biblioteca-inmutable.mjs';

const contextScript=resolve(import.meta.dirname,'../scripts/contexto-validacion.mjs');
const guardScript=resolve(import.meta.dirname,'../scripts/lotes-inmutables.sh');
const branch='certificados/lote-NUEV-AAAA';
const row={n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-09',i:'INSTRUCTOR',r:'Rgi.1001'};
const published={lote:'OLDD',creado:'2026-12-09T00:00:00Z',registros:{A123:row}};
const payload={v:2,lote:'NUEV',creado:'2026-12-09T00:00:00Z',registros:{B234:{iv:Buffer.alloc(12,1).toString('base64'),data:Buffer.alloc(32,2).toString('base64')}}};
const index={v:2,lote:'NUEV',registros:{B234:{r:'Rgi.1002'}}};
function fixture(t){
  const parent=resolve(tmpdir()),root=mkdtempSync(join(parent,'eyf-batch-context-'));
  t.after(()=>{assert.ok(root.startsWith(parent+sep));rmSync(root,{recursive:true,force:true});});
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
  const put=(path,value)=>{const sha=execFileSync('git',['hash-object','-w','--stdin'],{cwd:root,encoding:'utf8',input:typeof value==='string'?value:JSON.stringify(value),stdio:['pipe','pipe','pipe']}).trim();git('update-index','--add','--cacheinfo','100644,'+sha+','+path);};
  const commit=message=>{git('commit','-m',message);return git('rev-parse','HEAD');};
  git('init','-q','--initial-branch=main');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
  put('data/OLDD.json',published);const main=commit('lote publicado sintético');git('update-ref','refs/remotes/origin/main',main);
  const context=(before,{ref='refs/heads/'+branch,event='push',prBase=''}={})=>{
    const result=spawnSync(process.execPath,[contextScript],{cwd:root,encoding:'utf8',env:{...process.env,EVENT_NAME:event,GITHUB_REF:ref,GITHUB_OUTPUT:'',BEFORE_SHA:before,PR_BASE_SHA:prBase}});
    return {...result,values:Object.fromEntries(result.stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>{const i=line.indexOf('=');return[line.slice(0,i),line.slice(i+1)];}))};
  };
  const guard=(base,head='HEAD')=>spawnSync(process.env.SH_EXECUTABLE||'sh',[guardScript.replaceAll('\\','/'),base,head],{cwd:root,encoding:'utf8'});
  const split=()=>{git('checkout','-b',branch);put('data/NUEV.v2.json',payload);const partial=commit('crear payload nuevo');put('data/NUEV.indice.json',index);const head=commit('completar índice nuevo');return {partial,head};};
  return {root,git,put,commit,main,context,guard,split};
}

test('CI de lote: dos commits de payload e índice se comparan con main publicado, no con BEFORE parcial',t=>{
  const f=fixture(t),{partial,head}=f.split(),result=f.context(partial);
  assert.equal(result.status,0,result.stderr);assert.equal(result.values.base,f.main);assert.equal(result.values.head,head);assert.equal(result.values.solo_datos,'true');
  assert.throws(()=>validarNuevos(partial,head,{cwd:f.root}),/modificar un lote v2 anterior/,'La base parcial reproduce el fallo de producción.');
  assert.equal(validarNuevos(result.values.base,head,{cwd:f.root}),1);
  assert.deepEqual(validateLibraryHistory(result.values.base,head,{cwd:f.root}),{removedLots:0});
  const guard=f.guard(result.values.base,head);assert.equal(guard.status,0,guard.stdout+guard.stderr);
});

test('CI de lote: cambiar un lote ya publicado sigue bloqueado aunque el BEFORE contenga ese cambio',t=>{
  const f=fixture(t);f.git('checkout','-b',branch);
  f.put('data/OLDD.json',{...published,registros:{A123:{...row,n:'CAMBIO NO AUTORIZADO'}}});const before=f.commit('alteración sintética prohibida');
  f.put('data/NUEV.v2.json',payload);f.commit('payload nuevo');f.put('data/NUEV.indice.json',index);const head=f.commit('índice nuevo');
  const result=f.context(before);assert.equal(result.status,0,result.stderr);assert.equal(result.values.base,f.main);
  assert.throws(()=>validarNuevos(result.values.base,head,{cwd:f.root}),/modificar un lote anterior/);
  assert.throws(()=>validateLibraryHistory(result.values.base,head,{cwd:f.root}),/data\//);
  const guard=f.guard(result.values.base,head);assert.notEqual(guard.status,0,guard.stdout+guard.stderr);
});

test('CI de lote: sin origin/main falla cerrado aunque BEFORE sea un commit válido',t=>{
  const f=fixture(t),{partial}=f.split();f.git('update-ref','-d','refs/remotes/origin/main');
  const result=f.context(partial);assert.notEqual(result.status,0);assert.doesNotMatch(result.stdout,/base=[a-f0-9]{40}/);
});

test('CI de main: conserva BEFORE y no lo sustituye por merge-base de origin/main',t=>{
  const f=fixture(t);f.put('nota.txt','primera modificación sintética');const before=f.commit('primera actualización de main');
  f.put('nota.txt','segunda modificación sintética');const head=f.commit('segunda actualización de main');
  const result=f.context(before,{ref:'refs/heads/main'});
  assert.equal(result.status,0,result.stderr);assert.equal(result.values.base,before);assert.notEqual(result.values.base,f.main);assert.equal(result.values.head,head);assert.equal(result.values.solo_datos,'false');
});

test('CI de rama actualizada: BEFORE ya no alcanzable usa la base común publicada',t=>{
  const f=fixture(t),name='dependabot/npm_and_yarn/paquete-ficticio';f.git('checkout','-b',name);
  f.put('package.json','{"private":true}');const head=f.commit('actualización sintética de dependencia');
  const result=f.context('f'.repeat(40),{ref:'refs/heads/'+name});
  assert.equal(result.status,0,result.stderr);assert.equal(result.values.base,f.main);assert.equal(result.values.head,head);assert.equal(result.values.solo_datos,'false');
});

test('CI de rama: recuperar base ausente no permite editar lotes publicados',t=>{
  const f=fixture(t);f.git('checkout','-b','revision-codigo');
  f.put('data/OLDD.json',{...published,registros:{A123:{...row,n:'CAMBIO PROHIBIDO'}}});const head=f.commit('alteración sintética');
  const result=f.context('f'.repeat(40),{ref:'refs/heads/revision-codigo'});
  assert.equal(result.status,0,result.stderr);assert.equal(result.values.base,f.main);
  assert.throws(()=>validarNuevos(result.values.base,head,{cwd:f.root}),/modificar un lote anterior/);
  assert.notEqual(f.guard(result.values.base,head).status,0);
});

test('CI de rama: sin BEFORE disponible ni origin/main falla cerrado',t=>{
  const f=fixture(t);f.git('checkout','-b','revision-codigo');f.put('nota.txt','fixture');f.commit('nota');f.git('update-ref','-d','refs/remotes/origin/main');
  const result=f.context('f'.repeat(40),{ref:'refs/heads/revision-codigo'});
  assert.notEqual(result.status,0);assert.doesNotMatch(result.stdout,/base=[a-f0-9]{40}/);
});

for(const scenario of ['main','tag','pull_request'])test('CI '+scenario+': una referencia explícita inexistente nunca se sustituye',t=>{
  const f=fixture(t);f.put('nota.txt','fixture');f.commit('nota');
  const result=f.context('f'.repeat(40),{ref:scenario==='tag'?'refs/tags/v1':'refs/heads/main',event:scenario==='pull_request'?'pull_request':'push',prBase:'f'.repeat(40)});
  assert.notEqual(result.status,0);assert.doesNotMatch(result.stdout,/base=[a-f0-9]{40}/);
});
