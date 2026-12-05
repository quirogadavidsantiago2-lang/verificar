import {test,expect} from '@playwright/test';
import {cloudFixture,libraryPage,archiveFixture,batchFixture,syntheticPassword} from './vault-harness.mjs';

const card=(page,lote)=>page.locator('.eyf-library-card[data-lote="'+lote+'"]');
const secondBatch={...batchFixture,lote:'V567',branch:'certificados/lote-V567-BBBB',registros:{C345:{...batchFixture.registros.A123,n:'ANA SEGUNDA PRUEBA',r:'Rgi.1253'},D456:{...batchFixture.registros.B234,n:'LUIS SEGUNDA PRUEBA',r:'Rgi.1254'}},codes:[]};
async function open(page){await page.evaluate(()=>EyfLibrary.open());await expect(page.locator('#eyf-library-dialog')).toBeVisible();}
async function askDelete(page,lote='T123'){
  await card(page,lote).locator('[data-action="delete"]').click();
  await expect(page.locator('#eyf-library-delete-dialog')).toBeVisible();
}
async function confirmDelete(page){await page.locator('#eyf-library-delete-confirm').click();}

test('cancelar Eliminar conserva la copia y la confirmación explica historial y certificados verificables',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  const before=[...cloud.envelopes.keys()];await askDelete(page);
  const dialog=page.locator('#eyf-library-delete-dialog');
  await expect(dialog).toContainText('T123');await expect(dialog).toContainText('BRIGADAS AVANZADAS');
  await expect(dialog).toContainText('Certificados_Prueba.pptx');await expect(dialog).toContainText('2026');
  await expect(dialog).toContainText(/certificados seguirán siendo verificables/i);
  await expect(dialog).toContainText(/GitHub conserva versiones anteriores en el historial/i);
  expect(cloud.deletes).toHaveLength(0);
  await page.locator('#eyf-library-delete-cancel').click();await expect(dialog).not.toBeVisible();
  await expect(card(page,'T123')).toHaveCount(1);expect(cloud.deletes).toHaveLength(0);
  await askDelete(page);await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();
  expect(cloud.deletes).toHaveLength(0);expect([...cloud.envelopes.keys()]).toEqual(before);await page.close();
});

test('eliminar quita solo la copia elegida y permanece así tras actualizar y abrir otro equipo',async({browser})=>{
  const cloud=cloudFixture(),first=await browser.newContext(),page=await libraryPage(first,cloud);
  await archiveFixture(page);await archiveFixture(page,{batch:secondBatch,name:'Segunda_Emision.pptx'});
  const preservedBatches=structuredClone([...cloud.publicBatches]),preservedHistory=[...cloud.envelopes.keys()];
  const expectedSha=cloud.entries.find(e=>e.path.endsWith('/T123.eyf')).sha;
  await open(page);await expect(page.locator('.eyf-library-card')).toHaveCount(2);
  await askDelete(page);await confirmDelete(page);await expect(card(page,'T123')).toHaveCount(0);
  await expect(card(page,'V567')).toHaveCount(1);expect(cloud.deletes).toEqual([{lote:'T123',metadataSha:expectedSha}]);
  expect(cloud.deleted).toHaveLength(1);expect([...cloud.publicBatches]).toEqual(preservedBatches);
  expect([...cloud.envelopes.keys()]).toEqual(preservedHistory);
  await page.locator('#eyf-library-refresh').click();await expect(page.locator('.eyf-library-card')).toHaveCount(1);
  await expect(card(page,'T123')).toHaveCount(0);await expect(card(page,'V567')).toHaveCount(1);await first.close();
  const second=await browser.newContext(),remote=await libraryPage(second,cloud);await open(remote);
  await expect(card(remote,'T123')).toHaveCount(0);await expect(card(remote,'V567')).toHaveCount(1);
  expect(cloud.entries).toHaveLength(1);expect(cloud.entries[0].filePath).toBe('biblioteca/archivos/V567.eyf');
  await second.close();
});

test('emisiones pendientes no ofrecen Eliminar',async({browser})=>{
  const cloud=cloudFixture({pending:true}),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  await expect(card(page,'T123').locator('[data-action="resume"]')).toBeVisible();
  await expect(card(page,'T123').locator('[data-action="delete"]')).toHaveCount(0);
  expect(cloud.deletes).toHaveLength(0);await page.close();
});

