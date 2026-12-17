import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';
import {webcrypto,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {headersForPath} from '../../scripts/headers-pages.mjs';

const root=resolve(import.meta.dirname,'../..'),origin='https://eyf-private-loader.test';
const password='prueba7',token='github_pat_PRIVATE_LOADER_FIXTURE_ONLY';
const owner='quirogadavidsantiago2-lang',repo='verificar-privado',head='a'.repeat(40),tree='b'.repeat(40),blob='c'.repeat(40);
const htmlStart=`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
</head>
<body><div class="wrap"><div class="brandbar"><strong>Generador privado sintético</strong></div><h1 id="private-fixture-ready">Plantillas sintéticas desbloqueadas</h1><button id="genBtn">Generar</button><div id="wrapRegNormal"><label>Registro</label><p class="hint">Inicio</p><input id="regInicio" value="1001"><p class="hint">Continuación</p></div><div id="wrapRegBavaria"><div id="regBavariaInputWrap"><p class="hint">Inicio</p><input id="regInicioBavaria" value="1001"></div></div></div>
`;
const app=`<script>
const regInicioInput=document.getElementById('regInicio'),regInicioBavariaInput=document.getElementById('regInicioBavaria');
const currentTemplate='normal';let generating=false;
function leerRgi(){return 0;}function guardarRgi(){}function updateLivePreview(){}
function downloadCertificate(){}
window.privateAppParsed=true;
window.legacyBolivar=async function(){const bridgeBatch={},bytes=new Uint8Array([1]),format='pptx',label='fixture';
      await CertBridge.waitForPublication(bridgeBatch);
      downloadCertificate(new Blob([bytes], {type: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'}), 'Certificados_Bolivar_' + (label || 'curso') + '.' + format);
};
window.legacyEf=async function(){const bridgeBatch={},output=new Blob(['fixture']),tmplPrefix='Prueba_',safeCurso='curso',format='pptx';
    await CertBridge.waitForPublication(bridgeBatch);
    downloadCertificate(output, tmplPrefix + (safeCurso || 'curso') + '.' + format);
};
function fixtureCatch(){try{}catch(err){
    // Deliberately avoid logging publication errors or credentials.
}}
</script>
</body>
</html>`;
function legacySource({external=false}={}){
  return htmlStart+(external?'<script src="puente.js?v=ANTIGUO"></script>\n':'')+'<script data-certbridge-build="generador/puente.js">window.staleBridgeExecuted=true;window.CertBridge={CONFIG:{privacyVersion:1}};</script>\n<script data-certbridge-build="generador/integracion.js">window.staleIntegratorExecuted=true;</script>\n'+app;
}
function modernSource(){
  const old=['puente','reglas-datos','registros-v2','integracion','biblioteca','experiencia','modo-emision','diseno'].map(name=>'<script data-certbridge-build="generador/'+name+'.js">window.staleModules=window.staleModules||[];window.staleModules.push("'+name+'");'+(name==='integracion'?'async function bridgeFinishEmission(){}':'')+'</script>').join('\n');
  return htmlStart+old+'\n<script data-eyf-library-upgrade src="puente.js?v=ANTIGUO"></script>\n'+['integracion','biblioteca','experiencia','modo-emision','diseno'].map(name=>'<script src="./'+name+'.js?v=biblioteca-1"></script>').join('\n')+'\n'+app.replaceAll('await CertBridge.waitForPublication(bridgeBatch);','await Promise.resolve();');
}
async function encrypt(source){
  const salt=randomBytes(16),iv=randomBytes(12),base=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  const key=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt']);
  const ciphertext=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,gzipSync(source));
  return {v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:600000,payload:Buffer.concat([salt,iv,Buffer.from(ciphertext)]).toString('base64')};
}
let oldEnvelope,externalEnvelope,modernEnvelope,invalidEnvelope;
test.beforeAll(async()=>{oldEnvelope=await encrypt(legacySource());externalEnvelope=await encrypt(legacySource({external:true}));modernEnvelope=await encrypt(modernSource());invalidEnvelope=await encrypt(htmlStart+'<p>Fuente sintética sin integración reconocible</p>\n</body>\n</html>');});

