import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {cloudFixture,libraryPage,archiveFixture,originalBytes,batchFixture,syntheticPassword} from './vault-harness.mjs';

test('nube cifrada: nombres, documento y archivo no aparecen en los sobres publicados',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);
  await archiveFixture(page);
  expect(cloud.stages).toHaveLength(1);
  const uploaded=JSON.stringify(cloud.stages);
  for(const secret of ['MARIA PRUEBA BIBLIOTECA','PEDRO PRUEBA BIBLIOTECA','BRIGADAS AVANZADAS','Certificados_Prueba.pptx','PPTX-PRIVATE-FILE-CONTENT'])expect(uploaded).not.toContain(secret);
  for(const envelope of Object.values(cloud.stages[0])){
    expect(envelope).toMatchObject({v:1,alg:'AES-GCM'});
    expect(Buffer.from(envelope.salt,'base64')).toHaveLength(16);
    expect(Buffer.from(envelope.iv,'base64')).toHaveLength(12);
    expect(Buffer.from(envelope.data,'base64').length).toBeGreaterThanOrEqual(16);
  }
  const decrypted=await page.evaluate(async()=>{
    const list=await CertBridge.listLibrary();const entry=await CertBridge.readLibraryBlob(list[0].sha);
    return JSON.parse(new TextDecoder().decode(await EyfVaultCrypto.decrypt(entry)));
  });
  expect(JSON.stringify(decrypted)).toContain('MARIA PRUEBA BIBLIOTECA');
  expect(JSON.stringify(decrypted)).not.toContain('800000123');
  await page.close();
});

test('biblioteca busca por persona, curso y registro sin mostrar coincidencias ajenas',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);
  await archiveFixture(page);await page.evaluate(()=>EyfLibrary.open());
  await expect(page.locator('.eyf-library-card')).toHaveCount(1);
  for(const value of ['maria','brigadas','1251','T123']){
    await page.locator('#eyf-library-search').fill(value);await expect(page.locator('.eyf-library-card')).toHaveCount(1);
  }
  await page.locator('#eyf-library-search').fill('NO EXISTE ESTA PERSONA');
  await expect(page.locator('.eyf-library-card')).toHaveCount(0);
  await page.close();
});

test('otro equipo abre la nube con la misma clave y descarga exactamente el mismo archivo',async({browser})=>{
  const cloud=cloudFixture(),first=await browser.newContext();
  const page=await libraryPage(first,cloud);await archiveFixture(page);await first.close();
  const second=await browser.newContext();const remote=await libraryPage(second,cloud);
  await remote.evaluate(()=>EyfLibrary.open());await expect(remote.locator('.eyf-library-card')).toHaveCount(1);
  const downloadEvent=remote.waitForEvent('download');await remote.locator('[data-action="download"]').click();
  const download=await downloadEvent;
  expect(download.suggestedFilename()).toBe('Certificados_Prueba.pptx');
  expect(readFileSync(await download.path())).toEqual(originalBytes);
  expect(cloud.reads).toBeGreaterThan(0);
  expect(cloud.stages).toHaveLength(1);
  await second.close();
});

test('clave equivocada no revela nombres ni permite descargar',async({browser})=>{
  const cloud=cloudFixture(),first=await browser.newContext();
  const page=await libraryPage(first,cloud);await archiveFixture(page);await first.close();
  const second=await browser.newContext();const other=await libraryPage(second,cloud,syntheticPassword+'-incorrecta');
  let downloads=0;other.on('download',()=>downloads++);
  await other.evaluate(()=>EyfLibrary.open());
  await expect(other.locator('#eyf-library-status')).not.toHaveText('');
  await expect(other.locator('.eyf-library-card')).toHaveCount(0);
  await expect(other.locator('#eyf-library-results')).not.toContainText('MARIA PRUEBA BIBLIOTECA');
  expect(downloads).toBe(0);await second.close();
});