for(const failure of ['token','ci'])test('fallo de '+failure+' conserva la copia y vuelve a habilitar acciones',async({browser})=>{
  const cloud=cloudFixture({failDelete:failure}),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  const previous=[...cloud.publicBatches];await askDelete(page);await confirmDelete(page);
  await expect(page.locator('#eyf-library-status')).toContainText(failure==='token'?'token':'validación automática falló');
  await expect(card(page,'T123')).toHaveCount(1);
  await expect(card(page,'T123').locator('[data-action="delete"]')).toBeEnabled();
  await expect(card(page,'T123').locator('[data-action="download"]')).toBeEnabled();
  await expect(page.locator('#eyf-library-refresh')).toBeEnabled();
  expect(cloud.deletes).toHaveLength(1);expect(cloud.deleted).toHaveLength(0);expect([...cloud.publicBatches]).toEqual(previous);
  await page.locator('#eyf-library-refresh').click();await expect(card(page,'T123')).toHaveCount(1);
  await askDelete(page);await page.locator('#eyf-library-delete-cancel').click();expect(cloud.deletes).toHaveLength(1);await page.close();
});

test('doble confirmación ejecuta una sola eliminación y bloquea acciones concurrentes',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  const original=cloud.call;let release,calls=0;
  const gate=new Promise(resolve=>{release=resolve;});
  cloud.call=async request=>{if(request.method==='deleteLibrary'){calls++;await gate;}return original(request);};
  await askDelete(page);
  await page.evaluate(()=>{const button=document.getElementById('eyf-library-delete-confirm');button.dispatchEvent(new MouseEvent('click',{bubbles:true}));button.dispatchEvent(new MouseEvent('click',{bubbles:true}));});
  await expect.poll(()=>calls).toBe(1);
  await expect(page.locator('#eyf-library-status')).toContainText('Validando la eliminación');
  await expect(card(page,'T123').locator('[data-action="delete"]')).toBeDisabled();
  await expect(card(page,'T123').locator('[data-action="download"]')).toBeDisabled();
  await expect(page.locator('#eyf-library-refresh')).toBeDisabled();
  release();await expect(card(page,'T123')).toHaveCount(0);expect(cloud.deletes).toHaveLength(1);expect(calls).toBe(1);
  await expect(page.locator('#eyf-library-refresh')).toBeEnabled();await page.close();
});

test('clave incorrecta no revela copias ni ofrece Eliminar',async({browser})=>{
  const cloud=cloudFixture(),first=await browser.newContext(),page=await libraryPage(first,cloud);await archiveFixture(page);await first.close();
  const second=await browser.newContext(),other=await libraryPage(second,cloud,syntheticPassword+'-otra');await open(other);
  await expect(other.locator('.eyf-library-card')).toHaveCount(0);await expect(other.locator('[data-action="delete"]')).toHaveCount(0);
  await expect(other.locator('#eyf-library-results')).not.toContainText('MARIA PRUEBA BIBLIOTECA');
  expect(cloud.deletes).toHaveLength(0);await second.close();
});

test('una respuesta sin confirmación removed conserva la copia visible',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);await open(page);
  const original=cloud.call;
  cloud.call=async request=>request.method==='deleteLibrary'?{pending:true}:original(request);
  await askDelete(page);await confirmDelete(page);
  await expect(page.locator('#eyf-library-status')).toContainText('Todavía no se confirmó la eliminación');
  await expect(card(page,'T123')).toHaveCount(1);await expect(card(page,'T123').locator('[data-action="delete"]')).toBeEnabled();
  expect(cloud.entries).toHaveLength(1);expect(cloud.deleted).toHaveLength(0);await page.close();
});

test('eliminar desde otro equipo no resucita el borrador local de una emisión ya publicada',async({browser})=>{
  const cloud=cloudFixture(),first=await browser.newContext(),page=await libraryPage(first,cloud);
  // Archive succeeds but the tab never calls markPublished: the encrypted local journal remains.
  await archiveFixture(page);
  const localDrafts=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('EyfEncryptedLibrary');
    request.onerror=()=>reject(Error('No se pudo leer el diario sintético'));
    request.onsuccess=()=>{const database=request.result,query=database.transaction('drafts','readonly').objectStore('drafts').getAllKeys();query.onsuccess=()=>{resolve(query.result);database.close();};query.onerror=()=>reject(Error('No se pudo leer el diario sintético'));};
  }));
  expect(localDrafts).toContain('T123');
  const second=await browser.newContext(),remote=await libraryPage(second,cloud);await open(remote);
  await askDelete(remote);await confirmDelete(remote);await expect(card(remote,'T123')).toHaveCount(0);
  expect(cloud.publishedLotsSet.has('T123')).toBe(true);expect(cloud.entries).toHaveLength(0);
  await open(page);await expect(card(page,'T123')).toHaveCount(0);
  await page.locator('#eyf-library-refresh').click();await expect(card(page,'T123')).toHaveCount(0);
  await page.evaluate(()=>EyfLibrary.refresh());await expect(page.locator('.eyf-library-card')).toHaveCount(0);
  expect(cloud.deleted).toHaveLength(1);expect(cloud.publicBatches.has('T123')).toBe(true);
  await first.close();await second.close();
});
