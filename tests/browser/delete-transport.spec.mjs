import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
const script=resolve(import.meta.dirname,'../../generador/puente.js');
const batch={lote:'TEST',creado:'2026-12-04T12:00:00Z',registros:{ABCD:{n:'Persona ficticia',d:'***123',c:'Curso ficticio',h:'8',l:'Tunja',f:'2026-12-04',i:'Instructor ficticio',r:'Rgi.8001'}}};
async function setup(page,scenario=''){
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4173/')?r.fulfill({contentType:'text/html',body:'<!doctype html><body>Prueba aislada de eliminación</body>'}):r.abort());
  await page.goto('/');await page.addScriptTag({path:script});
  await page.evaluate(({batch,scenario})=>{
    const state=window.transport={writes:[],checks:0,mainPatches:0,scenario},refs=new Map(),trees=new Map(),commits=new Map();let sequence=10;
    const sha=()=>String(sequence++).padStart(40,'0');
    const initial='a'.repeat(40),tree='b'.repeat(40),metadata='c'.repeat(40),artifact='d'.repeat(40),data='e'.repeat(40);
    const files=[{path:'data/TEST.json',sha:data,type:'blob',mode:'100644'},
      {path:'biblioteca/entradas/TEST.eyf',sha:metadata,type:'blob',mode:'100644'},
      {path:'biblioteca/archivos/TEST.eyf',sha:artifact,type:'blob',mode:'100644'},
      {path:'data/OTRO.json',sha:'f'.repeat(40),type:'blob',mode:'100644'},
      {path:'biblioteca/entradas/OTRO.eyf',sha:'1'.repeat(40),type:'blob',mode:'100644'},
      {path:'biblioteca/archivos/OTRO.eyf',sha:'2'.repeat(40),type:'blob',mode:'100644'},
      {path:'index.html',sha:'3'.repeat(40),type:'blob',mode:'100644'}];
    if(scenario==='incomplete')files.splice(2,1);
    if(scenario==='absent')files.splice(1,2);
    refs.set('main',initial);trees.set(tree,structuredClone(files));commits.set(initial,{tree:{sha:tree},parents:[]});
    const getFiles=head=>trees.get(commits.get(head).tree.sha),copy=x=>structuredClone(x);
    const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
    const content=x=>({encoding:'base64',content:btoa(unescape(encodeURIComponent(JSON.stringify(x))))});
    function extraMain(){const h=sha(),t=sha();trees.set(t,[...copy(getFiles(refs.get('main'))),{path:'data/NUEV.json',sha:'4'.repeat(40),type:'blob',mode:'100644'}]);commits.set(h,{tree:{sha:t},parents:[refs.get('main')]});refs.set('main',h);}
    const fetcher=async(input,init={})=>{
      const path=decodeURIComponent(new URL(input).pathname).replace('/repos/quirogadavidsantiago2-lang/verificar',''),method=init.method||'GET',body=init.body?JSON.parse(init.body):undefined;
      if(method!=='GET')state.writes.push({path,method,body});
      if(path===''&&method==='GET')return reply({permissions:{push:scenario!=='permission'}});
      if(path.startsWith('/git/ref/heads/'))return reply({object:{sha:refs.get(path.slice('/git/ref/heads/'.length))}});
      if(path.startsWith('/git/commits/')&&method==='GET')return reply(commits.get(path.split('/').at(-1)));
      if(path.startsWith('/git/trees/')&&method==='GET')return reply({truncated:false,tree:trees.get(path.split('/').at(-1))});
      if(path==='/git/blobs/'+data&&method==='GET')return reply(content(scenario==='mismatchedBatch'?{...batch,creado:'2026-01-01T00:00:00Z'}:batch));
      if(path==='/git/trees'&&method==='POST'){
        if(scenario==='upload')return reply({},403);
        if(body.tree.length!==2||body.tree.some(f=>f.sha!==null||!/^biblioteca\/(entradas|archivos)\/TEST\.eyf$/.test(f.path)))throw Error('Unrelated delete');
        const t=sha(),out=copy(trees.get(body.base_tree)).filter(f=>!body.tree.some(d=>d.path===f.path));
        if(scenario==='tamperedTree')out.splice(out.findIndex(f=>f.path==='data/TEST.json'),1);
        trees.set(t,out);return reply({sha:t},201);
      }
      if(path==='/git/commits'&&method==='POST'){const h=sha();commits.set(h,{tree:{sha:body.tree},parents:body.parents});return reply({sha:h},201);}
      if(path==='/git/refs'&&method==='POST'){refs.set(body.ref.slice(11),body.sha);state.branch=body.ref.slice(11);state.head=body.sha;return reply({object:{sha:body.sha}},201);}
      if(path.startsWith('/git/refs/heads/')&&method==='PATCH'){
        const branch=path.slice('/git/refs/heads/'.length);if(body.force!==false)throw Error('Force disallowed');
        if(branch==='main'){
          state.mainPatches++;
          if(scenario==='rejectAdvance')return reply({},422);
          if(scenario==='raceAdvance'&&state.mainPatches===1){extraMain();return reply({},422);}
          refs.set(branch,body.sha);return reply({object:{sha:body.sha}});
        }
        refs.set(branch,body.sha);state.head=body.sha;return reply({object:{sha:body.sha}});
      }
      if(path.startsWith('/compare/')){
        const [base,head]=path.slice('/compare/'.length).split('...'),before=getFiles(base),after=getFiles(head);
        const differences=before.filter(f=>!after.some(x=>x.path===f.path)).map(f=>({filename:f.path,status:'removed'}));
        if(scenario==='extraChange')differences.push({filename:'index.html',status:'modified'});
        return reply({status:'ahead',behind_by:0,files:differences});
      }
      if(path.endsWith('/check-runs')){
        if(init.headers.Authorization)throw Error('CI should use public read');
        state.checks++;const head=path.split('/')[2];
        if(scenario==='newMain'&&state.checks===1)extraMain();
        if(scenario==='tokenCleared')bridge.clearToken();
        return reply({check_runs:[{name:'validar',head_sha:scenario==='wrongCheckHead'&&state.checks===1?initial:head,app:{slug:'github-actions'},status:scenario==='waiting'&&state.checks===1?'in_progress':'completed',conclusion:scenario==='ci'?'failure':'success'}]});
      }
      throw Error('Unmocked '+method+' '+path);
    };
    state.currentFiles=()=>copy(getFiles(refs.get('main')));state.initialFiles=copy(files);
    window.bridge=CertBridge.create({fetch:fetcher,pollMs:0});bridge.setToken('github_pat_TESTONLY000000');
    window.meta={lote:batch.lote,batch,file:{path:'biblioteca/archivos/TEST.eyf'}};
  },{batch,scenario});
}
async function remove(page){return page.evaluate(async()=>{try{return{ok:true,result:await bridge.deleteLibrary(meta,{metadataSha:'c'.repeat(40)})};}catch(e){return{ok:false,error:e.message};}});}
test('elimina solo los dos cifrados seleccionados después de CI; conserva data, otro lote y página',async({page})=>{
  await setup(page,'waiting');expect((await remove(page)).ok).toBe(true);
  const s=await page.evaluate(()=>({files:transport.currentFiles(),initial:transport.initialFiles,writes:transport.writes,checks:transport.checks}));
  expect(s.files).toEqual(s.initial.filter(f=>!/^biblioteca\/.*\/TEST\.eyf$/.test(f.path)));expect(s.checks).toBe(2);
  expect(s.writes.filter(w=>w.path==='/git/refs/heads/main')).toHaveLength(1);
  expect(s.writes.some(w=>w.method==='DELETE'||w.path.includes('/contents/data/'))).toBe(false);
  const index=await page.evaluate(()=>bridge.listLibrary({withPublished:true}));
  expect(index.publishedLots.sort()).toEqual(['OTRO','TEST']);expect(index.entries.map(e=>e.path)).toEqual(['biblioteca/entradas/OTRO.eyf']);
});
for(const scenario of ['permission','incomplete','upload','mismatchedBatch','tamperedTree','extraChange','ci','rejectAdvance','tokenCleared'])test('fallo '+scenario+' conserva biblioteca y registros',async({page})=>{
  await setup(page,scenario);expect((await remove(page)).ok).toBe(false);expect(await page.evaluate(()=>transport.currentFiles())).toEqual(await page.evaluate(()=>transport.initialFiles));
});
for(const scenario of ['newMain','raceAdvance','wrongCheckHead'])test('respeta la revisión validada y concurrencia: '+scenario,async({page})=>{
  await setup(page,scenario);expect((await remove(page)).ok).toBe(true);const s=await page.evaluate(()=>({files:transport.currentFiles(),checks:transport.checks,writes:transport.writes}));
  expect(s.files.some(f=>f.path==='data/TEST.json')).toBe(true);expect(s.files.some(f=>f.path==='biblioteca/entradas/TEST.eyf')).toBe(false);
  expect(s.checks).toBeGreaterThanOrEqual(2);if(scenario!=='wrongCheckHead')expect(s.files.some(f=>f.path==='data/NUEV.json')).toBe(true);
  expect(s.writes.filter(w=>w.method==='PATCH').every(w=>w.body.force===false)).toBe(true);
});
test('sin token o con ficha antigua no prepara ningún cambio',async({page})=>{
  await setup(page);await page.evaluate(()=>bridge.clearToken());expect((await remove(page)).ok).toBe(false);expect(await page.evaluate(()=>transport.writes.length)).toBe(0);
  await page.evaluate(()=>bridge.setToken('github_pat_TESTONLY000000'));const result=await page.evaluate(async()=>{try{await bridge.deleteLibrary(meta,{metadataSha:'f'.repeat(40)});return true;}catch{return false;}});expect(result).toBe(false);expect(await page.evaluate(()=>transport.writes.length)).toBe(0);
});
test('la eliminación ya completada es idempotente',async({page})=>{
  await setup(page,'absent');const result=await remove(page);expect(result.ok).toBe(true);expect(result.result.alreadyRemoved).toBe(true);expect(await page.evaluate(()=>transport.writes.length)).toBe(0);
});