async function setup(page,{scenario='',envelope=oldEnvelope,holdRepoRead=0,acceptedToken=token,holdConnectionInit=false,holdRemember=false,trackRemember=false,sessionToken=null}={}){
  const requests=[],apiCalls=[],errors=[];page.on('request',request=>requests.push({url:request.url(),body:request.postData(),headers:request.headers()}));page.on('pageerror',error=>errors.push(error.message));
  const gate={reads:0,pending:false,release:()=>{}};
  await page.addInitScript(()=>{
    const violations=[];window.fixtureEnforcedViolations=violations;
    const record=event=>{if(event.disposition==='enforce')violations.push(event.effectiveDirective);};
    document.addEventListener('securitypolicyviolation',record);
    // document.open elimina listeners: vuelve a observar antes de que el cargador escriba el HTML descifrado.
    const open=Document.prototype.open;
    Document.prototype.open=function(...args){const value=Reflect.apply(open,this,args);this.addEventListener('securitypolicyviolation',record);return value;};
  });
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='api.github.com'){
      const path=url.pathname,authorization=request.headers().authorization;apiCalls.push({path,method:request.method()});
      if(request.method()!=='GET')throw Error('Ninguna escritura está permitida en las pruebas del acceso.');
      if(path==='/repos/'+owner+'/'+repo){
        gate.reads++;
        if(gate.reads===holdRepoRead){gate.pending=true;await new Promise(resolve=>{gate.release=resolve;});if(request.failure())return;}
        if(scenario==='denied'||authorization!=='Bearer '+acceptedToken){await route.fulfill({status:403,json:{message:'fixture denied'}});return;}
        if(scenario==='network'){await route.abort('failed');return;}
        await route.fulfill({json:{private:scenario!=='public',name:repo,owner:{login:owner},permissions:{push:true},default_branch:'main'}});return;
      }
      if(path==='/repos/'+owner+'/'+repo+'/git/ref/heads/main'){await route.fulfill({json:{object:{sha:head}}});return;}
      if(path==='/repos/'+owner+'/'+repo+'/git/commits/'+head){await route.fulfill({json:{tree:{sha:tree}}});return;}
      if(path==='/repos/'+owner+'/'+repo+'/git/trees/'+tree){await route.fulfill({json:{truncated:scenario==='truncated',tree:scenario==='missing'?[]:[{path:'generador/carga.eyf',type:'blob',mode:'100644',sha:blob}]}});return;}
      if(path==='/repos/'+owner+'/'+repo+'/git/blobs/'+blob){await route.fulfill({json:{encoding:'base64',content:Buffer.from(JSON.stringify(envelope)).toString('base64')}});return;}
      // El acceso puede consultar la numeración pública sin escribir registros.
      if(path==='/repos/'+owner+'/verificar/git/ref/heads/main'){await route.fulfill({json:{object:{sha:head}}});return;}
      if(path==='/repos/'+owner+'/verificar/git/commits/'+head){await route.fulfill({json:{tree:{sha:tree}}});return;}
      if(path==='/repos/'+owner+'/verificar/git/trees/'+tree){await route.fulfill({json:{truncated:false,tree:[]}});return;}
      throw Error('Solicitud API sin fixture: '+path);
    }
    if(url.origin!==origin){await route.abort('blockedbyclient');return;}
    if(url.searchParams.get('v')==='biblioteca-1'&&/\/generador\/[^/]+\.js$/.test(url.pathname)){await route.fulfill({contentType:'text/javascript',body:'window.cachedStaleModuleExecuted=true;'});return;}
    const path=resolve(root,'.'+decodeURIComponent(url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname));
    if(!path.startsWith(root+sep)){await route.fulfill({status:403});return;}
    try{
      let body=await readFile(path);
      if(path.endsWith(sep+'conexion-local.js')&&(holdConnectionInit||holdRemember||trackRemember)){
        body=body.toString('utf8')+'\n;(function(){const connection=EyfConnection;window.EyfConnection=Object.freeze({...connection,'
          +(holdConnectionInit?'exists:async(...args)=>{window.fixtureConnectionInitPending=true;await new Promise(resolve=>{window.fixtureReleaseConnectionInit=resolve;});return connection.exists(...args);},':'')
          +(holdRemember||trackRemember?'remember:async(...args)=>{window.fixtureRememberCalls=(window.fixtureRememberCalls||0)+1;'+(holdRemember?'window.fixtureRememberPending=true;await new Promise(resolve=>{window.fixtureReleaseRemember=resolve;});':'')+'try{return await connection.remember(...args);}finally{window.fixtureRememberFinished=true;}},':'')
          +'});})();';
      }
      await route.fulfill({contentType:({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[extname(path)]||'application/octet-stream',headers:extname(path)==='.html'?headersForPath(url.pathname):undefined,body});
    }catch{await route.fulfill({status:404,body:'fixture missing'});}
  });
  if(sessionToken!==null)await page.addInitScript(value=>sessionStorage.setItem('verificar.githubToken',value),sessionToken);
  const response=await page.goto(origin+'/generador/index.html');return {requests,apiCalls,errors,gate,headers:response.headers()};
}
async function unlock(page,{key=password,credential=token}={}){await expect(page.locator('#private-open')).toBeEnabled();if(await page.locator('#private-token').isHidden())await page.locator('#private-change').click();await page.locator('#private-token').fill(credential);await page.locator('#private-password').fill(key);await page.locator('#private-open').click();}

