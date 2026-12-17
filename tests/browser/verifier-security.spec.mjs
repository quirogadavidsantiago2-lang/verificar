import {test,expect} from '@playwright/test';
import {randomBytes,webcrypto} from 'node:crypto';
import QRCode from 'qrcode';

const row={n:'PERSONA FICTICIA PRIVADA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'Tunja',f:'2026-12-08',i:'Instructor ficticio',r:'Rgi.980001'};
const legacy={lote:'T3ST',creado:'2026-12-08T12:00:00Z',registros:{A123:row}},empty={version:1,anulados:{}};
// Las consultas de red abortadas no deben condicionar la espera al evento load de Firefox.
const visit=(page,url,options={})=>page.goto(url,{waitUntil:'domcontentloaded',...options});
const serverDate='Tue, 08 Dec 2026 12:34:56 GMT';
test('el lote TEST está reservado: no tiene validez ni dispara consultas de datos',async({page})=>{
  const reads=[];page.on('request',request=>{if(new URL(request.url()).pathname.includes('/data/'))reads.push(request.url());});
  for(const code of ['TEST-A123','TEST-Z999']){
    await visit(page,'/?c='+code);await expect(page.locator('#e-titulo')).toHaveText('Certificado de prueba — sin validez');await expect(page.locator('#v-valido')).toBeHidden();
  }
  expect(reads).toEqual([]);
});
async function legacyMock(page,{date=serverDate}={}){await page.route('**/data/T3ST.json',route=>route.fulfill({json:legacy,headers:date?{Date:date}:{}}));}
async function statusMock(page,value=empty,{date=serverDate,status=200}={}){await page.route('**/data/anulados.json',route=>route.fulfill({json:value,status,headers:date?{Date:date}:{}}));}
async function encrypted({code='T3ST-A123',record=row,key=randomBytes(32)}={}){
  const iv=randomBytes(12),cryptoKey=await webcrypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
  const data=Buffer.from(await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('E&F certificado v2|'+code)},cryptoKey,new TextEncoder().encode(JSON.stringify(record))));
  return {key:key.toString('base64url'),value:{v:2,lote:'T3ST',creado:legacy.creado,registros:{A123:{iv:iv.toString('base64'),data:data.toString('base64')}}}};
}

test('un código protegido sin clave pide el enlace completo sin declarar inexistencia ni validez',async({page})=>{
  const reads=[];page.on('request',request=>{if(request.url().includes('/data/'))reads.push(request.url());});
  await page.route('**/data/T3ST.json',route=>route.fulfill({status:404}));
  await page.route('**/data/T3ST.indice.json',route=>route.fulfill({json:{v:2,lote:'T3ST',registros:{A123:{r:'Rgi.980001'}}}}));
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#e-titulo')).toHaveText('Necesitas el enlace completo');await expect(page.locator('#e-detalle')).toContainText('QR original');await expect(page.locator('#v-valido')).toBeHidden();
  expect(reads.some(url=>url.includes('.v2.json'))).toBe(false);expect(reads.filter(url=>url.includes('anulados.json'))).toHaveLength(1);expect(await page.content()).not.toContain(row.n);
});
test('el índice protegido no inventa un certificado ausente ni acepta un índice incompatible',async({page})=>{
  await page.route('**/data/T3ST.json',route=>route.fulfill({status:404}));
  let value={v:2,lote:'T3ST',registros:{A123:{}}};await page.route('**/data/T3ST.indice.json',route=>route.fulfill({json:value}));
  await visit(page,'/?c=T3ST-Z999');await expect(page.locator('#e-titulo')).toHaveText('No encontramos este certificado');await expect(page.locator('#v-valido')).toBeHidden();
  value={v:2,lote:'OTRO',registros:{A123:{}}};await visit(page,'/?c=T3ST-A123');await expect(page.locator('#e-titulo')).toHaveText('No pudimos leer el registro');await expect(page.locator('#v-valido')).toBeHidden();
});
test('el formulario vincula la ayuda, enfoca un formato incorrecto y permite corregirlo',async({page})=>{
  await visit(page,'/',{waitUntil:'domcontentloaded'});const input=page.locator('#codigo');await expect(input).toHaveAttribute('aria-describedby','codigo-ayuda aviso-codigo');await expect(page.locator('#codigo-ayuda')).toContainText('enlace completo');
  await input.fill('incompleto');await page.getByRole('button',{name:'Verificar',exact:true}).click();await expect(input).toBeFocused();await expect(input).toHaveAttribute('aria-invalid','true');await expect(page.locator('#aviso-codigo')).toBeVisible();
  await input.fill('T3ST-A123');await expect(input).not.toHaveAttribute('aria-invalid','true');await expect(page.locator('#aviso-codigo')).toBeHidden();
});

