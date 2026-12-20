import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {validarRegistroNuevo,validarLoteNuevo,fechaCursoValida,fechaISOValida,validarAnulados} from '../scripts/reglas-datos.mjs';
import {validarNuevos} from '../scripts/validate-new-data.mjs';
import {validateLibraryHistory} from '../scripts/biblioteca-inmutable.mjs';
import {retiradaAutorizada,IDS_RETIRADOS,cargarRetirados} from '../scripts/lotes-retirados.mjs';

const row={n:'Persona sintética',d:'***123',c:'Curso',h:'8',l:'Ciudad',f:'8 de diciembre de 2026',i:'Instructor',r:'Rgi.1002'};
const lot=(id='TEST',record=row)=>({lote:id,creado:'2026-12-08T12:00:00Z',registros:{P001:{...record}}});
const revocation={fecha:'2026-12-08T12:00:00Z',motivo:'Corrección autorizada'};
function fixture(t){
  const temp=resolve(tmpdir()),root=mkdtempSync(join(temp,'eyf-new-data-'));
  t.after(()=>{assert.ok(root.startsWith(temp+sep));rmSync(root,{recursive:true,force:true});});
  const run=(args,options={})=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],...options}).trim();
  const git=(...args)=>run(args);
  const put=(path,value,mode='100644')=>{const sha=run(['hash-object','-w','--stdin'],{input:typeof value==='string'?value:JSON.stringify(value)});git('update-index','--add','--cacheinfo',`${mode},${sha},${path}`);return sha;};
  const commit=()=>{git('commit','-m','fixture sintética');return git('rev-parse','HEAD');};
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
  return {root,git,put,commit,remove:path=>git('update-index','--force-remove','--',path),check:(base,head='HEAD')=>validateLibraryHistory(base,head,{cwd:root})};
}