test('el HTML público no incluye la carga cifrada, contraseña ni plantillas',async({page})=>{
  const {apiCalls,errors}=await setup(page);await expect(page.locator('#private-form')).toBeVisible();expect(apiCalls).toEqual([]);
  const html=await page.content();expect(html).not.toContain('id="d"');expect(html).not.toContain(oldEnvelope.payload);expect(html).not.toContain('private-fixture-ready');expect(html).not.toContain(password);expect(errors).toEqual([]);
});
test('el acceso privado cabe en pantallas de 320, 390 y 1365 píxeles',async({page})=>{
  const state=await setup(page);
  for(const width of [320,390,1365]){await page.setViewportSize({width,height:844});const box=await page.locator('main').boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
  expect(state.apiCalls).toEqual([]);expect(state.errors).toEqual([]);
});
for(const [name,source]of [['antiguo',()=>oldEnvelope],['con puente externo antiguo',()=>externalEnvelope],['moderno con módulos incrustados',()=>modernEnvelope]])test('abre generador '+name+' conservando el almacenamiento privado y emisión real',async({page})=>{
  const state=await setup(page,{envelope:source()});await unlock(page);await expect(page.locator('#private-fixture-ready')).toBeVisible();await expect(page.locator('#eyf-library-open')).toBeVisible();await expect(page.locator('#eyf-test-mode')).toHaveCount(0);
  const result=await page.evaluate(()=>({privateConfig:CertBridge.PRIVATE_CONFIG,privacy:CertBridge.CONFIG.privacyVersion,test:EyfEmissionMode.isTest(),crypto:typeof EyfVaultCrypto.encrypt,staleBridge:window.staleBridgeExecuted||false,staleIntegrator:window.staleIntegratorExecuted||false,staleModules:window.staleModules||[],passwordFields:document.querySelectorAll('input[type=password]').length,localKeys:Object.keys(localStorage),session:{...sessionStorage},html:document.documentElement.innerHTML}));
  expect(result.privateConfig).toEqual({owner,repo});expect(result.privacy).toBe(2);expect(result.test).toBe(false);expect(result.crypto).toBe('function');expect(result.staleBridge).toBe(false);expect(result.staleIntegrator).toBe(false);expect(result.staleModules).toEqual([]);expect(result.localKeys).toEqual([]);expect(result.session).toEqual({'verificar.githubToken':token});expect(result.html).not.toContain(password);
  expect(state.requests.filter(request=>new URL(request.url).pathname==='/generador/puente.js')).toHaveLength(1);expect(state.requests.every(request=>!request.url.includes(token)&&!request.url.includes(password)&&(!request.body||!request.body.includes(password)))).toBe(true);expect(page.url()).not.toContain(password);expect(state.apiCalls.every(call=>call.method==='GET')).toBe(true);expect(state.errors).toEqual([]);
  expect(await page.evaluate(()=>!!window.cachedStaleModuleExecuted)).toBe(false);
  expect(state.headers['content-security-policy']).toBe(headersForPath('/generador/index.html')['Content-Security-Policy']);
  expect(state.headers['content-security-policy-report-only']).toBe(headersForPath('/generador/index.html')['Content-Security-Policy-Report-Only']);
  expect(await page.evaluate(()=>fixtureEnforcedViolations)).toEqual([]);
  for(const name of ['pdf-ef','integracion','biblioteca','experiencia','modo-emision','diseno']){const loaded=state.requests.filter(request=>new URL(request.url).pathname==='/generador/'+name+'.js');expect(loaded).toHaveLength(1);expect(new URL(loaded[0].url).searchParams.get('v')).toBe(name==='pdf-ef'?'web-1':name==='integracion'?'pdf-web-4':name==='biblioteca'?'confirmacion-1':'rapidez-1');}
});
for(const scenario of ['denied','public','network','missing','truncated'])test('el acceso privado falla cerrado: '+scenario,async({page})=>{
  const state=await setup(page,{scenario});await unlock(page);await expect(page.locator('#private-open')).toBeEnabled();await expect(page.locator('#private-status')).not.toHaveText('');await expect(page.locator('#private-fixture-ready')).toHaveCount(0);await expect(page.locator('#private-password')).toHaveValue('');expect(state.apiCalls.every(call=>call.method==='GET')).toBe(true);expect(state.errors).toEqual([]);
});
test('una contraseña incorrecta no instala el proveedor ni abre la biblioteca',async({page})=>{
  const state=await setup(page);await unlock(page,{key:'otra777'});await expect(page.locator('#private-status')).toContainText('clave');await expect(page.locator('#private-open')).toBeEnabled();await expect(page.locator('#private-fixture-ready')).toHaveCount(0);expect(await page.evaluate(()=>typeof EyfVaultCrypto)).toBe('undefined');expect(state.errors).toEqual([]);
});

async function assertCleared(page,state){
  await expect(page.locator('#private-open')).toBeEnabled();
  await expect(page.locator('#private-form')).toBeVisible();
  await expect(page.locator('#private-fixture-ready')).toHaveCount(0);
  await expect(page.locator('#private-token')).toHaveValue('');
  await expect(page.locator('#private-password')).toHaveValue('');
  await expect(page.locator('#private-connection')).toBeHidden();
  await expect(page.locator('#private-change')).toBeVisible();
  await expect(page.locator('#private-status')).toContainText('Token retirado');
  expect(await page.evaluate(()=>({token:sessionStorage.getItem(CertBridge.TOKEN_KEY),provider:typeof EyfVaultCrypto,privateClient:!!CertBridge.PRIVATE_CONFIG}))).toEqual({token:null,provider:'undefined',privateClient:false});
  expect(state.errors).toEqual([]);
}

test('borrar token aborta el acceso pendiente y no se restaura al llegar la respuesta',async({page})=>{
  const state=await setup(page,{holdRepoRead:1});
  await page.evaluate(()=>{const fetchOriginal=window.fetch;window.fetch=(url,options)=>{if(options&&options.signal)window.loaderSignal=options.signal;return fetchOriginal(url,options);};});
  await unlock(page);await expect.poll(()=>state.gate.pending).toBe(true);
  await page.locator('#private-clear').click();expect(await page.evaluate(()=>window.loaderSignal.aborted)).toBe(true);
  state.gate.release();await assertCleared(page,state);
});

test('borrar token durante PBKDF invalida el acceso antes de instalar las claves',async({page})=>{
  const state=await setup(page);
  await page.evaluate(()=>{const derive=crypto.subtle.deriveKey.bind(crypto.subtle);let calls=0;crypto.subtle.deriveKey=async(...args)=>{if(++calls===1){window.kdfPending=true;await new Promise(resolve=>{window.releaseKdf=resolve;});}return derive(...args);};});
  await unlock(page);await expect.poll(()=>page.evaluate(()=>!!window.kdfPending)).toBe(true);
  await page.locator('#private-clear').click();await page.evaluate(()=>window.releaseKdf());await assertCleared(page,state);
});

test('borrar token durante la instalación del cifrado elimina también el proveedor tardío',async({page})=>{
  const state=await setup(page);
  await page.evaluate(()=>{const provider=EyfCrypto;window.EyfCrypto=Object.freeze({install:async(...args)=>{window.cryptoPending=true;await new Promise(resolve=>{window.releaseCrypto=resolve;});return provider.install(...args);}});});
  await unlock(page);await expect.poll(()=>page.evaluate(()=>!!window.cryptoPending)).toBe(true);
  await page.locator('#private-clear').click();await page.evaluate(()=>window.releaseCrypto());await assertCleared(page,state);
});

test('borrar token dentro de la instalación privada no reabre ni restituye la sesión',async({page})=>{
  const state=await setup(page,{holdRepoRead:2});await unlock(page);await expect.poll(()=>state.gate.pending).toBe(true);
  expect(await page.evaluate(()=>!!CertBridge.PRIVATE_CONFIG)).toBe(true);
  await page.locator('#private-clear').click();state.gate.release();await assertCleared(page,state);
});

async function savedEnvelope(page){
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('eyf-connection-v1',1);
    request.onerror=()=>reject(Error('No se pudo leer la fixture cifrada'));
    request.onsuccess=()=>{const database=request.result,query=database.transaction('connection','readonly').objectStore('connection').get('github');query.onerror=()=>{database.close();reject(Error('No se pudo leer la fixture cifrada'));};query.onsuccess=()=>{resolve(query.result||null);database.close();};};
  }));
}
async function rememberLogin(page){
  await expect(page.locator('#private-remember')).toHaveCount(0);await unlock(page);await expect(page.locator('#private-fixture-ready')).toBeVisible();
}
async function enterSaved(page,key=password){await page.locator('#private-password').fill(key);await page.locator('#private-open').click();}
function assertEncryptedConnection(envelope,credentials=[token]){
  expect(envelope).toMatchObject({v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:600000});
  expect(Object.keys(envelope).sort()).toEqual(['v','alg','kdf','iterations','salt','iv','data'].sort());
  expect(Buffer.from(envelope.salt,'base64')).toHaveLength(16);expect(Buffer.from(envelope.iv,'base64')).toHaveLength(12);
  expect(Buffer.from(envelope.data,'base64').length).toBeGreaterThan(16);
  const raw=JSON.stringify(envelope);expect(raw).not.toContain(password);
  for(const credential of credentials){expect(raw).not.toContain(credential);expect(raw).not.toContain(Buffer.from(credential).toString('base64'));}
}

