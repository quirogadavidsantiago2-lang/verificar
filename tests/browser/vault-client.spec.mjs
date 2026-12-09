import {test,expect} from '@playwright/test';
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
