import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

export const syntheticPassword='fixture-private-library-ONLY';
export const originalBytes=Buffer.from('PPTX-PRIVATE-FILE-CONTENT-'+String.fromCharCode(0,1,2,253,254,255),'latin1');
export const batchFixture={lote:'T123',creado:'2026-12-04T10:00:00Z',registros:{A123:{n:'MARIA PRUEBA BIBLIOTECA',d:'***123',c:'BRIGADAS AVANZADAS',h:'20',l:'Tunja',f:'2026-12-04',i:'Instructor ficticio',r:'Rgi.1251'},B234:{n:'PEDRO PRUEBA BIBLIOTECA',d:'***456',c:'BRIGADAS AVANZADAS',h:'20',l:'Tunja',f:'2026-12-04',i:'Instructor ficticio',r:'Rgi.1252'}},codes:[{registro:'A123',code:'T123-A123',url:'https://example.test/?c=T123-A123'},{registro:'B234',code:'T123-B234',url:'https://example.test/?c=T123-B234'}],branch:'certificados/lote-T123-AAAA'};
export function cloudFixture(options={}){
  const data={envelopes:new Map(),entries:[],stages:[],resumeCalls:[],deletes:[],deleted:[],publicBatches:new Map(),publishedLotsSet:new Set(),reads:0,options};
  const store=envelope=>{const sha=createHash('sha256').update(JSON.stringify(envelope)).digest('hex').slice(0,40);data.envelopes.set(sha,envelope);return sha;};
  data.call=async({method,args=[]})=>{
    if(method==='stageArchive'){
      const [batch,metadata,artifact]=args;
      data.stages.push({metadata,artifact});
      if(options.failUpload)throw Error('No se pudo guardar la copia en línea.');
      const metadataPath='biblioteca/entradas/'+batch.lote+'.eyf',filePath='biblioteca/archivos/'+batch.lote+'.eyf';
      const fileSha=store(artifact),sha=store(metadata);
      data.entries.push({path:metadataPath,sha,filePath,fileSha,branch:options.pending?batch.branch:undefined});
      data.publicBatches.set(batch.lote,structuredClone({lote:batch.lote,creado:batch.creado,registros:batch.registros}));
      if(!options.pending)data.publishedLotsSet.add(batch.lote);
      return {metadataPath,filePath,fileSha};
    }
    if(method==='listLibrary'){
      const entries=data.entries.filter(e=>!e.branch).map(({path,sha})=>({path,sha}));
      return args[0]?.withPublished?{entries,publishedLots:[...data.publishedLotsSet]}:entries;
    }
    if(method==='listPendingLibrary')return data.entries.filter(e=>e.branch).map(({path,sha,branch})=>({path,sha,branch}));
    if(method==='readLibraryBlob'){data.reads++;const e=data.envelopes.get(args[0]);if(!e)throw Error('Archivo no encontrado');return e;}
    if(method==='readLibraryFile'){
      const found=data.entries.find(e=>e.filePath===args[0]);if(!found)throw Error('Archivo no encontrado');
      if(options.failDownload)throw Error('No se pudo descargar el archivo');
      return data.envelopes.get(found.fileSha);
    }
    if(method==='resumeArchived'){
      data.resumeCalls.push(args);
      if(options.failResume)throw Error('Pages todavía no publicó el lote.');
      for(const entry of data.entries)if(entry.branch===args[1])delete entry.branch;
      if(args[0]?.lote)data.publishedLotsSet.add(args[0].lote);
      return args[0];
    }
    if(method==='deleteLibrary'){
      const [meta,config={}]=args;
      data.deletes.push({lote:meta?.lote,metadataSha:config.metadataSha});
      if(options.failDelete==='token')throw Error('El token no tiene permisos para eliminar la copia.');
      if(options.failDelete==='ci')throw Error('La validación automática falló. La copia sigue en la biblioteca.');
      const index=data.entries.findIndex(entry=>entry.path==='biblioteca/entradas/'+meta?.lote+'.eyf'&&!entry.branch);
      if(index<0||!config.metadataSha||data.entries[index].sha!==config.metadataSha)throw Error('La ficha cambió. Actualiza la biblioteca antes de eliminar.');
      const [removed]=data.entries.splice(index,1);data.deleted.push(removed);
      // Public verification batches and historical encrypted Git blobs remain intact.
      return {removed:true,lote:meta.lote};
    }
    if(method==='setStatus')return;
    throw Error('Transporte simulado no esperado: '+method);
  };
  return data;
}
export async function libraryPage(browserOrContext,cloud,password=syntheticPassword){
  const page=await browserOrContext.newPage();
  await page.exposeBinding('__cloudVaultCall',async(_,request)=>cloud.call(request));
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4178/')?route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><div class="brandbar"><h1>Generador de prueba</h1></div><div class="wrap"><button id="genBtn">Generar</button></div></body></html>'}):route.abort('blockedbyclient'));
  await page.goto('http://127.0.0.1:4178/');
  await page.addScriptTag({path:process.env.VAULT_CRYPTO_SCRIPT||resolve(import.meta.dirname,'../../generador/cripto-biblioteca.js')});
  await page.evaluate(async password=>{
    const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    const salt=crypto.getRandomValues(new Uint8Array(16));
    await EyfCrypto.install(base,salt);
    const methods=['listLibrary','listPendingLibrary','readLibraryBlob','readLibraryFile','stageArchive','resumeArchived','setStatus'];
    window.CertBridge={CONFIG:{baseURL:'http://127.0.0.1:4178/',owner:'fixture',repo:'fixture',branch:'main'},TOKEN_KEY:'fixture.token'};
    for(const method of methods)CertBridge[method]=(...args)=>window.__cloudVaultCall({method,args});
    CertBridge.deleteLibrary=async(meta,{metadataSha,onProgress}={})=>{
      if(typeof onProgress==='function')onProgress('Validando la eliminación de la copia…');
      return window.__cloudVaultCall({method:'deleteLibrary',args:[meta,{metadataSha}]});
    };
  },password);
  const script=process.env.VAULT_SCRIPT||resolve(import.meta.dirname,'../../generador/biblioteca.js');
  await page.addScriptTag({path:script});
  await page.evaluate(()=>EyfLibrary.mount());
  return page;
}
export async function archiveFixture(page,{name='Certificados_Prueba.pptx',batch=batchFixture,template='normal'}={}){
  return page.evaluate(async({content,name,batch,template})=>EyfLibrary.archive(batch,new Blob([Uint8Array.from(content)],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}),name,{template,course:'BRIGADAS AVANZADAS'}),{content:[...originalBytes],name,batch,template});
}
