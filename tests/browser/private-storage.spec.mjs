import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {randomBytes,webcrypto} from 'node:crypto';
const script=resolve(import.meta.dirname,'../../generador/almacen-privado.js');
const record={n:'PERSONA PRIVADA FICTICIA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'Tunja',f:'2026-12-08',i:'INSTRUCTOR FICTICIO',r:'Rgi.900001'};
const batch={lote:'TEST',creado:'2026-12-08T12:00:00Z',registros:{A123:record},branch:'certificados/lote-TEST-A123'};
async function encrypt(bytes){const raw=randomBytes(32),iv=randomBytes(12),key=await webcrypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);return{v:1,alg:'AES-GCM',salt:randomBytes(16).toString('base64'),iv:iv.toString('base64'),data:Buffer.from(await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes)).toString('base64')};}
let envelopes;
test.beforeAll(async()=>{envelopes=[await encrypt(new TextEncoder().encode(JSON.stringify({batch,names:[record.n]}))),await encrypt(new TextEncoder().encode('ARCHIVO SINTÉTICO PRIVADO'))];});
async function setup(page,scenario=''){
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4173/')?route.fulfill({contentType:'text/html',body:'<!doctype html><body>Prueba privada aislada</body>'}):route.abort('blockedbyclient'));
  await page.goto('/');await page.addScriptTag({path:script});
  await page.evaluate(({batch,envelopes,scenario})=>{
    const state=window.privateFixture={writes:[],calls:[],waits:0,resumes:[],private:scenario!=='public',permission:scenario!=='permission',publicPublished:false,metadata:envelopes[0],artifact:envelopes[1],scenario,publicFallback:0,initialFiles:[{path:'README.md',type:'blob',mode:'100644',sha:'f'.repeat(40)}]};
    window.batch=structuredClone(batch);if(scenario==='v2'){window.batch.publicPayload={v:2,lote:batch.lote,creado:batch.creado,registros:{A123:{iv:'cipher-iv',data:'cipher-data'}}};window.batch.publicIndex={A123:'Rgi.900001'};window.batch.verificationUrls={A123:'https://example.invalid/?c=TEST-A123#k=PRIVATEKEYONLY'};}
    const refs=new Map(),trees=new Map(),commits=new Map(),blobs=new Map();let seq=1;
    const next=()=>String(seq++).padStart(40,'0'),clone=x=>structuredClone(x),reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}}),content=x=>({encoding:'base64',content:btoa(unescape(encodeURIComponent(JSON.stringify(x))))});
    const initial=next(),tree=next();refs.set('main',initial);trees.set(tree,clone(state.initialFiles));commits.set(initial,{tree:{sha:tree},parents:[]});
    const files=()=>trees.get(commits.get(refs.get('main')).tree.sha),ancestor=(before,after)=>before===after||(commits.get(after)?.parents||[]).some(parent=>ancestor(before,parent));
    function advance(){const t=next(),h=next();trees.set(t,[...clone(files()),{path:'concurrent.txt',type:'blob',mode:'100644',sha:'e'.repeat(40)}]);commits.set(h,{tree:{sha:t},parents:[refs.get('main')]});refs.set('main',h);}
    const fetcher=async(input,init={})=>{
      const u=new URL(input),privateRepo=u.pathname.startsWith('/repos/fixture/verificar-privado'),publicRepo=u.pathname.startsWith('/repos/fixture/verificar'),prefix=privateRepo?'/repos/fixture/verificar-privado':'/repos/fixture/verificar',path=decodeURIComponent(u.pathname.slice(prefix.length)),method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
      if(u.hostname!=='api.github.com'||(!privateRepo&&!publicRepo))throw Error('API externa no permitida');
      state.calls.push({privateRepo,path,method,authorization:init.headers.Authorization});if(method!=='GET')state.writes.push({privateRepo,path,method,body});
      if(!privateRepo){if(method!=='GET')throw Error('Escritura pública prohibida');if(path.startsWith('/contents/data/'))return reply({...content(window.batch.publicPayload||{lote:batch.lote,creado:batch.creado,registros:batch.registros}),sha:'d'.repeat(40)});throw Error('GET público no esperado');}
      if(path===''){if(state.mutateDuringCheck){state.mutateDuringCheck=false;window.batch.verificationUrls={A123:'MODIFICADO DURANTE ESPERA'};}if(scenario==='denied')return reply({},403);return reply({private:state.private,permissions:{push:state.permission},default_branch:'main'});}
      if(path.startsWith('/git/ref/heads/')){const sha=refs.get(path.slice('/git/ref/heads/'.length));return sha?reply({object:{sha}}):reply({},404);}
      if(path.startsWith('/git/commits/')&&method==='GET')return reply(commits.get(path.split('/').at(-1)));
      if(path.startsWith('/git/trees/')&&method==='GET')return reply({truncated:scenario==='truncated',tree:clone(trees.get(path.split('/').at(-1)))});
      if(path==='/git/blobs'&&method==='POST'){const sha=next();blobs.set(sha,JSON.parse(body.content));return reply({sha},201);}
      if(path.startsWith('/git/blobs/')&&method==='GET')return reply(content(blobs.get(path.split('/').at(-1))));
      if(path==='/git/trees'&&method==='POST'){
        if(body.tree.length!==2||body.tree.some(file=>!/^biblioteca\/(entradas|archivos)\/TEST\.eyf$/.test(file.path)))throw Error('Ruta fuera del lote');
        const sha=next(),out=clone(trees.get(body.base_tree)).filter(f=>!body.tree.some(change=>change.path===f.path));out.push(...body.tree.filter(f=>f.sha!==null));
        if(scenario==='tampered')out[0].sha='a'.repeat(40);trees.set(sha,out);return reply({sha},201);
      }
      if(path==='/git/commits'&&method==='POST'){const sha=next();commits.set(sha,{tree:{sha:body.tree},parents:body.parents});return reply({sha},201);}
      if(path==='/git/refs'&&method==='POST'){const name=body.ref.slice(11);if(refs.has(name))return reply({},422);refs.set(name,body.sha);return reply({object:{sha:body.sha}},201);}
      if(path.startsWith('/git/refs/heads/')&&method==='PATCH'){
        if(body.force!==false)throw Error('Force prohibido');const branch=path.slice('/git/refs/heads/'.length);
        if(branch==='main'&&state.blockMain)return reply({},422);
        if(branch==='main'&&scenario==='concurrent'&&!state.raced){state.raced=true;advance();return reply({},422);}
        if(branch==='main'&&scenario==='tokenChanged')sessionStorage.setItem('verificar.githubToken','github_pat_OTHER_SYNTHETIC');
        if(!ancestor(refs.get(branch),body.sha))return reply({},422);refs.set(branch,body.sha);return reply({object:{sha:body.sha}});
      }
      if(path==='/branches')return reply([...refs.keys()].map(name=>({name})));
      throw Error('Mock privado no implementado '+method+' '+path);
    };
    state.files=()=>clone(files());state.sha=path=>files().find(f=>f.path===path)?.sha;
    state.removePair=()=>{const t=next(),h=next();trees.set(t,clone(files()).filter(f=>!f.path.startsWith('biblioteca/')));commits.set(h,{tree:{sha:t},parents:[refs.get('main')]});refs.set('main',h);};
    state.addBackup=()=>{const t=next(),h=next(),metadata=next(),artifact=next();blobs.set(metadata,state.metadata);blobs.set(artifact,state.artifact);trees.set(t,[...clone(files()),{path:'biblioteca/entradas/BACK.eyf',sha:metadata,type:'blob',mode:'100644'},{path:'biblioteca/archivos/BACK.eyf',sha:artifact,type:'blob',mode:'100644'}]);commits.set(h,{tree:{sha:t},parents:[refs.get('main')]});refs.set('main',h);};
    state.corruptMetadata=()=>{const t=next(),h=next();trees.set(t,clone(files()).map(f=>f.path==='biblioteca/entradas/TEST.eyf'?{...f,sha:'c'.repeat(40)}:f));blobs.set('c'.repeat(40),{...state.metadata,iv:btoa('z'.repeat(12))});commits.set(h,{tree:{sha:t},parents:[refs.get('main')]});refs.set('main',h);};
    const forbidden=async()=>{state.publicFallback++;throw Error('Fallback público prohibido');};
    window.original={CONFIG:{owner:'fixture',repo:'verificar',branch:'main',baseURL:'https://example.invalid/'},TOKEN_KEY:'verificar.githubToken',prepare:async()=>batch,publish:async()=>batch,suggestNextRgi:async()=>900002,stageArchive:forbidden,deleteLibrary:forbidden,readLibraryFile:forbidden,readLibraryBlob:forbidden,listPendingLibrary:forbidden,listLibrary:async()=>({entries:[],publishedLots:state.publicPublished?['TEST']:[]}),waitForPublication:async()=>{state.waits++;state.publicPublished=true;},resumeArchived:async(meta,branch,draft,options)=>{state.resumes.push({meta:structuredClone(meta),branch,draft,options});state.publicPublished=true;return meta.batch;}};
    window.fetcher=fetcher;if(scenario!=='missingToken')sessionStorage.setItem('verificar.githubToken','github_pat_SYNTHETIC_ONLY');
  },{batch,envelopes,scenario});
  return page.evaluate(async()=>{try{window.adapter=await EyfPrivateStorage.install(original,{owner:'fixture',repo:'verificar-privado',fetch:fetcher});return {ok:true};}catch(error){return{ok:false,error:error.message};}});
}
const stage=page=>page.evaluate(async()=>adapter.stageArchive(batch,privateFixture.metadata,privateFixture.artifact));

