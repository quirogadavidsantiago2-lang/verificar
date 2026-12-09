import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {cloudFixture,libraryPage,archiveFixture,batchFixture} from './vault-harness.mjs';

const card=page=>page.locator('.eyf-library-card[data-lote="T123"]');
async function open(page){await page.evaluate(()=>EyfLibrary.open());await expect(page.locator('#eyf-library-dialog')).toBeVisible();}
async function details(page){const detail=card(page).locator('details.eyf-library-certificates');await detail.locator('summary').click();return detail;}
async function fixture(browserOrContext,options={}){
  const cloud=cloudFixture(),page=await libraryPage(browserOrContext,cloud);
  await page.evaluate(()=>{CertBridge.CONFIG={...CertBridge.CONFIG,baseURL:'https://certificados.example.test/verificar/'};});
  await archiveFixture(page,options);await open(page);return {cloud,page};
}

test('detalle cerrado por defecto muestra participantes, documentos parciales, Rgi y enlaces correctos',async({browser})=>{
  const {cloud,page}=await fixture(browser);const detail=card(page).locator('details.eyf-library-certificates');
  await expect(detail).toHaveJSProperty('open',false);await expect(detail.locator('li.eyf-library-certificate')).toHaveCount(0);
  await detail.locator('summary').click();await expect(detail.locator('li.eyf-library-certificate')).toHaveCount(2);
  for(const [id,record] of Object.entries(batchFixture.registros)){
    const code='T123-'+id,row=detail.locator('li.eyf-library-certificate[data-code="'+code+'"]');
    await expect(row).toContainText(record.n);await expect(row).toContainText(record.d);await expect(row).toContainText(record.r);
    await expect(row.locator('code.eyf-library-code')).toHaveText(code);
    const link=row.locator('a.eyf-library-verify');
    await expect(link).toHaveAttribute('href','https://certificados.example.test/verificar/?c='+code);
    await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel',/\bnoopener\b/);
    await expect(row.locator('button[data-action="copy"]')).toBeVisible();
  }
  for(const fullDocument of ['800000123','800000456'])await expect(card(page)).not.toContainText(fullDocument);
  await detail.locator('summary').click();await detail.locator('summary').click();
  await expect(detail.locator('li.eyf-library-certificate')).toHaveCount(2);
  expect(cloud.stages).toHaveLength(1);await page.close();
});

test('las emisiones pendientes permiten copiar códigos y explican por qué todavía no ofrecen verificación',async({browser})=>{
  const cloud=cloudFixture({pending:true}),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  const detail=card(page).locator('details.eyf-library-certificates');await expect(detail.locator('li.eyf-library-certificate')).toHaveCount(0);
  await detail.locator('summary').click();await expect(detail.locator('li.eyf-library-certificate')).toHaveCount(2);
  await expect(detail.locator('a.eyf-library-verify')).toHaveCount(0);
  await expect(detail.locator('button[data-action="copy"]')).toHaveCount(2);
  await expect(detail).toContainText('La verificación estará disponible cuando termine la publicación.');
  await page.close();
});

test('Copiar espera el portapapeles y confirma en un estado accesible el código exacto',async({browser})=>{
  const {page}=await fixture(browser);await details(page);
  await page.evaluate(()=>{
    window.fixtureCopied=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>{
      fixtureCopied.push(value);return new Promise(resolve=>{window.fixtureCopyResolve=resolve;});
    }}});
  });
  const row=card(page).locator('li.eyf-library-certificate[data-code="T123-A123"]');
  await row.locator('button[data-action="copy"]').click();
  expect(await page.evaluate(()=>fixtureCopied)).toEqual(['T123-A123']);
  await expect(page.locator('#eyf-library-status')).not.toContainText(/copiado/i);
  await page.evaluate(()=>fixtureCopyResolve());
  const status=page.locator('#eyf-library-status');await expect(status).toHaveAttribute('role','status');
  await expect(status).toBeVisible();await expect(status).toContainText(/copiado/i);await expect(status).toContainText('T123-A123');await page.close();
});