test('el acceso espera la conexión local y muestra solo la contraseña sin opciones de guardado',async({page})=>{
  const state=await setup(page,{holdConnectionInit:true});await page.waitForFunction(()=>window.fixtureConnectionInitPending);
  await expect(page.locator('#private-open')).toBeDisabled();expect(state.apiCalls).toEqual([]);
  await page.evaluate(()=>fixtureReleaseConnectionInit());await expect(page.locator('#private-open')).toBeEnabled();
  await expect(page.locator('#private-connection')).toBeHidden();await expect(page.locator('#private-remember')).toHaveCount(0);await expect(page.locator('#private-saved')).toBeVisible();
  await expect(page.locator('#private-change')).toHaveText('Configurar conexión una sola vez');
  expect(await page.locator('#private-form input:visible').evaluateAll(inputs=>inputs.map(input=>input.id))).toEqual(['private-password']);
  expect(await savedEnvelope(page)).toBeNull();expect(state.errors).toEqual([]);
});

test('el token se cifra automáticamente y otra pestaña entra solo con la contraseña',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first);await rememberLogin(first);
  assertEncryptedConnection(await savedEnvelope(first));expect(await first.evaluate(()=>Object.keys(localStorage))).toEqual([]);await first.close();
  const next=await context.newPage(),state=await setup(next);await expect(next.locator('#private-open')).toBeEnabled();
  expect(await next.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBeNull();
  await expect(next.locator('#private-saved')).toBeVisible();await expect(next.locator('#private-connection')).toBeHidden();await expect(next.locator('#private-token')).toBeHidden();expect(state.apiCalls).toEqual([]);
  await enterSaved(next);await expect(next.locator('#private-fixture-ready')).toBeVisible();
  expect(await next.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBe(token);expect(await next.evaluate(()=>Object.keys(localStorage))).toEqual([]);
  assertEncryptedConnection(await savedEnvelope(next));expect(state.errors).toEqual([]);await context.close();
});

