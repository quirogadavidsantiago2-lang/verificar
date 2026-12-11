import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {crearManifiesto,verificarRespaldo} from '../scripts/verificar-respaldo.mjs';
const script=resolve(import.meta.dirname,'../scripts/verificar-respaldo.mjs');
const b64=n=>Buffer.alloc(n).toString('base64');
const envelope=()=>({v:1,alg:'AES-GCM',salt:b64(16),iv:b64(12),data:b64(32)});
const legacy={lote:'BK01',creado:'2026-12-10T00:00:00Z',registros:{A123:{n:'PERSONA SINTÉTICA DE RESPALDO',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'10 de diciembre de 2026',i:'INSTRUCTOR',r:'Rgi.1001'}}};
function fixture(){
 const temp=mkdtempSync(join(tmpdir(),'eyf-backup-fixture-')),publico=join(temp,'publico'),privado=join(temp,'privado'),manifest=join(temp,'manifest.json');
 const put=(root,path,value)=>{const target=join(root,path);mkdirSync(resolve(target,'..'),{recursive:true});writeFileSync(target,typeof value==='string'?value:JSON.stringify(value));};
 put(publico,'data/BK01.json',legacy);
 put(publico,'data/BK02.v2.json',{v:2,lote:'BK02',creado:'2026-12-10T00:00:00Z',registros:{B123:{iv:b64(12),data:b64(32)}}});
 put(publico,'data/BK02.indice.json',{v:2,lote:'BK02',registros:{B123:{r:'Rgi.1002'}}});
 put(publico,'data/anulados.json',{version:1,anulados:{}});
 put(privado,'generador/carga.eyf',{v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:600000,payload:b64(64)});
 put(privado,'biblioteca/entradas/BK02.eyf',envelope());put(privado,'biblioteca/archivos/BK02.eyf',envelope());
 const clean=()=>{assert.ok(resolve(temp).startsWith(resolve(tmpdir())+sep));rmSync(temp,{recursive:true,force:true});};
 return {temp,publico,privado,manifest,put,clean};
}
test('respaldo: restaura dos repositorios Git desde mirrors locales temporales y comprueba el manifiesto externo',()=>{
 const f=fixture();try{
  crearManifiesto(f.publico,f.privado,f.manifest);
  const restored=[];
  for(const [index,source]of [f.publico,f.privado].entries()){
   execFileSync('git',['init','-q',source]);execFileSync('git',['-C',source,'add','.']);
   execFileSync('git',['-C',source,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture sintética']);
   const mirror=join(f.temp,'mirror-'+index+'.git'),destination=join(f.temp,'restaurado-'+index);
   execFileSync('git',['clone','--mirror','--no-hardlinks',source,mirror],{stdio:'pipe'});
   execFileSync('git',['-C',mirror,'fsck','--full'],{stdio:'pipe'});
   execFileSync('git',['clone','--no-hardlinks',mirror,destination],{stdio:'pipe'});restored.push(destination);
  }
  assert.deepEqual(verificarRespaldo(...restored,f.manifest),{archivosPublicos:4,archivosPrivados:3,parejas:1});
  const text=readFileSync(f.manifest,'utf8');assert.ok(!text.includes(legacy.registros.A123.n));assert.ok(!text.includes(f.temp));assert.ok(!text.includes('payload'));
 }finally{f.clean();}
});
test('respaldo: detecta corrupción de bytes cifrados aunque el sobre siga siendo JSON válido',()=>{
 const f=fixture();try{crearManifiesto(f.publico,f.privado,f.manifest);f.put(f.privado,'biblioteca/archivos/BK02.eyf',{...envelope(),data:Buffer.alloc(32,1).toString('base64')});assert.throws(()=>verificarRespaldo(f.publico,f.privado,f.manifest),/SHA-256/);}finally{f.clean();}
});
for(const issue of ['indexMissing','duplicateRgi','retired','invalidJSON','privatePair','privateEnvelope','publicPrivateMaterial','extraFile'])test('respaldo: rechaza '+issue,()=>{
 const f=fixture();try{
  crearManifiesto(f.publico,f.privado,f.manifest);
  if(issue==='indexMissing')rmSync(join(f.publico,'data/BK02.indice.json'));
  if(issue==='duplicateRgi')f.put(f.publico,'data/BK02.indice.json',{v:2,lote:'BK02',registros:{B123:{r:'Rgi.1001'}}});
  if(issue==='retired')f.put(f.publico,'data/0WGM.json',{...legacy,lote:'0WGM'});
  if(issue==='invalidJSON')f.put(f.publico,'data/BK01.json','{');
  if(issue==='privatePair')rmSync(join(f.privado,'biblioteca/archivos/BK02.eyf'));
  if(issue==='privateEnvelope')f.put(f.privado,'biblioteca/archivos/BK02.eyf',{...envelope(),iv:'AA=='});
  if(issue==='publicPrivateMaterial')f.put(f.publico,'generador/carga.eyf',envelope());
  if(issue==='extraFile')f.put(f.publico,'README.md','archivo inesperado');
  assert.throws(()=>verificarRespaldo(f.publico,f.privado,f.manifest));
 }finally{f.clean();}
});
test('respaldo: no sobrescribe manifiestos ni permite guardarlos dentro de los repositorios',()=>{
 const f=fixture();try{crearManifiesto(f.publico,f.privado,f.manifest);const original=readFileSync(f.manifest);assert.throws(()=>crearManifiesto(f.publico,f.privado,f.manifest));assert.deepEqual(readFileSync(f.manifest),original);assert.throws(()=>crearManifiesto(f.publico,f.privado,join(f.publico,'manifest.json')),/fuera/);}finally{f.clean();}
});
test('respaldo: manifiesto manipulado no acepta rutas escapadas y CLI no imprime datos personales',()=>{
 const f=fixture();try{
  crearManifiesto(f.publico,f.privado,f.manifest);const manifest=JSON.parse(readFileSync(f.manifest));manifest.repositorios.privado[0].path='../fuera';f.put(f.temp,'manifest.json',manifest);
  assert.throws(()=>verificarRespaldo(f.publico,f.privado,f.manifest),/formato incompatible/);
  f.put(f.publico,'data/BK01.json','{ PERSONA-QUE-NO-DEBE-APARECER');
  const result=spawnSync(process.execPath,[script,f.publico,f.privado,f.manifest],{encoding:'utf8'});
  assert.equal(result.status,1);assert.ok(!(result.stdout+result.stderr).includes('PERSONA-QUE-NO-DEBE-APARECER'));
 }finally{f.clean();}
});
