import {visit} from './navigation.mjs';
import {test,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {randomBytes,webcrypto} from 'node:crypto';
import {headersForPath,VERIFIER_CSP,MINIMUM_CSP} from '../../scripts/headers-pages.mjs';
const root=resolve(import.meta.dirname,'../..');let server,base;
test.beforeAll(async()=>{
 server=spawn(process.execPath,[resolve(root,'tests/server.mjs')],{cwd:root,env:{...process.env,PORT:'0',PUBLIC_DIR:''},stdio:['ignore','pipe','pipe']});
 base=await new Promise((resolve,reject)=>{let text='';const timeout=setTimeout(()=>reject(Error('El servidor de headers no arrancó.')),10000);server.once('error',reject);server.once('exit',code=>reject(Error('Servidor terminó: '+code)));server.stdout.on('data',part=>{text+=part;const match=/EYF_SERVER_URL=(http:\/\/127\.0\.0\.1:\d+)/.exec(text);if(match){clearTimeout(timeout);resolve(match[1]);}});});
});
test.afterAll(()=>{if(server)server.kill();});
async function recordViolations(page){await page.addInitScript(()=>{window.enforcedViolations=[];document.addEventListener('securitypolicyviolation',event=>{if(event.disposition==='enforce')enforcedViolations.push(event.effectiveDirective);});});}
async function encryptedFixture(){
 const code='C5P0-A123',key=randomBytes(32),iv=randomBytes(12),record={n:'PERSONA FICTICIA CSP',d:'***123',c:'CURSO FICTICIO',h:'8',l:'Tunja',f:'2026-12-08',i:'Instructor ficticio',r:'Rgi.980002'};
 const cryptoKey=await webcrypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
 const data=Buffer.from(await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('E&F certificado v2|'+code)},cryptoKey,new TextEncoder().encode(JSON.stringify(record))));
 return {code,key:key.toString('base64url'),record,value:{v:2,lote:'C5P0',creado:'2026-12-08T12:00:00Z',registros:{A123:{iv:iv.toString('base64'),data:data.toString('base64')}}}};
}

test('verificador aplica CSP y cabeceras compartidas sin bloquear la consulta pública',async({page})=>{
 await recordViolations(page);const response=await visit(page,base+'/?c=DEMO-AAAA');await expect(page.locator('#v-demo')).toBeVisible();
 for(const[name,value]of Object.entries(headersForPath('/')))expect(response.headers()[name.toLowerCase()]).toBe(value);
 expect(response.headers()['content-security-policy']).toBe(VERIFIER_CSP);expect(await page.evaluate(()=>enforcedViolations)).toEqual([]);
});
for(const revoked of [false,true])test('CSP real permite consultar un certificado v2 '+(revoked?'anulado':'válido')+' sin violaciones',async({page})=>{
 const fixture=await encryptedFixture();await recordViolations(page);
 await page.route('**/data/C5P0.v2.json',route=>route.fulfill({json:fixture.value}));
 await page.route('**/data/anulados.json',route=>route.fulfill({json:{version:1,anulados:revoked?{[fixture.code]:{fecha:'2026-12-08T12:00:00Z',motivo:'Anulación ficticia de comprobación CSP'}}:{}}}));
 const response=await visit(page,base+'/?c='+fixture.code+'#k='+fixture.key);
 expect(response.headers()['content-security-policy']).toBe(VERIFIER_CSP);
 if(revoked){await expect(page.locator('#e-titulo')).toHaveText('Certificado anulado');await expect(page.locator('#v-valido')).toBeHidden();}
 else{await expect(page.locator('#v-valido')).toBeVisible();await expect(page.locator('#v-nombre')).toHaveText(fixture.record.n);}
 expect(await page.evaluate(()=>enforcedViolations)).toEqual([]);
});
test('acceso del generador conserva inline compatible y CSP estricta solo en Report-Only',async({page})=>{
 await recordViolations(page);const response=await visit(page,base+'/generador/');await expect(page.locator('#private-open')).toBeEnabled();await expect(page.locator('#private-password')).toBeVisible();
 expect(response.headers()['content-security-policy']).toBe(MINIMUM_CSP);expect(response.headers()['content-security-policy-report-only']).toContain("script-src 'self'");
 expect(await page.evaluate(()=>getComputedStyle(document.querySelector('main')).backgroundColor)).toBe('rgb(255, 255, 255)');expect(await page.evaluate(()=>enforcedViolations)).toEqual([]);
});
test('404 no expone archivos internos y conserva nosniff, CSP y revalidación',async({request})=>{
 for(const path of ['/.git/config','/node_modules/playwright/package.json','/generador/carga.eyf','/assets/%2e%2e/.env','/scripts/build-pages.mjs','/data/NOEX.json']){
  const response=await request.get(base+path);expect(response.status()).toBe(404);expect(await response.text()).toBe('Not found');expect(response.headers()['x-content-type-options']).toBe('nosniff');expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");expect(response.headers()['cache-control']).toBe('no-cache');
 }
});
test('frame-ancestors impide incrustar el verificador en otra página',async({page})=>{
 await visit(page,base+'/404.html');
 const response=page.waitForResponse(response=>response.url()===base+'/');
 await page.evaluate(()=>{window.fixtureFrameLoaded=false;const frame=document.createElement('iframe');frame.src='/';frame.id='blocked-frame';frame.onload=()=>{window.fixtureFrameLoaded=true;};document.body.append(frame);});
 await response;await page.waitForFunction(()=>window.fixtureFrameLoaded);
 await expect.poll(()=>page.locator('#blocked-frame').evaluate(frame=>{try{return !frame.contentDocument||!frame.contentDocument.querySelector('.eyf-portal');}catch{return true;}})).toBe(true);
});