test('un acceso correcto guarda la conexión sin checkbox ni una elección adicional',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first);await expect(first.locator('#private-open')).toBeEnabled();await expect(first.locator('#private-remember')).toHaveCount(0);await expect(first.locator('#private-token')).toBeHidden();await unlock(first);await expect(first.locator('#private-fixture-ready')).toBeVisible();
  assertEncryptedConnection(await savedEnvelope(first));await first.close();
  const next=await context.newPage(),state=await setup(next);await expect(next.locator('#private-open')).toBeEnabled();await expect(next.locator('#private-connection')).toBeHidden();await expect(next.locator('#private-saved')).toBeVisible();await expect(next.locator('#private-remember')).toHaveCount(0);expect(state.apiCalls).toEqual([]);await context.close();
});

test('una clave incorrecta para la conexión recordada no realiza solicitudes API',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first);await rememberLogin(first);await first.close();
  const next=await context.newPage(),state=await setup(next);await expect(next.locator('#private-saved')).toBeVisible();await enterSaved(next,'clave-local-equivocada');
  await expect(next.locator('#private-open')).toBeEnabled();await expect(next.locator('#private-status')).not.toHaveText('');await expect(next.locator('#private-fixture-ready')).toHaveCount(0);
  expect(state.apiCalls).toEqual([]);expect(await next.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBeNull();expect(await next.evaluate(()=>typeof EyfVaultCrypto)).toBe('undefined');
  assertEncryptedConnection(await savedEnvelope(next));expect(state.errors).toEqual([]);await context.close();
});

