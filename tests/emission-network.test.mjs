import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const core=readFileSync(resolve(import.meta.dirname,'../generador/puente.js'),'utf8'),privateSource=readFileSync(resolve(import.meta.dirname,'../generador/almacen-privado.js'),'utf8');
const credential='github_pat_NETWORK_FIXTURE_ONLY',HEAD='a'.repeat(40),BRANCH_HEAD='c'.repeat(40),TREE='b'.repeat(40),BLOB='d'.repeat(40),prefix='/repos/fixture/public';
const row={n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-16',i:'INSTRUCTOR',r:'Rgi.1002'};
const json=(value,status=200,headers={})=>({ok:status>=200&&status<300,status,headers:new Headers(headers),json:async()=>value});
const pending=()=>new Promise(()=>{});
async function settle(promise,ms=160){let timer;try{return await Promise.race([promise.then(value=>({value}),error=>({error})),new Promise(resolve=>{timer=setTimeout(()=>resolve({pending:true}),ms);})]);}finally{clearTimeout(timer);}}
function fixture(fetcher){
 const nodes=[],events=[],storage=new Map([['verificar.githubToken',credential]]);
 const element=tag=>{const node={tagName:tag,style:{},dataset:{},hidden:false,disabled:false,append(){},setAttribute(){},addEventListener(){},focus(){},showModal(){this.open=true;},close(){this.open=false;},click(){if(this.onclick)this.onclick();},insertAdjacentElement(){},getContext:()=>({fillRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},closePath(){},fill(){}}),toDataURL:()=> 'data:image/png;base64,c3ludGhldGlj'};nodes.push(node);return node;};
 const body=element('body'),wrap=element('div'),doc={body,createElement:element,getElementById:id=>nodes.find(n=>n.id===id)||null,querySelector:selector=>selector==='.wrap'?wrap:body,dispatchEvent:event=>events.push(event)};
 const sandbox={console,URL,Headers,TextEncoder,TextDecoder,Uint8Array,Blob,AbortController,DOMException,Date,setTimeout,clearTimeout,crypto:webcrypto,atob,btoa,fetch:fetcher,document:doc,sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},qrcode:()=>({addData(){},make(){},getModuleCount:()=>1,isDark:()=>false})};
 sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(core,sandbox);vm.runInContext(privateSource,sandbox);
 const client=sandbox.CertBridge.create({config:{owner:'fixture',repo:'public',baseURL:'https://pages.example.test/',publicationMode:'automatic'},fetch:fetcher,requestTimeoutMs:25,pollMs:5,pollAttempts:40});
 return {sandbox,client,events,nodes};
}
function transport(options={}){
 const state={requests:[],checks:[],writes:[],main:false,batch:null,heldSignal:null};
 const fetcher=async(url,request={})=>{
  const parsed=new URL(url),path=decodeURIComponent(parsed.pathname),method=request.method||'GET';state.requests.push({url,method,authorization:request.headers?.Authorization,at:Date.now()});
  if(options.holdPath?.(path)){state.heldSignal=request.signal;return pending();}
  if(options.holdJSON?.(path)){state.heldSignal=request.signal;return {ok:true,status:200,headers:new Headers(),json:pending};}
  if(parsed.hostname==='pages.example.test'){assert.equal(request.headers?.Authorization,undefined);return state.main?json(state.batch):json({},404);}
  if(path===prefix+'/git/ref/heads/main')return json({object:{sha:state.main?BRANCH_HEAD:HEAD}});
  if(path.startsWith(prefix+'/git/ref/heads/certificados/'))return json({object:{sha:BRANCH_HEAD}});
  if(path.startsWith(prefix+'/git/commits/'))return json({tree:{sha:TREE}});
  if(path.startsWith(prefix+'/git/trees/'))return json({truncated:false,tree:state.main?[{path:'data/'+state.batch.lote+'.json',type:'blob',mode:'100644',sha:BLOB}]:[]});
  if(path.startsWith(prefix+'/git/blobs/'))return json({encoding:'base64',content:Buffer.from(JSON.stringify(state.batch)).toString('base64')});
  if(path===prefix+'/git/refs'&&method==='POST'){state.writes.push(path);return json({object:{sha:HEAD}},201);}
  if(path.startsWith(prefix+'/contents/data/')&&method==='PUT'){state.batch=JSON.parse(Buffer.from(JSON.parse(request.body).content,'base64').toString());state.writes.push(path);return json({commit:{sha:BRANCH_HEAD}},201);}
  if(path.startsWith(prefix+'/contents/data/'))return json({encoding:'base64',content:Buffer.from(JSON.stringify(state.batch)).toString('base64')});
  if(path.startsWith(prefix+'/compare/'))return json({status:'ahead',behind_by:0,files:[{filename:'data/'+state.batch.lote+'.json',status:'added'}]});
  if(path.includes('/check-runs')){state.checks.push({at:Date.now(),authorization:request.headers?.Authorization});return options.checks?options.checks(request,state):json({check_runs:[{name:'validar',head_sha:BRANCH_HEAD,app:{slug:'github-actions'},status:'completed',conclusion:'success'}]});}
  if(path===prefix+'/git/refs/heads/main'&&method==='PATCH'){state.writes.push(path);state.main=true;return json({object:{sha:BRANCH_HEAD}});}
  throw Error('Solicitud sintética inesperada: '+method+' '+path);
 };return {state,fetcher};
}
async function batch(f){const value=await f.client.prepare([row]);await f.client.publish(value);return value;}

