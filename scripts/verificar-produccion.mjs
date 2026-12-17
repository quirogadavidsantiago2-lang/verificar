#!/usr/bin/env node
// Vigilancia pública: no abre la biblioteca, no descifra datos y no registra respuestas.
import {createHash} from 'node:crypto';
import {appendFileSync,readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,dirname,basename,join,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validarAnulados} from './reglas-datos.mjs';
import {IDS_RETIRADOS} from './lotes-retirados.mjs';
import '../generador/registros-v2.js';
const REPO='quirogadavidsantiago2-lang/verificar';
const SITES=Object.freeze({cloudflare:'https://grupo-eyf.pages.dev/',github:'https://quirogadavidsantiago2-lang.github.io/verificar/'});
export const ISSUE_MARKER='<!-- eyf-production-monitor:v1 -->';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const safePath=path=>['/','generador/','data/','repository/tree'].includes(path)||/^data\/(?:anulados|[A-Z0-9]{4}(?:\.(?:v2|indice))?)\.json$/.test(path);
const CODES=new Set(['NETWORK','TIMEOUT','HTTP','REDIRECT','JSON','SIZE','TREE','DATA_PATH','PAIR','CONTENT_MISMATCH','DEMO','SCHEMA','RGI_DUPLICATE','RETIRED','ANULADOS','HEADERS','HTML','INTERNAL']);
const error=(site,path,code)=>({site:['cloudflare','github','repository'].includes(site)?site:'repository',path:safePath(path)?path:'data/',code:CODES.has(code)?code:'INTERNAL'});
const hash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
async function request(fetcher,url,{timeoutMs=15000,headers={},signal}={}){
  if(signal?.aborted)return {ok:false,code:'TIMEOUT'};
  const controller=new AbortController();let timer,timedOut=false,abort;
  const deadline=new Promise((_,reject)=>{abort=()=>{timedOut=true;controller.abort();reject(new Error());};timer=setTimeout(abort,timeoutMs);signal?.addEventListener('abort',abort,{once:true});});
  try{
    const answer=await Promise.race([(async()=>{
      const response=await fetcher(url,{redirect:'error',cache:'no-store',signal:controller.signal,headers});
      if(response.redirected||response.status>=300&&response.status<400)return {ok:false,code:'REDIRECT'};
      if(!response.ok)return {ok:false,code:'HTTP'};
      const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>16*1024*1024)return {ok:false,code:'SIZE'};
      return {ok:true,bytes,headers:response.headers};
    })(),deadline]);return answer;
  }catch{return {ok:false,code:timedOut?'TIMEOUT':'NETWORK'};}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();}
}
function parse(result){if(!result.ok)return result;try{return {...result,json:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result.bytes))};}catch{return {ok:false,code:'JSON'};}}
function validLegacy(value,lote){
  if(!object(value)||value.lote!==lote||typeof value.creado!=='string'||!object(value.registros)||!Object.keys(value.registros).length)return false;
  return Object.entries(value.registros).every(([id,row])=>/^[A-Z0-9]{4}$/.test(id)&&object(row)&&['n','c','l','f','i'].every(key=>typeof row[key]==='string'&&row[key].trim())&&typeof row.d==='string'&&/^\*{3}\d{1,3}$/.test(row.d)&&(typeof row.h==='string'&&row.h.trim()||typeof row.h==='number'&&Number.isFinite(row.h))&&(!Object.hasOwn(row,'r')||/^rgi[\s.:-]*\d+$/i.test(String(row.r))));
}
function headerOK(headers,generator){
  return headers.get('x-content-type-options')==='nosniff'&&headers.get('referrer-policy')==='no-referrer'&&headers.get('x-frame-options')==='DENY'&&/frame-ancestors\s+'none'/.test(headers.get('content-security-policy')||'')&&/microphone=\(\)/.test(headers.get('permissions-policy')||'')&&(!generator||!!headers.get('content-security-policy-report-only'));
}
export async function verificarProduccion({fetcher=globalThis.fetch,expectCloudflareHeaders=false,timeoutMs=15000,githubToken='',signal}={}){
  const errors=[],add=(site,path,code)=>errors.push(error(site,path,code));
  const treeResult=parse(await request(fetcher,'https://api.github.com/repos/'+REPO+'/git/trees/main?recursive=1',{timeoutMs,signal,headers:{Accept:'application/vnd.github+json',...(githubToken?{Authorization:'Bearer '+githubToken}:{})}}));
  const expected=new Map();
  if(!treeResult.ok)add('repository','repository/tree',treeResult.code);
  else if(!object(treeResult.json)||treeResult.json.truncated!==false||!Array.isArray(treeResult.json.tree))add('repository','repository/tree','TREE');
  else for(const file of treeResult.json.tree){
    if(typeof file.path!=='string'||!file.path.startsWith('data/')||file.type==='tree')continue;
    if(!safePath(file.path)||!file.path.endsWith('.json')||file.type!=='blob'||file.mode!=='100644'||!/^[a-f0-9]{40}$/.test(file.sha||'')){add('repository','data/','DATA_PATH');continue;}
    if(expected.has(file.path))add('repository','data/','TREE');expected.set(file.path,file.sha);if(expected.size>10000){add('repository','data/','TREE');break;}
  }
  for(const required of ['data/DEMO.json','data/anulados.json'])if(treeResult.ok&&!expected.has(required))add('repository',required,'TREE');
  const paths=[...new Set(['data/DEMO.json','data/anulados.json',...expected.keys()])].sort();
  for(const path of expected.keys()){
    const match=/^data\/([A-Z0-9]{4})\.(v2|indice)\.json$/.exec(path);
    if(match&&!expected.has('data/'+match[1]+(match[2]==='v2'?'.indice':'.v2')+'.json'))add('repository',path,'PAIR');
    if(match&&match[2]==='v2'&&expected.has('data/'+match[1]+'.json'))add('repository',path,'SCHEMA');
    const id=/^data\/([A-Z0-9]{4})/.exec(path)?.[1];if(IDS_RETIRADOS.includes(id))add('repository',path,'RETIRED');
  }
  await Promise.all(Object.entries(SITES).map(async([site,base])=>{
    const loaded=new Map();let cursor=0;
    await Promise.all(Array.from({length:Math.min(4,paths.length)},async()=>{while(cursor<paths.length&&!signal?.aborted){const path=paths[cursor++],result=parse(await request(fetcher,base+path,{timeoutMs,signal}));if(!result.ok){add(site,path,result.code);continue;}if(expected.has(path)&&hash(result.bytes)!==expected.get(path))add(site,path,'CONTENT_MISMATCH');loaded.set(path,result.json);}}));
    const demo=loaded.get('data/DEMO.json');if(loaded.has('data/DEMO.json')&&(!validLegacy(demo,'DEMO')||!Object.hasOwn(demo.registros,'AAAA')))add(site,'data/DEMO.json','DEMO');
    const codes=new Set(),rgis=new Set();
    function records(rows,path,lote){
      for(const[id,row]of Object.entries(rows||{})){
        codes.add(lote+'-'+id);
        if(!row||!Object.hasOwn(row,'r'))continue;
        const match=/^rgi[\s.:-]*(\d+)$/i.exec(String(row.r));if(!match)continue;const key=BigInt(match[1]).toString();
        if(rgis.has(key))add(site,path,'RGI_DUPLICATE');rgis.add(key);
      }
    }
    for(const[path,value]of loaded){
      const legacy=/^data\/([A-Z0-9]{4})\.json$/.exec(path);
      if(legacy){if(!validLegacy(value,legacy[1]))add(site,path,'SCHEMA');else records(value.registros,path,legacy[1]);}
      const v2=/^data\/([A-Z0-9]{4})\.v2\.json$/.exec(path);
      if(v2){const index=loaded.get('data/'+v2[1]+'.indice.json');if(value?.lote!==v2[1]||index?.lote!==v2[1]||EyfRecordsV2.validatePublic(value,index).length)add(site,path,'SCHEMA');else records(index.registros,path,v2[1]);}
    }
    const anulados=loaded.get('data/anulados.json');if(loaded.has('data/anulados.json')&&validarAnulados(anulados,code=>codes.has(code)).length)add(site,'data/anulados.json','ANULADOS');
    for(const path of ['/','generador/']){
      const response=await request(fetcher,base+(path==='/'?'':path),{timeoutMs,signal});
      if(!response.ok)add(site,path,response.code);
      else if(!/text\/html/i.test(response.headers.get('content-type')||''))add(site,path,'HTML');
      else if(site==='cloudflare'&&expectCloudflareHeaders&&!headerOK(response.headers,path==='generador/'))add(site,path,'HEADERS');
    }
  }));
  if(signal?.aborted)add('repository','repository/tree','TIMEOUT');
  const unique=[...new Map(errors.map(value=>[JSON.stringify(value),value])).values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return {v:1,checkedAt:new Date().toISOString(),ok:unique.length===0,expectCloudflareHeaders:!!expectCloudflareHeaders,errorCount:unique.length,errors:unique.slice(0,100)};
}
function cleanReport(report){
  if(!object(report)||report.v!==1||typeof report.ok!=='boolean'||!Array.isArray(report.errors)||report.errors.length>10000)throw new Error('Informe de vigilancia incompatible.');
  return {ok:report.ok,errors:report.errors.map(entry=>error(entry?.site,entry?.path,entry?.code))};
}
export function guardarInformeExterno(report,path,{checkoutRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..')}={}){
  const root=realpathSync(checkoutRoot),target=join(realpathSync(dirname(resolve(path))),basename(path)),rel=relative(root,target);
  if(rel===''||!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))throw new Error('La salida debe estar fuera del repositorio de la aplicación.');
  const clean=cleanReport(report);
  const safe={v:1,checkedAt:new Date().toISOString(),ok:clean.ok,expectCloudflareHeaders:report.expectCloudflareHeaders===true,errorCount:Number.isSafeInteger(report.errorCount)?report.errorCount:clean.errors.length,errors:clean.errors.slice(0,100),...(Number.isInteger(report.attempts)&&report.attempts>=1&&report.attempts<=3?{attempts:report.attempts}:{})};
  // wx rechaza tanto archivos existentes como enlaces; nunca sobrescribe una copia.
  writeFileSync(target,JSON.stringify(safe)+'\n',{flag:'wx',mode:0o600});
}
function pause(ms,{signal}={}){
  return new Promise(resolve=>{
    let timer;
    const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',finish);resolve();};
    timer=setTimeout(finish,ms);signal?.addEventListener('abort',finish,{once:true});if(signal?.aborted)finish();
  });
}
// Solo el CLI/workflow reintenta: cada intento vuelve a leer main y ambas sedes.
// La API unitaria verificarProduccion conserva una única comprobación.
export async function vigilarConReintentos({check=verificarProduccion,wait=pause,attempts=3,delayMs=30000,budgetMs=110000,...options}={}){
  if(!Number.isInteger(attempts)||attempts<1||attempts>3||!Number.isFinite(delayMs)||delayMs<0||delayMs>30000||!Number.isFinite(budgetMs)||budgetMs<=0||budgetMs>110000)throw new Error('Límites de vigilancia incompatibles.');
  const controller=new AbortController();let timer,used=0;
  const fallback=code=>({v:1,checkedAt:new Date().toISOString(),ok:false,expectCloudflareHeaders:!!options.expectCloudflareHeaders,errorCount:1,errors:[error('repository','repository/tree',code)]});
  const expired=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(fallback('TIMEOUT'));},budgetMs);});
  let last=fallback('INTERNAL');
  try{
    for(let attempt=1;attempt<=attempts;attempt++){
      used=attempt;
      try{
        const report=await Promise.race([Promise.resolve().then(()=>check({...options,signal:controller.signal})),expired]);
        const clean=cleanReport(report);
        last={v:1,checkedAt:new Date().toISOString(),ok:clean.ok,expectCloudflareHeaders:!!options.expectCloudflareHeaders,errorCount:Number.isSafeInteger(report.errorCount)?report.errorCount:clean.errors.length,errors:clean.errors.slice(0,100)};
      }catch{last=fallback('INTERNAL');}
      if(last.ok||controller.signal.aborted||attempt===attempts)break;
      await Promise.race([wait(delayMs,{signal:controller.signal}),expired]);
      if(controller.signal.aborted){last=fallback('TIMEOUT');break;}
    }
    return {...last,attempts:used};
  }finally{clearTimeout(timer);controller.abort();}
}
// Función pura: propone una sola creación/actualización; no publica ni lee credenciales.
export function upsertIncident(issues,report){
  const clean=cleanReport(report);if(clean.ok)return {action:'none'};
  const text=[...new Set(clean.errors.map(e=>'- '+e.site+' · `'+e.path+'` · '+e.code))].sort().slice(0,50).join('\n')||'- repository · `repository/tree` · INTERNAL';
  const body=ISSUE_MARKER+'\nLa comprobación pública automática detectó estas incidencias:\n\n'+text+'\n\nNo se han modificado lotes ni archivos privados. Revisar el despliegue, la propagación y la disponibilidad. Este aviso no contiene respuestas HTTP, nombres, claves ni tokens.';
  const candidates=Array.isArray(issues)?issues.filter(issue=>['open','closed'].includes(issue?.state)&&typeof issue.body==='string'&&issue.body.includes(ISSUE_MARKER)&&issue.user?.type==='Bot'&&Number.isSafeInteger(issue.number)&&issue.number>0):[];
  const found=candidates.find(issue=>issue.state==='open')||candidates[0];
  if(found)return found.state==='open'&&found.body===body?{action:'none',number:found.number}:{action:'update',number:found.number,body,...(found.state==='closed'?{state:'open'}:{})};
  return {action:'create',title:'Vigilancia: revisar producción E&F',body};
}
async function syncIssue(report){
  const token=process.env.GITHUB_TOKEN,repository=process.env.GITHUB_REPOSITORY;
  if(!token||repository!==REPO)throw new Error('Configuración de vigilancia no disponible.');
  const api=async(path,{method='GET',body}={})=>{
    const response=await fetch('https://api.github.com/repos/'+REPO+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw new Error('No se pudo sincronizar el aviso de vigilancia.');return response.json();
  };
  const issues=[];for(let page=1;page<=20;page++){const result=await api('/issues?state=all&per_page=100&page='+page);if(!Array.isArray(result))throw new Error('No se pudo consultar el aviso.');issues.push(...result);if(result.length<100)break;if(page===20)throw new Error('Lista de avisos demasiado extensa; revisar manualmente.');}
  const plan=upsertIncident(issues,report);if(plan.action==='create')await api('/issues',{method:'POST',body:{title:plan.title,body:plan.body}});if(plan.action==='update')await api('/issues/'+plan.number,{method:'PATCH',body:{body:plan.body,...(plan.state?{state:plan.state}:{})}});
  console.log('Aviso de vigilancia sincronizado sin incluir datos de certificados.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv[2]==='--issue')await syncIssue(JSON.parse(readFileSync(process.argv[3],'utf8')));
    else{
      const report=await vigilarConReintentos({expectCloudflareHeaders:process.env.EXPECT_CLOUDFLARE_HEADERS==='true',githubToken:process.env.GITHUB_TOKEN||''});
      if(process.argv[2]==='--output')guardarInformeExterno(report,process.argv[3]);
      if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'failed='+String(!report.ok)+'\nreport='+JSON.stringify(report)+'\n');
      console.log(report.ok?'✔ Vigilancia pública correcta en ambas sedes.':'✖ Vigilancia pública: '+report.errors.length+' incidencias; ver informe sanitizado.');
      if(!report.ok)process.exitCode=1;
    }
  }catch{console.error('✖ La vigilancia no pudo completarse. No se muestran respuestas ni credenciales.');process.exitCode=1;}
}