test('fecha de consulta usa Date del estado y no el reloj del dispositivo',async({page})=>{
  await page.clock.setFixedTime(new Date('2045-06-01T00:00:00Z'));
  await legacyMock(page,{date:'Mon, 07 Dec 2026 10:00:00 GMT'});await statusMock(page);
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-valido')).toBeVisible();
  await expect(page.locator('#v-fecha')).toHaveAttribute('datetime','2026-12-08T12:34:56.000Z');await expect(page.locator('#v-consulta')).toHaveText('Consultado el ');
});
test('sin Date fiable identifica claramente la hora de este equipo',async({page})=>{
  await page.clock.setFixedTime(new Date('2045-06-01T00:00:00Z'));await legacyMock(page,{date:null});await statusMock(page,empty,{date:null});
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-valido')).toBeVisible();await expect(page.locator('#v-consulta')).toContainText('hora de este equipo');await expect(page.locator('#v-fecha')).toHaveAttribute('datetime','2045-06-01T00:00:00.000Z');
});
test('un código anulado no se presenta válido y el motivo siempre es texto',async({page})=>{
  await legacyMock(page);const attack='<img src=x onerror="window.__revocationXss=1">';
  await statusMock(page,{version:1,anulados:{'T3ST-A123':{fecha:'2026-12-08T10:00:00-05:00',motivo:attack}}});
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#e-titulo')).toHaveText('Certificado anulado');await expect(page.locator('#v-valido')).toBeHidden();
  await expect(page.locator('#e-detalle')).toContainText(attack);await expect(page.locator('#e-detalle img')).toHaveCount(0);expect(await page.evaluate(()=>window.__revocationXss)).toBeUndefined();
});
for(const scenario of ['404','red','json','version','fecha','motivo','extra','unicode','espacios','año-cero'])test('estado de anulación '+scenario+' falla cerrado',async({page})=>{
  await legacyMock(page);
  if(scenario==='red')await page.route('**/data/anulados.json',route=>route.abort('failed'));
  else if(scenario==='json')await page.route('**/data/anulados.json',route=>route.fulfill({contentType:'application/json',body:'{'}));
  else if(scenario==='404')await statusMock(page,empty,{status:404});
  else if(scenario==='version')await statusMock(page,{...empty,version:2});
  else if(scenario==='extra')await statusMock(page,{...empty,inesperado:true});
  else await statusMock(page,{version:1,anulados:{'OTRO-B234':{fecha:scenario==='fecha'?'2026-02-30T10:00:00Z':scenario==='año-cero'?'0000-01-01T10:00:00Z':'2026-12-08T10:00:00Z',motivo:scenario==='motivo'?'\n':scenario==='unicode'?'Motivo\u200b':scenario==='espacios'?' Motivo ':'Prueba ficticia'}}});
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#e-titulo')).toHaveText('No pudimos comprobar el estado del certificado');await expect(page.locator('#v-valido')).toBeHidden();await expect(page.locator('#btn-reintentar')).toBeVisible();
});
test('no declara válido mientras la consulta de anulaciones siga pendiente',async({page})=>{
  await legacyMock(page);let release;await page.route('**/data/anulados.json',async route=>{await new Promise(resolve=>{release=resolve;});await route.fulfill({json:empty});});
  await visit(page,'/?c=T3ST-A123');await expect.poll(()=>typeof release).toBe('function');await expect(page.locator('#v-cargando')).toBeVisible();await expect(page.locator('#v-valido')).toBeHidden();
  release();await expect(page.locator('#v-valido')).toBeVisible();
});
test('una respuesta tardía de anulaciones no cambia la navegación posterior',async({page})=>{
  await legacyMock(page);let release;await page.route('**/data/anulados.json',async route=>{await new Promise(resolve=>{release=resolve;});await route.fulfill({json:empty});});
  await visit(page,'/?c=T3ST-A123');await expect.poll(()=>typeof release).toBe('function');await page.evaluate(()=>{history.pushState(null,'','/');dispatchEvent(new PopStateEvent('popstate'));});release();
  await expect(page.locator('#v-inicio')).toBeVisible();await expect(page.locator('#v-valido')).toBeHidden();
});
test('volver desde BFCache vuelve a comprobar las anulaciones',async({page})=>{
  await legacyMock(page);let reads=0;
  const revoked={version:1,anulados:{'T3ST-A123':{fecha:'2026-12-08T10:00:00Z',motivo:'Prueba ficticia de nueva consulta'}}};
  await page.route('**/data/anulados.json',route=>route.fulfill({json:++reads===1?empty:revoked}));
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-valido')).toBeVisible();
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect(page.locator('#e-titulo')).toHaveText('Certificado anulado');await expect(page.locator('#v-valido')).toBeHidden();expect(reads).toBe(2);
});
test('sin clave usa únicamente formato legado y la barra pública no enlaza el generador',async({page})=>{
  await legacyMock(page);await statusMock(page);const requests=[];page.on('request',request=>requests.push(request.url()));
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-valido')).toBeVisible();expect(requests.some(url=>url.includes('.v2.json'))).toBe(false);await expect(page.locator('header a[href*="generador"]')).toHaveCount(0);
  const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');expect(csp).toContain("script-src 'self';");expect(csp).not.toContain('cdn.');
});
test('conserva el esquema legado que permite horas y registro en texto',async({page})=>{
  await statusMock(page);await page.route('**/data/T3ST.json',route=>route.fulfill({json:{...legacy,registros:{A123:{...row,h:'8 horas',r:'REGISTRO HISTÓRICO'}}}}));
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-valido')).toBeVisible();await expect(page.locator('[data-campo="h"] dd')).toHaveText('8 horas');await expect(page.locator('[data-campo="r"] dd')).toHaveText('REGISTRO HISTÓRICO');
});
test('v2 descifra con AAD; la clave no sale por solicitudes ni storage',async({page})=>{
  const fixture=await encrypted(),requests=[];await statusMock(page);
  await page.route('**/data/T3ST.v2.json',route=>route.fulfill({json:fixture.value}));page.on('request',request=>requests.push({url:request.url(),body:request.postData(),headers:request.headers()}));
  await visit(page,'/?c=T3ST-A123#k='+fixture.key);await expect(page.locator('#v-nombre')).toHaveText(row.n);await expect(page.locator('#v-valido')).toBeVisible();
  expect(requests.some(request=>request.url.includes('/data/T3ST.json'))).toBe(false);expect(JSON.stringify(requests)).not.toContain(fixture.key);
  expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
});
for(const scenario of ['clave','aad','documento','duplicada'])test('v2 rechaza '+scenario+' y nunca recurre a legado',async({page})=>{
  const fixture=await encrypted({code:scenario==='aad'?'T3ST-B234':'T3ST-A123',record:scenario==='documento'?{...row,d:'123456789'}:row});await statusMock(page);await legacyMock(page);
  let legacyReads=0;await page.route('**/data/T3ST.json',route=>{legacyReads++;return route.fulfill({json:legacy});});
  await page.route('**/data/T3ST.v2.json',route=>route.fulfill({json:fixture.value}));const key=scenario==='clave'?randomBytes(32).toString('base64url'):fixture.key;
  await visit(page,'/?c=T3ST-A123#k='+key+(scenario==='duplicada'?'&k='+key:''));await expect(page.locator('#v-error')).toBeVisible();await expect(page.locator('#v-valido')).toBeHidden();expect(legacyReads).toBe(0);
  expect(await page.locator('body').textContent()).not.toContain('123456789');
});
test('pegar enlace v2 conserva la clave solo en el fragmento y limpia el campo manual',async({page})=>{
  const fixture=await encrypted();await statusMock(page);await page.route('**/data/T3ST.v2.json',route=>route.fulfill({json:fixture.value}));await visit(page,'/');
  await page.locator('#codigo').fill('https://example.invalid/verificar/?c=T3ST-A123#k='+fixture.key);await page.getByRole('button',{name:'Verificar',exact:true}).click();
  await expect(page.locator('#v-valido')).toBeVisible();expect(new URL(page.url()).hash).toBe('#k='+fixture.key);expect(new URL(page.url()).hostname).toBe('127.0.0.1');await expect(page.locator('#codigo')).toHaveValue('T3ST-A123');
});
test('cámara sintética verifica un QR v2 usando únicamente jsQR local',async({page,browserName})=>{
  test.skip(browserName!=='chromium','La cámara sintética usa canvas.captureStream de Chromium.');
  await page.addInitScript(()=>{window.fixtureEnforcedViolations=[];document.addEventListener('securitypolicyviolation',event=>{if(event.disposition==='enforce')fixtureEnforcedViolations.push(event.effectiveDirective);});});
  const fixture=await encrypted(),url='https://example.invalid/verificar/?c=T3ST-A123#k='+fixture.key,qr=await QRCode.toDataURL(url,{width:512,margin:4,errorCorrectionLevel:'M'}),requests=[];
  await statusMock(page);await page.route('**/data/T3ST.v2.json',route=>route.fulfill({json:fixture.value}));page.on('request',request=>requests.push(request.url()));
  await page.addInitScript(qr=>{navigator.mediaDevices.getUserMedia=async()=>{const image=new Image();image.src=qr;await image.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=512;canvas.getContext('2d').drawImage(image,0,0);return canvas.captureStream(10);};},qr);
  await visit(page,'/');await page.locator('#btn-escanear').click();await expect(page.locator('#v-valido')).toBeVisible();expect(requests.some(url=>url.endsWith('/vendor/jsQR.js'))).toBe(true);expect(requests.every(url=>new URL(url).hostname==='127.0.0.1')).toBe(true);expect(requests.join('\n')).not.toContain(fixture.key);
  expect(await page.evaluate(()=>fixtureEnforcedViolations)).toEqual([]);
});