test('si el portapapeles falla ofrece copia manual sin ocultar el código ni lanzar errores',async({browser})=>{
  const {page}=await fixture(browser),errors=[];page.on('pageerror',error=>errors.push(error.message));await details(page);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Permiso denegado en prueba sintética');}}}));
  const row=card(page).locator('li.eyf-library-certificate[data-code="T123-B234"]');
  await row.locator('button[data-action="copy"]').click();
  const status=page.locator('#eyf-library-status');await expect(status).toHaveAttribute('role','status');await expect(status).toBeVisible();
  await expect(status).toContainText(/manualmente/i);await expect(status).not.toContainText(/copiado/i);
  await expect(row.locator('code.eyf-library-code')).toBeVisible();await expect(row.locator('button[data-action="copy"]')).toBeEnabled();
  expect(errors).toEqual([]);await page.close();
});
test('v2 sin permiso de portapapeles selecciona el enlace completo con su clave para copiar manualmente',async({browser})=>{
  const key='A'.repeat(43),link='https://certificados.example.test/verificar/?c=T123-A123#k='+key;
  const v2={...batchFixture,publicPayload:{v:2,lote:batchFixture.lote,creado:batchFixture.creado,registros:{}},publicIndex:{},verificationUrls:{A123:link,B234:'https://certificados.example.test/verificar/?c=T123-B234#k='+('B'.repeat(43))}};
  const {page,cloud}=await fixture(browser,{batch:v2}),requests=[],errors=[];page.on('request',request=>requests.push(request.url()));page.on('pageerror',error=>errors.push(error.message));await details(page);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Permiso denegado en prueba sintética');}}}));
  const row=card(page).locator('[data-code="T123-A123"]');await row.locator('[data-action="copy"]').click();
  const input=row.locator('.eyf-library-manual-link input');await expect(input).toBeVisible();await expect(input).toHaveJSProperty('readOnly',true);await expect(input).toHaveValue(link);
  expect(await input.evaluate(el=>({focused:document.activeElement===el,start:el.selectionStart,end:el.selectionEnd}))).toEqual({focused:true,start:0,end:link.length});
  await expect(row.locator('a.eyf-library-verify')).toHaveAttribute('href',link);await expect(page.locator('#eyf-library-status')).toContainText('enlace completo');await expect(page.locator('#eyf-library-status')).toContainText('#k=');await expect(page.locator('#eyf-library-status')).not.toContainText(key);
  expect(await page.evaluate(()=>JSON.stringify({session:{...sessionStorage},local:{...localStorage}}))).not.toContain(key);expect(requests).toEqual([]);expect(errors).toEqual([]);expect(cloud.stages).toHaveLength(1);await page.close();
});
test('v2 sin enlace válido no degrada la copia a un código que no descifra el certificado',async({browser})=>{
  const v2={...batchFixture,publicPayload:{v:2,lote:batchFixture.lote,creado:batchFixture.creado,registros:{}},verificationUrls:{}};
  const {page}=await fixture(browser,{batch:v2});await details(page);await page.evaluate(()=>{window.badCopyCalls=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>badCopyCalls.push(text)}});});
  const row=card(page).locator('[data-code="T123-A123"]');await expect(row.locator('[data-action="copy"]')).toBeDisabled();await expect(row.locator('a.eyf-library-verify')).toHaveCount(0);
  await row.locator('[data-action="copy"]').evaluate(button=>button.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  await expect(page.locator('#eyf-library-status')).toContainText('enlace privado no está disponible');expect(await page.evaluate(()=>badCopyCalls)).toEqual([]);await page.close();
});

test('el filtro actualiza el contador y cada tarjeta identifica el archivo guardado',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);
  await archiveFixture(page,{name:'Certificados_Prueba.pptx'});
  const other={...batchFixture,lote:'V567',branch:'certificados/lote-V567-BBBB',registros:{C345:{...batchFixture.registros.A123,n:'ANA SEGUNDA EMISION',r:'Rgi.1253'}},codes:[]};
  await archiveFixture(page,{batch:other,name:'Certificados_Rescate.pptx'});await open(page);
  const count=page.locator('#eyf-library-count');await expect(count).toHaveAttribute('role','status');await expect(count).toHaveAttribute('aria-live','polite');
  await expect(count).toContainText(/2 emisiones/);await expect(count).toContainText(/3 certificados/);
  await expect(card(page).locator('.eyf-library-filename')).toContainText('Certificados_Prueba.pptx');
  await expect(page.locator('.eyf-library-card[data-lote="V567"] .eyf-library-filename')).toContainText('Certificados_Rescate.pptx');
  await page.locator('#eyf-library-search').fill('maria');await expect(page.locator('.eyf-library-card')).toHaveCount(1);
  await expect(count).toContainText(/1 emisión/);await expect(count).toContainText(/2 certificados/);
  await page.locator('#eyf-library-search').fill('NO HAY NINGUNA COINCIDENCIA');await expect(page.locator('.eyf-library-card')).toHaveCount(0);
  await expect(count).toContainText(/0 emisiones/);await expect(count).toContainText(/0 certificados/);
  await page.close();
});