test('nuevas reglas: acepta fecha real española, de dos días e ISO',()=>{
  for(const value of ['29 de febrero de 2024','1 y 2 de marzo de 2026','1 y 2 de marzo 2026','2026-12-08','2026-12-08T14:00:00-05:00'])assert.equal(fechaCursoValida(value),true,value);
  for(const value of ['29 de febrero de 2025','31 de abril de 2026','1 y 31 de febrero de 2024','2026-02-30','1900-02-29','0000-01-01','2026-01-01T24:00:00Z',' AA AA 2026'])assert.equal(fechaCursoValida(value),false,value);
  assert.equal(fechaCursoValida('2000-02-29'),true);
  assert.equal(fechaISOValida('2026-12-08',true),false);
  assert.equal(fechaISOValida('2026-12-08T12:00:00',true),false);
});
test('nuevas reglas: horas deben ser decimales positivos finitos',()=>{
  for(const h of [8,'8','1,5','0.5',0.5])assert.deepEqual(validarRegistroNuevo({...row,h}),[]);
  for(const h of [0,-1,Infinity,NaN,'0','-3','Infinity','1e3','0x10',' ','dos'])assert.ok(validarRegistroNuevo({...row,h}).length);
});
test('nombres admiten puntuación y espacios y requieren texto de una línea',()=>{
  for(const n of ['José Peña','Ana  Pérez',' Ana Pérez','Ana Pérez ','Ana "Pérez"',"Ana 'Pérez'",'Ana “Pérez”','Ana & Pérez','Ana, Pérez; Jr.'])assert.deepEqual(validarRegistroNuevo({...row,n}),[]);
  for(const n of ['','  ','Ana\tPérez','Ana\u200bPérez'])assert.ok(validarRegistroNuevo({...row,n}).length);
});
test('nuevas reglas: Rgi uniforme, máscara y campos exactos',()=>{
  const batch=lot();batch.registros.P002={...row,n:'Segunda persona',r:'Rgi.1003'};assert.deepEqual(validarLoteNuevo(batch),[]);
  delete batch.registros.P002.r;assert.ok(validarLoteNuevo(batch).some(x=>x.includes('Todos')));
  delete batch.registros.P001.r;assert.deepEqual(validarLoteNuevo(batch),[]);
  assert.ok(validarRegistroNuevo({...row,d:'123456789'}).length);
  assert.ok(validarRegistroNuevo({...row,secreto:'no se publica'}).length);
});
test('anulados: claves exactas, motivo y fecha ISO reales y código existente',()=>{
  const value={version:1,anulados:{'TEST-P001':revocation}};
  assert.deepEqual(validarAnulados(value,code=>code==='TEST-P001'),[]);
  assert.ok(validarAnulados(value,()=>false).length);
  for(const entry of [{...revocation,fecha:'2026-02-30T12:00:00Z'},{...revocation,fecha:'2026-12-08'},{...revocation,motivo:''},{...revocation,motivo:'a'.repeat(501)},{...revocation,motivo:'dos\nlíneas'},{...revocation,extra:true}])assert.ok(validarAnulados({version:1,anulados:{'TEST-P001':entry}}).length);
});
test('Git: las reglas nuevas no reinterpretan un lote de la base y sí validan adiciones',t=>{
  const f=fixture(t);f.put('data/TEST.json',lot('TEST',{...row,f:'fecha histórica'}));const base=f.commit();
  f.put('data/OTRO.json',lot('OTRO'));f.commit();assert.equal(validarNuevos(base,'HEAD',{cwd:f.root}),1);
  f.put('data/MALO.json',lot('MALO',{...row,f:'2026-02-30'}));f.commit();
  assert.throws(()=>validarNuevos(base,'HEAD',{cwd:f.root}),/fecha del curso/);
});
test('Git: no admite modificar un lote previo ni reintroducir IDs retirados',t=>{
  const f=fixture(t);f.put('data/TEST.json',lot());const base=f.commit();
  f.put('data/TEST.json',lot('TEST',{...row,n:'Persona cambiada'}));f.commit();
  assert.throws(()=>validarNuevos(base,'HEAD',{cwd:f.root}),/modificar/);
  f.put('data/TEST.json',lot());f.put('data/0WGM.json',lot('0WGM'));f.commit();
  assert.throws(()=>validarNuevos(base,'HEAD',{cwd:f.root}),/retirado/);
  assert.throws(()=>f.check(base),/retirado/);
});
test('anulados Git: permite agregar y prohíbe editar o quitar una entrada',t=>{
  const f=fixture(t);const data=lot();data.registros.P002={...row,r:'Rgi.1003'};
  f.put('data/TEST.json',data);f.put('data/anulados.json',{version:1,anulados:{'TEST-P001':revocation}});const base=f.commit();
  const appended={version:1,anulados:{'TEST-P001':revocation,'TEST-P002':{...revocation,motivo:'Otra corrección'}}};f.put('data/anulados.json',appended);f.commit();assert.deepEqual(f.check(base),{removedLots:0});
  appended.anulados['TEST-P001']={...revocation,motivo:'Cambio retroactivo'};f.put('data/anulados.json',appended);f.commit();assert.throws(()=>f.check(base),/quitarse ni editarse/);
  delete appended.anulados['TEST-P001'];f.put('data/anulados.json',appended);f.commit();assert.throws(()=>f.check(base),/quitarse ni editarse/);
});
test('anulados Git: prohíbe borrado, enlace, certificado inexistente y alta ficticia',t=>{
  const f=fixture(t);f.put('data/TEST.json',lot());f.put('data/anulados.json',{version:1,anulados:{}});const base=f.commit();
  f.remove('data/anulados.json');f.commit();assert.throws(()=>f.check(base),/índice de anulaciones/);
  f.put('data/anulados.json',{version:1,anulados:{}},'120000');f.commit();assert.throws(()=>f.check(base),/regular/);
  f.put('data/anulados.json',{version:1,anulados:{'TEST-NOPE':revocation}});f.commit();assert.throws(()=>f.check(base),/inexistente/);
  f.put('data/NUEV.json',lot('NUEV'));f.put('data/anulados.json',{version:1,anulados:{'NUEV-P001':revocation}});f.commit();assert.throws(()=>f.check(base),/inexistente/);
});
test('retirada puntual: exige ID exacto, Git SHA y bytes; DEMO nunca autorizado',()=>{
  const bytes=Buffer.from('fixture sintética'),sha256=createHash('sha256').update(bytes).digest('hex'),gitSha='1'.repeat(40),manifest={'0WGM':{sha256,gitSha}};
  assert.equal(retiradaAutorizada('0WGM',gitSha,bytes,manifest),true);
  assert.equal(retiradaAutorizada('0WGM','2'.repeat(40),bytes,manifest),false);
  assert.equal(retiradaAutorizada('0WGM',gitSha,Buffer.from('cambiado'),manifest),false);
  assert.equal(retiradaAutorizada('DEMO',gitSha,bytes,{DEMO:{sha256,gitSha}}),false);
  assert.deepEqual(Object.keys(cargarRetirados()).sort(),[...IDS_RETIRADOS].sort());
});
test('Git: DEMO sigue inmutable y la excepción no autoriza datos con otra huella',t=>{
  const f=fixture(t);f.put('data/DEMO.json',lot('DEMO'));f.put('data/0WGM.json',lot('0WGM'));const base=f.commit();
  f.remove('data/0WGM.json');f.commit();assert.throws(()=>f.check(base),/no pueden modificarse ni borrarse/);
  f.remove('data/DEMO.json');f.commit();assert.throws(()=>f.check(base),/no pueden modificarse ni borrarse/);
});
test('CI: alcance con separadores NUL no confunde espacios iniciales ni omite una base inválida',t=>{
  const f=fixture(t);f.put('fixture.txt','base');const base=f.commit();
  const script=resolve(import.meta.dirname,'../scripts/contexto-validacion.mjs');
  const check=before=>spawnSync(process.execPath,[script],{cwd:f.root,encoding:'utf8',env:{...process.env,GITHUB_OUTPUT:'',EVENT_NAME:'push',BEFORE_SHA:before}});
  f.put('data/NUEV.json',lot('NUEV'));f.commit();let result=check(base);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/solo_datos=true/);
  f.put(' data/archivo.js','código fuera de data/');f.commit();result=check(base);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/solo_datos=false/);
  assert.notEqual(check('1'.repeat(40)).status,0);
});
