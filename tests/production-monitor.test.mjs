import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,existsSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {verificarProduccion,vigilarConReintentos,guardarInformeExterno,upsertIncident,ISSUE_MARKER} from '../scripts/verificar-produccion.mjs';
const b64=n=>Buffer.alloc(n).toString('base64'),secret='github_pat_SYNTHETIC_MUST_NOT_LEAK';
function fixture({missingIndex=false,duplicateRgi=false,malformedEnvelope=false,retired=false,nullAnulados=false,headers=true,failSite=false,corruptJSON=false,wrongBytes=false,redirect=false,pending=false,treeFail=false,wrongLot=false,legacyCollision=false}={}){
 const data={
  'data/DEMO.json':{lote:'DEMO',creado:'2026-12-10T00:00:00Z',registros:{AAAA:{n:'NOMBRE SINTÉTICO NO REGISTRAR',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-10',i:'INSTRUCTOR',r:'Rgi.1001'}}},
  'data/AB12.v2.json':{v:2,lote:'AB12',creado:'2026-12-10T00:00:00Z',registros:{A123:{iv:malformedEnvelope?'AA==':b64(12),data:b64(32)}}},
  'data/AB12.indice.json':{v:2,lote:'AB12',registros:{A123:{r:duplicateRgi?'Rgi.1001':'Rgi.1002'}}},
  'data/anulados.json':nullAnulados?null:{version:1,anulados:{}}
 };
 if(retired)data['data/0WGM.json']={...data['data/DEMO.json'],lote:'0WGM'};
 if(wrongLot){data['data/AB12.v2.json'].lote='ZZZZ';data['data/AB12.indice.json'].lote='ZZZZ';}
 if(legacyCollision){
  data['data/AB12.json']=structuredClone(data['data/DEMO.json']);data['data/AB12.json'].lote='AB12';
  delete data['data/AB12.json'].registros.AAAA.r;delete data['data/AB12.indice.json'].registros.A123.r;
 }
 const text=Object.fromEntries(Object.entries(data).map(([path,value])=>[path,JSON.stringify(value)]));
 const tree=Object.entries(text).filter(([path])=>!missingIndex||!path.endsWith('.indice.json')).map(([path,value])=>({path,mode:'100644',type:'blob',sha:createHash('sha1').update('blob '+Buffer.byteLength(value)+'\0'+value).digest('hex')}));
 const calls=[];
 const fetcher=async(raw,options)=>{
  const url=new URL(raw);calls.push({url:raw,method:options.method||'GET',authorization:options.headers?.Authorization,redirect:options.redirect,signal:options.signal});
  if(url.hostname==='api.github.com')return treeFail?new Response('',{status:503}):Response.json({truncated:false,tree});
  const cf=url.hostname==='grupo-eyf.pages.dev';
  if(cf&&pending)return new Promise(()=>{});
  if(cf&&failSite)throw new Error(secret+' HTTP response content must never appear');
  if(cf&&redirect)return new Response('',{status:302,headers:{Location:'https://evil.invalid/?token='+secret}});
  const path=url.pathname.replace(/^\/verificar\//,'/').slice(1);
  if(path===''||path==='generador/'){
   const h={'Content-Type':'text/html'};
   if(headers&&cf)Object.assign(h,{'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"object-src 'none'; frame-ancestors 'none'",'Permissions-Policy':'microphone=()','Content-Security-Policy-Report-Only':"default-src 'none'"});
   return new Response('<!doctype html><title>E&F</title>',{headers:h});
  }
  if(cf&&corruptJSON&&path==='data/AB12.v2.json')return new Response('{'+secret,{headers:{'Content-Type':'application/json'}});
  if(cf&&wrongBytes&&path==='data/AB12.indice.json')return new Response(text[path]+' ',{headers:{'Content-Type':'application/json'}});
  return Object.hasOwn(text,path)?new Response(text[path],{headers:{'Content-Type':'application/json'}}):new Response('',{status:404});
 };
 return {fetcher,calls};
}
test('vigilancia: dos sedes, un árbol API y solo GET; no envía el token a los sitios',async()=>{
 const f=fixture(),report=await verificarProduccion({fetcher:f.fetcher,githubToken:secret});
 assert.equal(report.ok,true);assert.equal(f.calls.filter(x=>new URL(x.url).hostname==='api.github.com').length,1);assert.ok(f.calls.every(x=>x.method==='GET'&&x.redirect==='error'));
 assert.ok(f.calls.filter(x=>new URL(x.url).hostname!=='api.github.com').every(x=>x.authorization===undefined));assert.ok(!JSON.stringify(report).includes(secret));
});
for(const [option,code]of [['corruptJSON','JSON'],['missingIndex','PAIR'],['duplicateRgi','RGI_DUPLICATE'],['malformedEnvelope','SCHEMA'],['retired','RETIRED'],['nullAnulados','ANULADOS'],['wrongBytes','CONTENT_MISMATCH'],['treeFail','HTTP']])test('vigilancia: detecta '+option+' sin filtrar respuestas',async()=>{
 const f=fixture({[option]:true}),report=await verificarProduccion({fetcher:f.fetcher});assert.equal(report.ok,false);assert.ok(report.errors.some(x=>x.code===code));assert.ok(!JSON.stringify(report).includes(secret));assert.ok(!JSON.stringify(report).includes('NOMBRE SINTÉTICO'));
});
test('vigilancia: una sede caída no impide comprobar la otra',async()=>{
 const f=fixture({failSite:true}),report=await verificarProduccion({fetcher:f.fetcher});assert.equal(report.ok,false);assert.ok(report.errors.every(x=>x.site==='cloudflare'));assert.ok(f.calls.some(x=>x.url.includes('github.io/verificar/data/DEMO.json')));assert.ok(!JSON.stringify(report).includes(secret));
});

test('identificador del lote: rechaza una pareja coherente cuyo lote no coincide con el nombre del archivo',async()=>{
 const report=await verificarProduccion({fetcher:fixture({wrongLot:true}).fetcher});
 assert.equal(report.ok,false);assert.ok(report.errors.some(entry=>entry.code==='SCHEMA'&&entry.path==='data/AB12.v2.json'));
 assert.ok(!report.errors.some(entry=>entry.code==='CONTENT_MISMATCH'),'Las huellas de los fixtures deben coincidir: el defecto es el identificador.');
});
test('colisión de formatos: rechaza legado y v2 con el mismo lote aunque ambos omitan Rgi',async()=>{
 const report=await verificarProduccion({fetcher:fixture({legacyCollision:true}).fetcher});
 assert.equal(report.ok,false);assert.ok(report.errors.some(entry=>entry.code==='SCHEMA'));
 assert.ok(!report.errors.some(entry=>entry.code==='RGI_DUPLICATE'),'La colisión no debe depender de números Rgi.');
});
test('vigilancia: encabezados de Cloudflare se exigen solo al activar la bandera; GitHub no los necesita',async()=>{
 assert.equal((await verificarProduccion({fetcher:fixture({headers:false}).fetcher,expectCloudflareHeaders:false})).ok,true);
 const missing=await verificarProduccion({fetcher:fixture({headers:false}).fetcher,expectCloudflareHeaders:true});assert.equal(missing.ok,false);assert.ok(missing.errors.every(x=>x.site==='cloudflare'&&x.code==='HEADERS'));
 assert.equal((await verificarProduccion({fetcher:fixture().fetcher,expectCloudflareHeaders:true})).ok,true);
});
test('vigilancia: redirecciones y tiempos agotados cierran la consulta sin contenido sensible',async()=>{
 const redirected=await verificarProduccion({fetcher:fixture({redirect:true}).fetcher});assert.ok(redirected.errors.some(x=>x.code==='REDIRECT'));assert.ok(!JSON.stringify(redirected).includes(secret));
 const f=fixture({pending:true}),timed=await verificarProduccion({fetcher:f.fetcher,timeoutMs:5});assert.ok(timed.errors.some(x=>x.code==='TIMEOUT'));assert.ok(f.calls.every(x=>x.signal.aborted));
});
test('aviso puro: crea uno, deduplica el mismo fallo y actualiza el existente',()=>{
 const report={v:1,ok:false,errors:[{site:'cloudflare',path:'data/AB12.v2.json',code:'HTTP'}]},first=upsertIncident([],report);assert.equal(first.action,'create');assert.ok(first.body.includes(ISSUE_MARKER));
 const issue={number:12,state:'open',body:first.body,user:{type:'Bot'}};
 assert.deepEqual(upsertIncident([issue],report),{action:'none',number:12});
 const changed=upsertIncident([issue],{...report,errors:[{site:'github',path:'data/anulados.json',code:'JSON'}]});assert.equal(changed.action,'update');assert.equal(changed.number,12);
  const reopened=upsertIncident([{...issue,state:'closed'}],report);assert.equal(reopened.action,'update');assert.equal(reopened.number,12);assert.equal(reopened.state,'open');
 assert.deepEqual(upsertIncident([issue],{v:1,ok:true,errors:[]}),{action:'none'});
});
test('aviso puro: ignora marcadores de usuarios y elimina campos, rutas o códigos inyectados',()=>{
 const bad={v:1,ok:false,errors:[{site:secret,path:'data/'+secret+'.json',code:secret,body:secret}],token:secret};
 const issue={number:3,state:'open',body:ISSUE_MARKER,user:{type:'User'}},plan=upsertIncident([issue],bad);
 assert.equal(plan.action,'create');assert.ok(!JSON.stringify(plan).includes(secret));assert.ok(plan.body.includes('repository/tree')||plan.body.includes('data/'));
});
test('workflow: cada seis horas, permisos separados y sin dependencia de Actions de terceros',()=>{
 const source=readFileSync(new URL('../.github/workflows/vigilar-produccion.yml',import.meta.url),'utf8');
 assert.ok(source.includes("cron: '17 */6 * * *'"));assert.ok(source.includes('issues: write'));assert.ok(source.includes("vars.EXPECT_CLOUDFLARE_HEADERS || 'false'"));
 assert.ok(source.includes('persist-credentials: false'));assert.ok(source.includes("needs.comprobar.result == 'failure'"));assert.equal((source.match(/uses:/g)||[]).length,4);
});

test('gracia CLI: una propagación temporal se recupera antes de generar un aviso',async()=>{
 const calls=[],waits=[];
 const report=await vigilarConReintentos({
  check:async({signal})=>{calls.push(signal);return calls.length===1?{v:1,ok:false,errors:[{site:'cloudflare',path:'data/AB12.v2.json',code:'CONTENT_MISMATCH'}]}:{v:1,ok:true,errors:[]};},
  wait:async(ms)=>{waits.push(ms);}
 });
 assert.equal(report.ok,true);assert.equal(report.attempts,2);assert.deepEqual(report.errors,[]);assert.deepEqual(waits,[30000]);assert.equal(upsertIncident([],report).action,'none');
});
test('gracia CLI: un fallo persistente se informa solo tras tres intentos y dos esperas de30s',async()=>{
 let checks=0;const waits=[];
 const report=await vigilarConReintentos({check:async()=>{checks++;return {v:1,ok:false,errors:[{site:'github',path:'data/anulados.json',code:'HTTP'}]};},wait:async ms=>{waits.push(ms);}});
 assert.equal(checks,3);assert.equal(report.attempts,3);assert.deepEqual(waits,[30000,30000]);assert.equal(report.ok,false);assert.equal(upsertIncident([],report).action,'create');
});
test('gracia CLI: el presupuesto global cancela lecturas y no supera dos minutos',async()=>{
 const f=fixture({pending:true});
 const result=await vigilarConReintentos({fetcher:f.fetcher,budgetMs:10,timeoutMs:1000,wait:async()=>{}});
 assert.equal(result.ok,false);assert.ok(result.errors.some(entry=>entry.code==='TIMEOUT'));assert.ok(f.calls.every(call=>call.signal.aborted));assert.equal(result.attempts,1);
 await assert.rejects(vigilarConReintentos({budgetMs:120000}),/Límites/);
 await assert.rejects(vigilarConReintentos({attempts:4}),/Límites/);
});

function outputFixture(){
 const root=mkdtempSync(join(tmpdir(),'eyf-monitor-output-')),checkout=join(root,'checkout'),outside=join(root,'runner-temp');mkdirSync(checkout);mkdirSync(outside);
 return {root,checkout,outside,clean:()=>{assert.ok(resolve(root).startsWith(resolve(tmpdir())+sep));rmSync(root,{recursive:true,force:true});}};
}
test('informe: crea una salida externa sanitizada y no sobrescribe archivos existentes',()=>{
 const f=outputFixture();try{
  const file=join(f.outside,'report.json'),report={v:1,ok:true,errors:[],token:secret};
  guardarInformeExterno(report,file,{checkoutRoot:f.checkout});const original=readFileSync(file,'utf8');assert.equal(JSON.parse(original).ok,true);assert.ok(!original.includes(secret));
  assert.throws(()=>guardarInformeExterno(report,file,{checkoutRoot:f.checkout}));assert.equal(readFileSync(file,'utf8'),original);
 }finally{f.clean();}
});
test('informe: rechaza una ruta dentro del checkout y conserva un lote existente',()=>{
 const f=outputFixture();try{
  const data=join(f.checkout,'data');mkdirSync(data);const existing=join(data,'DEMO.json'),fresh=join(data,'new.json');writeFileSync(existing,'LOTE SINTÉTICO INMUTABLE');
  for(const file of [existing,fresh])assert.throws(()=>guardarInformeExterno({v:1,ok:true,errors:[]},file,{checkoutRoot:f.checkout}),/fuera del repositorio/);
  assert.equal(readFileSync(existing,'utf8'),'LOTE SINTÉTICO INMUTABLE');assert.equal(existsSync(fresh),false);
 }finally{f.clean();}
});
test('informe: resuelve el padre real y rechaza un enlace de directorio hacia el checkout',()=>{
 const f=outputFixture();try{
  const link=join(f.outside,'alias');symlinkSync(f.checkout,link,'junction');
  assert.throws(()=>guardarInformeExterno({v:1,ok:true,errors:[]},join(link,'report.json'),{checkoutRoot:f.checkout}),/fuera del repositorio/);
  assert.equal(existsSync(join(f.checkout,'report.json')),false);
 }finally{f.clean();}
});