test('guarda solo dos cifrados privados y conserva funciones de publicación públicas',async({page})=>{
  expect((await setup(page)).ok).toBe(true);const saved=await stage(page);
  const result=await page.evaluate(()=>({files:privateFixture.files(),writes:privateFixture.writes,identity:adapter.prepare===original.prepare&&adapter.publish===original.publish&&adapter.suggestNextRgi===original.suggestNextRgi,storageKeys:Object.keys(sessionStorage),fallback:privateFixture.publicFallback}));
  expect(result.identity).toBe(true);expect(result.writes.every(w=>w.privateRepo)).toBe(true);expect(result.writes.filter(w=>w.path==='/git/trees').every(w=>w.body.tree.length===2)).toBe(true);expect(result.writes.filter(w=>w.method==='PATCH').every(w=>w.body.force===false)).toBe(true);
  expect(result.files.map(f=>f.path).sort()).toEqual(['README.md',saved.metadataPath,saved.filePath].sort());expect(JSON.stringify(result.writes)).not.toContain(record.n);expect(result.storageKeys).toEqual(['verificar.githubToken']);expect(result.fallback).toBe(0);
});
for(const scenario of ['public','denied','missingToken'])test('instalación falla cerrado: '+scenario,async({page})=>{
  expect((await setup(page,scenario)).ok).toBe(false);expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(0);expect(await page.evaluate(()=>privateFixture.publicFallback)).toBe(0);
  expect(await page.evaluate(async()=>{try{await CertBridge.listLibrary();return true;}catch{return false;}})).toBe(false);
});
test('sin permiso de escritura no prepara blobs ni ramas',async({page})=>{
  await setup(page,'permission');expect(await page.evaluate(async()=>{try{await adapter.stageArchive(batch,privateFixture.metadata,privateFixture.artifact);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(0);
});
test('espera pública bloqueada hasta confirmar la copia privada y ante mutaciones',async({page})=>{
  await setup(page);expect(await page.evaluate(async()=>{try{await adapter.waitForPublication(batch);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.waits)).toBe(0);
  await stage(page);await page.evaluate(()=>adapter.waitForPublication(batch));expect(await page.evaluate(()=>privateFixture.waits)).toBe(1);
  await page.evaluate(()=>batch.registros.A123.n='CAMBIO NO AUTORIZADO');expect(await page.evaluate(async()=>{try{await adapter.waitForPublication(batch);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.waits)).toBe(1);
});
test('una mutación durante la comprobación inicial no escribe archivos privados',async({page})=>{
  await setup(page);await page.evaluate(()=>privateFixture.mutateDuringCheck=true);
  expect(await page.evaluate(async()=>{try{await adapter.stageArchive(batch,privateFixture.metadata,privateFixture.artifact);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(0);
});
test('no sobrescribe otra copia y repetir una copia exacta no escribe',async({page})=>{
  await setup(page);await stage(page);const writes=await page.evaluate(()=>privateFixture.writes.length);await stage(page);expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(writes);
  expect(await page.evaluate(async()=>{try{await adapter.stageArchive(batch,privateFixture.metadata,{...privateFixture.artifact,iv:btoa('x'.repeat(12))});return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(writes);
});
test('concurrencia rehace desde main conservando los otros archivos',async({page})=>{
  await setup(page,'concurrent');await stage(page);const files=await page.evaluate(()=>privateFixture.files());expect(files.some(f=>f.path==='concurrent.txt')).toBe(true);expect(files.some(f=>f.path==='biblioteca/entradas/TEST.eyf')).toBe(true);expect(await page.evaluate(()=>privateFixture.writes.filter(w=>w.path==='/git/refs/heads/main').length)).toBe(2);
});
test('árbol ajeno o incompleto no alcanza main',async({page})=>{
  await setup(page,'tampered');expect(await page.evaluate(async()=>{try{await adapter.stageArchive(batch,privateFixture.metadata,privateFixture.artifact);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.files())).toEqual([{path:'README.md',type:'blob',mode:'100644',sha:'f'.repeat(40)}]);
});
test('lista solo lotes publicados y los pendientes conservan la rama pública',async({page})=>{
  await setup(page);await stage(page);await page.evaluate(()=>privateFixture.addBackup());expect(await page.evaluate(()=>adapter.listLibrary())).toEqual([]);
  const pending=await page.evaluate(()=>adapter.listPendingLibrary());expect(pending).toHaveLength(1);expect(pending[0].branch).toBe(batch.branch);
  await page.evaluate(()=>privateFixture.publicPublished=true);const listed=await page.evaluate(()=>adapter.listLibrary({withPublished:true}));expect(listed.publishedLots).toEqual(['TEST']);expect(listed.entries).toHaveLength(1);expect(listed.entries[0].path).toBe('biblioteca/entradas/TEST.eyf');expect(await page.evaluate(()=>adapter.listPendingLibrary())).toEqual([]);
});
test('lectura de blobs y archivos usa exclusivamente el repositorio privado',async({page})=>{
  await setup(page);const saved=await stage(page);expect(await page.evaluate(path=>adapter.readLibraryFile(path),saved.filePath)).toEqual(envelopes[1]);
  const sha=await page.evaluate(()=>privateFixture.sha('biblioteca/entradas/TEST.eyf'));expect(await page.evaluate(sha=>adapter.readLibraryBlob(sha),sha)).toEqual(envelopes[0]);
  expect(await page.evaluate(async()=>{try{await adapter.readLibraryFile('data/TEST.json');return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.publicFallback)).toBe(0);
});
test('recuperación exige pareja privada, pasa privateArchive y detecta cambio posterior',async({page})=>{
  await setup(page);await stage(page);
  await page.evaluate(()=>adapter.resumeArchived({lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros},file:{path:'biblioteca/archivos/TEST.eyf'}},batch.branch));
  expect(await page.evaluate(()=>privateFixture.resumes[0].options)).toEqual({privateArchive:true});expect(await page.evaluate(()=>privateFixture.resumes[0].draft)).toBeNull();
  await page.evaluate(()=>privateFixture.removePair());expect(await page.evaluate(async()=>{try{await adapter.resumeArchived({lote:batch.lote,batch},batch.branch);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.resumes.length)).toBe(1);
});
test('retoma la rama privada desde otro dispositivo sin borrador local',async({page})=>{
  await setup(page);await page.evaluate(()=>privateFixture.blockMain=true);
  expect(await page.evaluate(async()=>{try{await adapter.stageArchive(batch,privateFixture.metadata,privateFixture.artifact);return true;}catch{return false;}})).toBe(false);
  expect(await page.evaluate(()=>privateFixture.writes.filter(w=>w.path==='/git/refs/heads/main').length)).toBe(3);expect(await page.evaluate(()=>privateFixture.sha('biblioteca/entradas/TEST.eyf'))).toBeUndefined();
  await page.evaluate(async()=>{privateFixture.blockMain=false;await adapter.resumeArchived({lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros},file:{path:'biblioteca/archivos/TEST.eyf'}},batch.branch,null);});
  expect(await page.evaluate(()=>privateFixture.sha('biblioteca/entradas/TEST.eyf'))).toMatch(/^[a-f0-9]{40}$/);expect(await page.evaluate(()=>privateFixture.resumes)).toHaveLength(1);
});
test('una copia eliminada de un lote publicado no reaparece desde su rama antigua',async({page})=>{
  await setup(page);await stage(page);await page.evaluate(()=>{privateFixture.publicPublished=true;privateFixture.removePair();});
  const writes=await page.evaluate(()=>privateFixture.writes.length);
  expect(await page.evaluate(async()=>{try{await adapter.resumeArchived({lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros}},batch.branch,{metadataEnvelope:privateFixture.metadata,artifactEnvelope:privateFixture.artifact});return true;}catch{return false;}})).toBe(false);
  expect(await page.evaluate(()=>privateFixture.writes.length)).toBe(writes);expect(await page.evaluate(()=>privateFixture.resumes.length)).toBe(0);
});
test('si desaparece el archivo privado durante la espera pública se bloquea la entrega',async({page})=>{
  await setup(page);await stage(page);await page.evaluate(()=>{original.waitForPublication=async()=>{privateFixture.waits++;privateFixture.removePair();};});
  expect(await page.evaluate(async()=>{try{await adapter.waitForPublication(batch);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.waits)).toBe(1);
});
test('eliminar afecta solo la pareja privada con SHA vigente, no el lote público',async({page})=>{
  await setup(page);await stage(page);await page.evaluate(()=>{privateFixture.publicPublished=true;privateFixture.addBackup();});
  const result=await page.evaluate(async()=>adapter.deleteLibrary({lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros},file:{path:'biblioteca/archivos/TEST.eyf'}},{metadataSha:privateFixture.sha('biblioteca/entradas/TEST.eyf'),onProgress:123}));expect(result.removed).toBe(true);
  const details=await page.evaluate(()=>({files:privateFixture.files(),writes:privateFixture.writes,fallback:privateFixture.publicFallback}));expect(details.files.some(f=>f.path==='biblioteca/entradas/BACK.eyf')).toBe(true);expect(details.files.some(f=>f.path==='biblioteca/entradas/TEST.eyf')).toBe(false);expect(details.writes.every(w=>w.privateRepo)).toBe(true);expect(details.fallback).toBe(0);
});
test('v2 comprueba ciphertext público y conserva claves solo en el sobre privado',async({page})=>{
  await setup(page,'v2');await stage(page);await page.evaluate(()=>adapter.waitForPublication(batch));
  const data=await page.evaluate(()=>({calls:privateFixture.calls,writes:privateFixture.writes}));expect(data.calls.some(c=>!c.privateRepo&&c.path==='/contents/data/TEST.v2.json')).toBe(true);expect(JSON.stringify(data.writes)).not.toContain('PRIVATEKEYONLY');expect(data.writes.every(w=>w.privateRepo)).toBe(true);
});
test('recuperación v2 conserva payload, índice y enlaces completos solo en memoria',async({page})=>{
  await setup(page,'v2');await stage(page);
  const result=await page.evaluate(async()=>{
    const meta={lote:batch.lote,batch:{lote:batch.lote,creado:batch.creado,registros:batch.registros},publicPayload:batch.publicPayload,publicIndex:batch.publicIndex,verificationUrls:batch.verificationUrls,file:{path:'biblioteca/archivos/TEST.eyf'}};
    await adapter.resumeArchived(meta,batch.branch,null,{signal:new AbortController().signal});
    return {actual:privateFixture.resumes[0].meta,expected:meta,flag:privateFixture.resumes[0].options.privateArchive,writes:privateFixture.writes};
  });
  expect(result.actual).toEqual(result.expected);expect(result.flag).toBe(true);expect(JSON.stringify(result.writes)).not.toContain('PRIVATEKEYONLY');
});
test('cambio de visibilidad o token impide nuevas lecturas y escrituras',async({page})=>{
  await setup(page);await stage(page);await page.evaluate(()=>privateFixture.private=false);expect(await page.evaluate(async()=>{try{await adapter.listLibrary();return true;}catch{return false;}})).toBe(false);
  await page.evaluate(()=>{privateFixture.private=true;sessionStorage.removeItem('verificar.githubToken');});expect(await page.evaluate(async()=>{try{await adapter.waitForPublication(batch);return true;}catch{return false;}})).toBe(false);expect(await page.evaluate(()=>privateFixture.waits)).toBe(0);
});