test('sobre alterado es rechazado y no descarga un archivo corrupto',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);await archiveFixture(page);
  const fileEntry=cloud.entries[0];const artifact=cloud.envelopes.get(fileEntry.fileSha);
  artifact.data=(artifact.data[0]==='A'?'B':'A')+artifact.data.slice(1);
  await page.evaluate(()=>EyfLibrary.open());await expect(page.locator('.eyf-library-card')).toHaveCount(1);
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('[data-action="download"]').click();
  await expect(page.locator('#eyf-library-status')).toContainText(/clave|dañad|abrir|verificar/i);
  expect(downloads).toBe(0);await page.close();
});

test('error al subir la copia en nube rechaza la emisión y no entrega archivos',async({browser})=>{
  const cloud=cloudFixture({failUpload:true}),page=await libraryPage(browser,cloud);
  let downloads=0;page.on('download',()=>downloads++);
  const result=await page.evaluate(async({batch,content})=>{
    try{await EyfLibrary.archive(batch,new Blob([Uint8Array.from(content)]),'privado.pptx',{template:'normal'});return false;}
    catch{return true;}
  },{batch:batchFixture,content:[...originalBytes]});
  expect(result).toBe(true);expect(cloud.entries).toHaveLength(0);expect(downloads).toBe(0);await page.close();
});

test('emisión pendiente se recupera desde otro equipo sin cambiar lote, códigos ni Rgi',async({browser})=>{
  const cloud=cloudFixture({pending:true}),first=await browser.newContext();
  const page=await libraryPage(first,cloud);await archiveFixture(page);await first.close();
  const second=await browser.newContext();const remote=await libraryPage(second,cloud);
  await remote.evaluate(()=>EyfLibrary.open());await expect(remote.locator('[data-action="resume"]')).toBeVisible();
  const event=remote.waitForEvent('download');await remote.locator('[data-action="resume"]').click();
  expect(readFileSync(await (await event).path())).toEqual(originalBytes);
  expect(cloud.resumeCalls).toHaveLength(1);
  const meta=cloud.resumeCalls[0][0];expect(meta.lote).toBe('T123');
  const serial=JSON.stringify(meta);for(const value of ['A123','B234','Rgi.1251','Rgi.1252'])expect(serial).toContain(value);
  expect(cloud.stages).toHaveLength(1);await second.close();
});

test('sin desbloquear con contraseña la biblioteca no intenta abrir archivos de la nube',async({browser})=>{
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud);
  await page.evaluate(()=>{delete window.EyfVaultCrypto;});
  await page.evaluate(()=>EyfLibrary.open());
  await expect(page.locator('#eyf-library-status')).toContainText(/clave|desbloque|proteg/i);
  expect(cloud.reads).toBe(0);await page.close();
});

test('cancelar la recuperación impide una descarga tardía aunque la publicación termine después',async({browser})=>{
  const cloud=cloudFixture({pending:true}),page=await libraryPage(browser,cloud);await archiveFixture(page);
  const original=cloud.call;let release;
  const gate=new Promise(resolve=>{release=resolve;});
  cloud.call=async request=>{if(request.method==='resumeArchived')await gate;return original(request);};
  await page.evaluate(()=>{
    const resume=CertBridge.resumeArchived;
    CertBridge.resumeArchived=(...args)=>resume(...args).finally(()=>{window.fixtureResumeSettled=true;window.fixtureResumeAborted=args[3].signal.aborted;});
  });
  await page.evaluate(()=>EyfLibrary.open());
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('[data-action="resume"]').click();
  await page.locator('#eyf-library-cancel').click();
  await expect(page.locator('#eyf-library-status')).toContainText('Espera cancelada');
  release();await page.waitForFunction(()=>window.fixtureResumeSettled);
  expect(await page.evaluate(()=>window.fixtureResumeAborted)).toBe(true);
  expect(downloads).toBe(0);await page.close();
});