test('olvidar la conexión elimina el cifrado persistente y la sesión',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first);await rememberLogin(first);await first.close();
  const next=await context.newPage(),state=await setup(next);await expect(next.locator('#private-saved')).toBeVisible();await next.locator('#private-clear').click();await assertCleared(next,state);
  await expect(next.locator('#private-connection')).toBeHidden();await expect(next.locator('#private-saved')).toBeVisible();await expect(next.locator('#private-change')).toHaveText('Configurar conexión una sola vez');expect(await savedEnvelope(next)).toBeNull();await next.close();
  const last=await context.newPage();await setup(last);await expect(last.locator('#private-open')).toBeEnabled();await expect(last.locator('#private-token')).toBeHidden();await expect(last.locator('#private-saved')).toBeVisible();await expect(last.locator('#private-change')).toHaveText('Configurar conexión una sola vez');expect(await last.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBeNull();await context.close();
});

test('cambiar el token reemplaza la conexión cifrada solo tras un acceso correcto',async({browser})=>{
  const replacement='github_pat_PRIVATE_LOADER_FIXTURE_UPDATED',context=await browser.newContext(),first=await context.newPage();await setup(first);await rememberLogin(first);const previous=await savedEnvelope(first);await first.close();
  const next=await context.newPage();await setup(next,{acceptedToken:replacement});await expect(next.locator('#private-saved')).toBeVisible();
  await enterSaved(next);await expect(next.locator('#private-open')).toBeEnabled();await expect(next.locator('#private-status')).not.toHaveText('');await expect(next.locator('#private-fixture-ready')).toHaveCount(0);expect(await savedEnvelope(next)).toEqual(previous);
  await next.locator('#private-change').click();await expect(next.locator('#private-connection')).toBeVisible();
  await unlock(next,{credential:replacement});await expect(next.locator('#private-fixture-ready')).toBeVisible();const updated=await savedEnvelope(next);assertEncryptedConnection(updated,[token,replacement]);expect(updated.iv).not.toBe(previous.iv);expect(updated.data).not.toBe(previous.data);await next.close();
  const last=await context.newPage(),state=await setup(last,{acceptedToken:replacement});await expect(last.locator('#private-saved')).toBeVisible();await enterSaved(last);await expect(last.locator('#private-fixture-ready')).toBeVisible();
  expect(await last.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBe(replacement);expect(state.requests.filter(request=>new URL(request.url).hostname==='api.github.com').every(request=>request.headers.authorization==='Bearer '+replacement)).toBe(true);expect(state.errors).toEqual([]);await context.close();
});

for(const failure of ['denied','password','transform'])test('recordar no guarda una conexión si falla '+failure,async({page})=>{
  const state=await setup(page,{scenario:failure==='denied'?'denied':'',envelope:failure==='transform'?invalidEnvelope:oldEnvelope});
  await unlock(page,{key:failure==='password'?'otra-clave-local':password});
  await expect(page.locator('#private-open')).toBeEnabled();await expect(page.locator('#private-status')).not.toHaveText('');await expect(page.locator('#private-fixture-ready')).toHaveCount(0);expect(await savedEnvelope(page)).toBeNull();expect(state.errors).toEqual([]);
});

test('olvidar durante el guardado impide una conexión que termine de persistirse tarde',async({page})=>{
  const state=await setup(page,{holdRemember:true});await unlock(page);await page.waitForFunction(()=>window.fixtureRememberPending);
  await page.locator('#private-clear').click();await expect(page.locator('#private-status')).toContainText('Token retirado');
  await page.evaluate(()=>fixtureReleaseRemember());await page.waitForFunction(()=>window.fixtureRememberFinished);await assertCleared(page,state);expect(await savedEnvelope(page)).toBeNull();
});

test('el token de una sesión anterior se migra automáticamente sin volver a pegarlo',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage(),state=await setup(first,{sessionToken:token});
  await expect(first.locator('#private-open')).toBeEnabled();await expect(first.locator('#private-token')).toBeHidden();await expect(first.locator('#private-remember')).toHaveCount(0);expect(await savedEnvelope(first)).toBeNull();expect(state.apiCalls).toEqual([]);
  await enterSaved(first);await expect(first.locator('#private-fixture-ready')).toBeVisible();assertEncryptedConnection(await savedEnvelope(first));expect(await first.evaluate(()=>Object.keys(localStorage))).toEqual([]);await first.close();
  const next=await context.newPage(),saved=await setup(next);await expect(next.locator('#private-open')).toBeEnabled();expect(await next.evaluate(()=>sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBeNull();await expect(next.locator('#private-token')).toBeHidden();await enterSaved(next);await expect(next.locator('#private-fixture-ready')).toBeVisible();expect(saved.errors).toEqual([]);await context.close();
});

test('Abrir sin conexión revela la configuración sin borrar la clave ni consultar la API',async({page})=>{
  const state=await setup(page);await expect(page.locator('#private-open')).toBeEnabled();await expect(page.locator('#private-token')).toBeHidden();
  await page.locator('#private-password').fill(password);await page.locator('#private-open').click();
  await expect(page.locator('#private-connection')).toBeVisible();await expect(page.locator('#private-token')).toBeFocused();await expect(page.locator('#private-password')).toHaveValue(password);
  await expect(page.locator('#private-status')).toContainText('La clave que escribiste se conserva');expect(state.apiCalls).toEqual([]);expect(await savedEnvelope(page)).toBeNull();
  await page.locator('#private-token').fill(token);await page.locator('#private-open').click();await expect(page.locator('#private-fixture-ready')).toBeVisible();assertEncryptedConnection(await savedEnvelope(page));expect(state.errors).toEqual([]);
});

test('abrir una conexión ya guardada no vuelve a cifrar ni escribir el mismo token',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first,{trackRemember:true});await rememberLogin(first);
  const previous=await savedEnvelope(first);assertEncryptedConnection(previous);expect(await first.evaluate(()=>window.fixtureRememberCalls||0)).toBe(1);await first.close();
  const next=await context.newPage(),state=await setup(next,{trackRemember:true});await expect(next.locator('#private-open')).toBeEnabled();await expect(next.locator('#private-token')).toBeHidden();await enterSaved(next);await expect(next.locator('#private-fixture-ready')).toBeVisible();
  expect(await next.evaluate(()=>window.fixtureRememberCalls||0)).toBe(0);expect(await savedEnvelope(next)).toEqual(previous);expect(state.errors).toEqual([]);await context.close();
});

test('acceso guardado reutiliza la clave de archivos y ejecuta solo dos derivaciones PBKDF2',async({browser})=>{
  const context=await browser.newContext(),first=await context.newPage();await setup(first);await rememberLogin(first);await first.close();
  const next=await context.newPage();
  await next.addInitScript(()=>{
    const original=crypto.subtle.deriveKey.bind(crypto.subtle);window.fixtureDerivations=[];
    crypto.subtle.deriveKey=(algorithm,...rest)=>{window.fixtureDerivations.push({name:algorithm.name,iterations:algorithm.iterations});return original(algorithm,...rest);};
  });
  const state=await setup(next);await expect(next.locator('#private-open')).toBeEnabled();await enterSaved(next);await expect(next.locator('#private-fixture-ready')).toBeVisible();
  expect(await next.evaluate(()=>window.fixtureDerivations)).toEqual([{name:'PBKDF2',iterations:600000},{name:'PBKDF2',iterations:600000}]);
  expect(await next.evaluate(()=>!!EyfVaultCrypto&&!!CertBridge.PRIVATE_CONFIG)).toBe(true);expect(state.errors).toEqual([]);await context.close();
});