for(const mode of ['fetch','json'])test('API pública limita y aborta una petición colgada durante '+mode,async()=>{
 const {state,fetcher}=transport(mode==='fetch'?{holdPath:path=>path.endsWith('/git/ref/heads/main')}:{holdJSON:path=>path.endsWith('/git/ref/heads/main')}),f=fixture(fetcher);
 const result=await settle(f.client.suggestNextRgi());assert.ok(result.error,'Debe devolver un error recuperable sin quedar pendiente.');assert.equal(result.error.code,'NETWORK_TIMEOUT');assert.equal(state.heldSignal?.aborted,true);
});
for(const mode of ['fetch','json'])test('API privada limita y aborta una petición colgada durante '+mode,async()=>{
 let signal;const fetcher=async(_url,request)=>{signal=request.signal;return mode==='fetch'?pending():{ok:true,status:200,headers:new Headers(),json:pending};};
 const f=fixture(fetcher),original={CONFIG:{owner:'fixture',repo:'public'},TOKEN_KEY:'verificar.githubToken',waitForPublication(){},resumeArchived(){},listLibrary(){}};
 const result=await settle(f.sandbox.EyfPrivateStorage.install(original,{owner:'fixture',repo:'private',fetch:fetcher,requestTimeoutMs:25}));assert.ok(result.error,'La biblioteca debe liberar la operación colgada.');assert.equal(result.error.code,'NETWORK_TIMEOUT');assert.equal(signal?.aborted,true);
});

test('espera de publicación termina ante un permiso 403 permanente en vez de reintentar indefinidamente',async()=>{
 const {state,fetcher}=transport({checks:()=>json({message:'Forbidden'},403)}),f=fixture(fetcher),value=await batch(f);
 const result=await settle(f.client.waitForPublication(value));assert.ok(result.error,'La espera debe rechazar y liberar la emisión.');assert.equal(state.main,false);assert.ok(state.checks.length<=2);assert.ok(f.nodes.find(n=>n.id==='certbridge-progress').hidden);
});
test('CI público y Pages no reciben credenciales; las escrituras conservan el token',async()=>{
 const {state,fetcher}=transport(),f=fixture(fetcher),value=await batch(f);await f.client.waitForPublication(value);
 assert.equal(state.checks[0].authorization,undefined);assert.equal(state.main,true);assert.ok(state.requests.filter(r=>r.method==='PATCH').every(r=>r.authorization==='Bearer '+credential));assert.ok(state.requests.filter(r=>new URL(r.url).hostname==='pages.example.test').every(r=>r.authorization===undefined));assert.ok(state.requests.every(r=>!r.url.includes(credential)));
});
test('CI con Contents-only usa la lectura pública sin ampliar permisos',async()=>{
 const {state,fetcher}=transport({checks:request=>request.headers?.Authorization?json({message:'Resource not accessible by personal access token'},403):json({check_runs:[{name:'validar',head_sha:BRANCH_HEAD,app:{slug:'github-actions'},status:'completed',conclusion:'success'}]})}),f=fixture(fetcher),value=await batch(f);await f.client.waitForPublication(value);
 assert.deepEqual(state.checks.map(r=>r.authorization),[undefined]);assert.equal(state.main,true);
});
for(const status of [403,429])test('rate-limit '+status+' respeta Retry-After y no confunde límite con permiso',async()=>{
 const {state,fetcher}=transport({checks:(_request,state)=>state.checks.length===1?json({message:'API rate limit exceeded'},status,{'Retry-After':'0.08','X-RateLimit-Remaining':'0'}):json({check_runs:[{name:'validar',head_sha:BRANCH_HEAD,app:{slug:'github-actions'},status:'completed',conclusion:'success'}]})}),f=fixture(fetcher),value=await batch(f);
 const result=await settle(f.client.waitForPublication(value),400);assert.ok(!result.error&&!result.pending,'Debe continuar el mismo lote al terminar la espera.');assert.equal(state.main,true);assert.equal(state.checks.length,2);assert.ok(state.checks[1].at-state.checks[0].at>=70,'No debe consultar CI antes de Retry-After.');assert.ok(state.checks.every(r=>r.authorization===undefined));
});

test('cancelar una espera aborta su petición activa y nunca avanza main después',async()=>{
 let hold=false;const {state,fetcher}=transport({holdPath:path=>hold&&path.endsWith('/git/ref/heads/main')}),f=fixture(fetcher),value=await batch(f);hold=true;
 const pendingWait=f.client.waitForPublication(value);await new Promise(resolve=>setTimeout(resolve,5));f.client.cancel();const result=await settle(pendingWait);assert.ok(result.error);assert.equal(state.heldSignal?.aborted,true);assert.equal(state.main,false);
});