test('en móvil de 390px los detalles, nombres y archivos largos no provocan desbordamiento horizontal',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const longBatch={...batchFixture,registros:{...batchFixture.registros,A123:{...batchFixture.registros.A123,n:'PARTICIPANTECONNOMBRELARGODEPRUEBASINSEPARACIONES'.repeat(5)}}};
  const {page}=await fixture(context,{batch:longBatch,name:'Certificados_'+('ARCHIVO_DE_PRUEBA_'.repeat(7))+'.pptx'});await details(page);
  const sizes=await page.evaluate(()=>{
    const dialog=document.getElementById('eyf-library-dialog'),detail=document.querySelector('details.eyf-library-certificates'),card=document.querySelector('.eyf-library-card'),bounds=card.getBoundingClientRect();
    return {viewport:innerWidth,page:document.documentElement.scrollWidth,dialog:dialog.scrollWidth,dialogWidth:dialog.clientWidth,detail:detail.scrollWidth,detailWidth:detail.clientWidth,left:bounds.left,right:bounds.right};
  });
  expect(sizes.page).toBeLessThanOrEqual(sizes.viewport+1);expect(sizes.dialog).toBeLessThanOrEqual(sizes.dialogWidth+1);
  expect(sizes.detail).toBeLessThanOrEqual(sizes.detailWidth+1);expect(sizes.left).toBeGreaterThanOrEqual(0);expect(sizes.right).toBeLessThanOrEqual(sizes.viewport);
  await context.close();
});
test('un primer error muestra biblioteca indisponible y permite reintentar sin sugerir que está vacía',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);const original=cloud.call;
  cloud.call=async request=>{if(request.method==='listLibrary')throw Error('Conexión interrumpida en prueba');return original(request);};
  await open(page);await expect(page.locator('.eyf-library-card')).toHaveCount(0);await expect(page.locator('[data-state="unavailable"]')).toContainText('Biblioteca temporalmente no disponible');await expect(page.locator('#eyf-library-dialog')).not.toContainText('Tu biblioteca comienza');
  await expect(page.locator('#eyf-library-count')).toHaveText('Consulta no disponible');await expect(page.locator('#eyf-library-refresh')).toBeEnabled();await expect(page.locator('#eyf-library-retry')).toBeEnabled();
  cloud.call=original;await page.locator('#eyf-library-retry').click();await expect(card(page)).toHaveCount(1);await expect(page.locator('#eyf-library-retry')).toHaveCount(0);await expect(page.locator('#eyf-library-status')).not.toContainText('No se pudo consultar');await page.close();
});
test('entradas que no se abren con la clave tampoco se presentan como una biblioteca nueva',async({browser})=>{
  const cloud=cloudFixture(),first=await libraryPage(browser,cloud);await archiveFixture(first);await first.close();
  const page=await libraryPage(browser,cloud,'otra-clave-ficticia');await open(page);await expect(page.locator('[data-state="unavailable"]')).toBeVisible();await expect(page.locator('#eyf-library-dialog')).not.toContainText('Tu biblioteca comienza');await expect(page.locator('#eyf-library-dialog')).not.toContainText('MARIA PRUEBA BIBLIOTECA');await expect(page.locator('#eyf-library-retry')).toBeEnabled();await page.close();
});
test('un refresco fallido conserva la última lista en RAM y el reintento exitoso la reemplaza',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);
  const second={...batchFixture,lote:'V567',branch:'certificados/lote-V567-BBBB',registros:{C345:{...batchFixture.registros.A123,n:'ANA SEGUNDA EMISION',r:'Rgi.1253'}},codes:[]};await archiveFixture(page,{batch:second});await open(page);
  const original=cloud.call;let failure='index';cloud.call=async request=>{if(failure==='index'&&request.method==='listLibrary'||failure==='blob'&&request.method==='readLibraryBlob')throw Error('Fallo de actualización simulado');return original(request);};
  for(const phase of ['index','blob']){
    failure=phase;await page.locator('#eyf-library-refresh').click();await expect(page.locator('#eyf-library-status')).toContainText('Mostrando la última consulta; no se pudo actualizar');await expect(page.locator('.eyf-library-card')).toHaveCount(2);await expect(page.locator('#eyf-library-count')).toContainText('2 de 2 emisiones');await expect(page.locator('#eyf-library-refresh')).toBeEnabled();await expect(card(page).locator('[data-action="download"]')).toBeEnabled();
  }
  await page.locator('#eyf-library-search').fill('maria');await expect(page.locator('.eyf-library-card')).toHaveCount(1);await expect(page.locator('#eyf-library-status')).toContainText('última consulta');expect(cloud.resumeCalls).toHaveLength(0);
  failure=null;await page.locator('#eyf-library-search').fill('');await archiveFixture(page,{batch:{...second,lote:'W678',branch:'certificados/lote-W678-CCCC',registros:{D456:{...second.registros.C345,n:'PERSONA TERCERA EMISION',r:'Rgi.1254'}}}});
  await page.locator('#eyf-library-refresh').click();await expect(page.locator('.eyf-library-card')).toHaveCount(3);await expect(page.locator('#eyf-library-status')).not.toContainText('no se pudo actualizar');await expect(page.locator('#eyf-library-count')).toContainText('3 de 3 emisiones');await page.close();
});
for(const missing of ['crypto','bridge'])test('perder '+missing+' limpia nombres en lugar de conservar la lista anterior',async({browser})=>{
  const {page}=await fixture(browser);await expect(card(page)).toBeVisible();await page.evaluate(missing=>{if(missing==='crypto')window.EyfVaultCrypto=null;else window.CertBridge=null;},missing);
  await page.locator('#eyf-library-refresh').click();await expect(page.locator('.eyf-library-card')).toHaveCount(0);await expect(page.locator('#eyf-library-dialog')).not.toContainText('MARIA PRUEBA BIBLIOTECA');await expect(page.locator('[data-state="unavailable"]')).toBeVisible();await expect(page.locator('#eyf-library-refresh')).toBeEnabled();await page.close();
});
test('Ver más permite recorrer 201 emisiones sin releer la API y conserva los detalles ya abiertos',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud),base=await archiveFixture(page);
  await page.evaluate(()=>EyfLibrary.markPublished('T123'));
  const seeded=await page.evaluate(async base=>{
    const output=[];for(let i=0;i<201;i++){
      const lote='L'+i.toString(36).toUpperCase().padStart(3,'0'),creado=new Date(Date.parse(base.creado)+i*1000).toISOString();
      const row={...base.batch.registros.A123,n:'PERSONA '+lote,r:'Rgi.'+(5000+i)},meta={...base,lote,creado,names:[row.n],count:1,course:'CURSO '+lote,batch:{lote,creado,registros:{A123:row}},file:{...base.file,path:'biblioteca/archivos/'+lote+'.eyf',name:'Certificados_'+lote+'.pptx'}};
      output.push({lote,envelope:await EyfVaultCrypto.encrypt(new TextEncoder().encode(JSON.stringify(meta)))});
    }return output;
  },base);
  cloud.entries.length=0;cloud.publishedLotsSet.clear();
  for(const item of seeded){const sha=createHash('sha256').update(JSON.stringify(item.envelope)).digest('hex').slice(0,40);cloud.envelopes.set(sha,item.envelope);cloud.entries.push({path:'biblioteca/entradas/'+item.lote+'.eyf',sha});cloud.publishedLotsSet.add(item.lote);}
  await open(page);await expect(page.locator('.eyf-library-card')).toHaveCount(200);await expect(page.locator('#eyf-library-count')).toContainText('200 de 201 emisiones');await expect(page.locator('#eyf-library-more')).toBeVisible();const reads=cloud.reads;
  const first=page.locator('.eyf-library-card').first().locator('details');await first.locator('summary').click();await expect(first.locator('li')).toHaveCount(1);
  await page.locator('#eyf-library-more').click();await expect(page.locator('.eyf-library-card')).toHaveCount(201);await expect(page.locator('#eyf-library-count')).toContainText('201 de 201 emisiones');await expect(page.locator('#eyf-library-more')).toBeHidden();expect(cloud.reads).toBe(reads);await expect(first).toHaveJSProperty('open',true);await expect(first.locator('li')).toHaveCount(1);
  expect(await page.evaluate(()=>new Set([...document.querySelectorAll('.eyf-library-card')].map(card=>card.dataset.lote)).size)).toBe(201);expect(await page.evaluate(()=>document.activeElement.closest('.eyf-library-card')?.dataset.lote)).toBe('L000');
  await page.locator('#eyf-library-search').fill('PERSONA L000');await expect(page.locator('.eyf-library-card')).toHaveCount(1);await expect(page.locator('#eyf-library-count')).toContainText('1 de 1 emisión');await page.locator('#eyf-library-search').fill('');await expect(page.locator('.eyf-library-card')).toHaveCount(200);
  await page.locator('#eyf-library-more').click();await page.locator('#eyf-library-close').click();await open(page);await expect(page.locator('.eyf-library-card')).toHaveCount(200);expect(cloud.stages).toHaveLength(1);await page.close();
});
