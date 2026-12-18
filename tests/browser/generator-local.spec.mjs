// Optional private test. Supply GENERADOR_LOCAL pointing at the integrated HTML.
// No templates, signatures, generated certificates or credentials are part of this source.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { mockGitHub } from './mock-github.mjs';
import { pptxQRCodes, pdfQRCodes } from './artifact-qr.mjs';
import {privateGeneratorHTML} from './private-generator.mjs';
import {tenParticipants} from './ten-participants.mjs';

const generator = process.env.GENERADOR_LOCAL;
const root = process.env.GENERATOR_SOURCE_ROOT || resolve(import.meta.dirname, '../..');
const validator = process.env.VALIDATOR_PATH || join(root, 'scripts/validate-data.mjs');
const dummyToken = 'github_pat_TESTONLY000000000000';
const people = [['PERSONA DE PRUEBA UNO', '800000123'], ['PERSONA DE PRUEBA DOS', '800000456'], ['PERSONA DE PRUEBA TRES', '800000789']];

test('diez certificados reales: publicación automática y diez QR descargados',async({page})=>{
  test.setTimeout(60000);
  const state=await setup(page,{template:'normal',automaticMerge:true});
  await page.evaluate(()=>{rows=Array.from({length:10},(_,i)=>['PERSONA DE PRUEBA '+i,'800000'+(100+i)]);renderPreview();checkReady();});
  const event=page.waitForEvent('download',{timeout:55000});await emit(page);const download=await event;
  expect(state.api.main).toBe(true);expect(state.api.batches).toHaveLength(1);
  const batch=state.api.batches[0];validateBatch(batch);expect(Object.keys(batch.registros)).toHaveLength(10);
  const slides=await pptxQRCodes(readFileSync(await download.path()));expect(slides).toHaveLength(10);
  const urls=Object.keys(batch.registros).map(id=>'https://quirogadavidsantiago2-lang.github.io/verificar/?c='+batch.lote+'-'+id).sort();
  expect(slides.flatMap(s=>s.decoded.filter(u=>urls.includes(u))).sort()).toEqual(urls);
  const assigned=new Map(Object.values(batch.registros).map(row=>[row.n,row.r]));
  expect(Array.from({length:10},(_,i)=>assigned.get('PERSONA DE PRUEBA '+i))).toEqual(Array.from({length:10},(_,i)=>'Rgi.'+(1006+i)));
  await expect(page.locator('#regInicio')).toHaveValue('1016');
  await assertArchive(page,state,download,batch);
  expect(state.errors).toEqual([]);expect(state.api.unexpected).toEqual([]);
});
test.skip(!generator, 'Define GENERADOR_LOCAL para probar las plantillas privadas locales.');

async function setup(page, { template = 'normal', format = 'pptx', includeBavariaRgi = true, failArchive = false, participants=people, ...options } = {}) {
  const html = privateGeneratorHTML(generator,root), logs = [], errors = [];
  const archives=[];
  let downloads = 0;
  page.on('console', message => logs.push(message.text())); page.on('pageerror', error => errors.push(error.message)); page.on('download', () => downloads++);
  page.on('dialog', dialog => dialog.accept());
  // Every external request is blocked except explicit synthetic GitHub/Pages routes.
  await page.route('**/*', route => {
    const url=new URL(route.request().url());
    if(url.origin!=='http://127.0.0.1:4174')return route.abort('blockedbyclient');
    const name=/\/([a-z-]+\.js)$/.exec(url.pathname)?.[1];
    if(['puente.js','diseno.js','integracion.js','biblioteca.js','experiencia.js','cripto-biblioteca.js','actualizar-biblioteca.js','pdf-ef.js'].includes(name))return route.fulfill({contentType:'text/javascript',body:readFileSync(join(root,'generador',name))});
    if(/^\/assets\/[A-Za-z0-9_./-]+$/.test(url.pathname)&&!url.pathname.includes('..'))return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:readFileSync(join(root,url.pathname.slice(1)))});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  });
  const api = await mockGitHub(page, options);
  await page.goto('http://127.0.0.1:4174/generador-local'); await page.waitForFunction(() => typeof CertBridge === 'object' && typeof setTemplate === 'function');
  await page.addScriptTag({path:join(root,'generador/reglas-datos.js')});
  // Use the same real crypto/library/confirmation code as the unlocked page.
  // Only archive transport is replaced: the separate transport suite exercises Git blobs/trees/commits.
  await page.addScriptTag({path:join(root,'generador/cripto-biblioteca.js')});
  await page.exposeBinding('__testArchive',async(_,value)=>{
    archives.push(value);
    if(failArchive)throw Error('No se pudo guardar la copia cifrada de prueba.');
    return {metadataPath:'biblioteca/entradas/'+value.lote+'.eyf',filePath:'biblioteca/archivos/'+value.lote+'.eyf',fileSha:'e'.repeat(40)};
  });
  await page.evaluate(async()=>{
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('synthetic-test-password-library'),'PBKDF2',false,['deriveKey']);
    await EyfCrypto.install(key,crypto.getRandomValues(new Uint8Array(16)));
    const bridge=CertBridge;window.fixtureArchiveState={awaited:0,waits:0};
    window.CertBridge={...bridge,
      stageArchive:async(batch,metadata,artifact)=>{const result=await window.__testArchive({lote:batch.lote,metadata,artifact});fixtureArchiveState.awaited++;return result;},
      listLibrary:async()=>[],listPendingLibrary:async()=>[],
      waitForPublication:async(...args)=>{if(!fixtureArchiveState.awaited)throw Error('La publicación no puede terminar antes de guardar el archivo cifrado.');fixtureArchiveState.waits++;return bridge.waitForPublication(...args);}
    };
  });
  await page.waitForFunction(()=>window.EyfLibrary&&window.EyfExperience);
  await page.locator('#certbridge-settings').click();
  await page.locator('#certbridge-token').fill(dummyToken); await page.locator('#certbridge-token').press('Tab');
  await expect(page.locator('#certbridge-status')).toContainText('Siguiente Rgi sugerido: 1006');
  await page.evaluate(({ template, format, people, includeBavariaRgi }) => {
    setTemplate(template); rows = people;
    cursoInput.value = 'CURSO DE PRUEBA'; horasInput.value = '20'; ciudadInput.value = 'Tunja';
    diaInput.value = '2'; mesInput.value = 'diciembre'; anioInput.value = '2026'; instructorNombreInput.value = 'INSTRUCTOR DE PRUEBA';
    incluirRegBavaria.checked = includeBavariaRgi;
    document.getElementById('exportFormat').value = format;
    goToStep(5); checkReady();
  }, { template, format, people:participants, includeBavariaRgi });
  await expect(page.locator('#genBtn')).toBeEnabled();
  return { api, logs, errors, archives, downloads: () => downloads };
}
async function emit(page){
  await page.locator('#genBtn').click();
  await expect(page.locator('#eyf-confirm')).toBeVisible();
  await page.locator('#eyf-confirm-submit').click();
}
async function assertArchive(page,state,download,batch){
  expect(state.archives).toHaveLength(1);
  const envelope=state.archives[0];
  for(const value of [envelope.metadata,envelope.artifact])expect(value).toMatchObject({v:1,alg:'AES-GCM'});
  const raw=JSON.stringify(envelope);
  for(const record of Object.values(batch.registros))expect(raw).not.toContain(record.n);
  const result=await page.evaluate(async({metadata,artifact})=>({metadata:JSON.parse(new TextDecoder().decode(await EyfVaultCrypto.decrypt(metadata))),bytes:[...await EyfVaultCrypto.decrypt(artifact)],waits:fixtureArchiveState.waits,awaited:fixtureArchiveState.awaited}),envelope);
  expect(result.metadata.batch).toEqual(batch);expect(Buffer.from(result.bytes)).toEqual(readFileSync(await download.path()));
  expect(result.awaited).toBe(1);expect(result.waits).toBe(1);
}
function validateBatch(batch) {
  const dir = mkdtempSync(join(tmpdir(), 'generador-test-'));
  try {
    writeFileSync(join(dir, batch.lote + '.json'), JSON.stringify(batch));
    const result = spawnSync(process.execPath, [validator, dir], { encoding: 'utf8' }); expect(result.status, result.stdout + result.stderr).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
for (const [template, format] of ['bavaria','normal','bomberos','bolivar'].flatMap(template=>['pptx','pdf'].map(format=>[template,format]))) {
  test('generador real: tres personas, QR del archivo descargado ' + template + ' ' + format, async ({ page }) => {
    const state = await setup(page, { template, format, autoPublish: true });
    const event = page.waitForEvent('download'); await emit(page); const download = await event;
    const bytes = readFileSync(await download.path());
    expect(state.api.batches).toHaveLength(1); const batch = state.api.batches[0]; validateBatch(batch);
    const ids = Object.keys(batch.registros); expect(ids).toHaveLength(3);
    const urls = ids.map(id => 'https://quirogadavidsantiago2-lang.github.io/verificar/?c=' + batch.lote + '-' + id).sort();
    expect(Object.values(batch.registros).map(record => record.d).sort()).toEqual(['***123', '***456', '***789']);
    if (template === 'bolivar') expect(Object.values(batch.registros).every(record => !('r' in record))).toBe(true);
    else expect(Object.values(batch.registros).map(record => record.r).sort()).toEqual(['Rgi.1006', 'Rgi.1007', 'Rgi.1008']);
    if (format === 'pptx') {
      const slides = await pptxQRCodes(bytes); expect(slides).toHaveLength(3);
      const decoded = slides.flatMap(slide => slide.decoded.filter(url => urls.includes(url))).sort(); expect(decoded).toEqual(urls);
      for (const id of ids) expect(slides.some(slide => slide.xml.includes(batch.lote + '-' + id))).toBe(true);
      for(let i=0;i<people.length;i++)expect(slides[i].xml.replace(/\./g,'')).toContain(people[i][1]);
    } else {
      const pdf = await pdfQRCodes(bytes); expect(pdf.pages).toBe(3); expect(pdf.decoded.filter(url => urls.includes(url)).sort()).toEqual(urls);
    }
    expect(state.downloads()).toBe(1); expect(state.errors).toEqual([]); expect(state.logs.join('\n')).not.toContain(dummyToken);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(dummyToken);
    expect(state.api.unexpected).toEqual([]);
    await assertArchive(page,state,download,batch);
  });
}
for (const [template,format] of ['bavaria','normal','bomberos','bolivar'].flatMap(template=>['pptx','pdf'].map(format=>[template,format]))) test('API falla: descarga bloqueada en ' + template+' '+format, async ({ page }) => {
  const state = await setup(page, { template,format,participants:tenParticipants, failPublish: true }); await emit(page);
  await expect(page.locator('#status')).toContainText('HTTP 403'); await expect(page.locator('#genBtn')).toBeEnabled();
  expect(state.downloads()).toBe(0); expect(state.api.batches).toHaveLength(0); expect(state.errors).toEqual([]);
});

for (const template of ['bavaria','normal','bomberos']) test('PDF E&F sin exportador cargado no crea lotes: '+template,async({page})=>{
  const state=await setup(page,{template,format:'pdf',autoPublish:true});
  await page.evaluate(()=>{delete window.EyfPdfEF;});
  await page.locator('#genBtn').click();
  await expect(page.locator('#status')).toContainText('exportador PDF de E&F');
  await expect(page.locator('#status')).toContainText('No se creó ningún lote');
  await expect(page.locator('#genBtn')).toBeEnabled();
  expect(state.api.writes).toEqual([]);expect(state.api.batches).toHaveLength(0);
  expect(state.archives).toHaveLength(0);expect(state.downloads()).toBe(0);expect(state.errors).toEqual([]);
});
for (const scenario of ['merge', 'pages-missing', 'pages-different']) test('generador bloquea descarga pendiente: ' + scenario, async ({ page }) => {
  const state = await setup(page, { differentPages: scenario === 'pages-different' });
  if (scenario !== 'merge') state.api.main = true; if (scenario === 'pages-different') state.api.pages = true;
  await emit(page); await expect(page.locator('#certbridge-cancel')).toHaveCount(0); await expect(page.locator('#certbridge-check')).toBeHidden();
  await expect(page.locator('#certbridge-status')).toContainText(scenario === 'merge' ? 'Falta fusionar' : scenario === 'pages-missing' ? '1–2 minutos' : 'contenido exacto');
  expect(state.downloads()).toBe(0); await expect(page.locator('#genBtn')).toBeDisabled();
  expect(state.errors).toEqual([]);
});
test('Bavaria sin Rgi omite r, y el lote conserva formato exacto', async ({ page }) => {
  const state = await setup(page, { template: 'bavaria', includeBavariaRgi: false, autoPublish: true });
  const event = page.waitForEvent('download'); await emit(page); await event;
  validateBatch(state.api.batches[0]); expect(Object.values(state.api.batches[0].registros).every(record => !('r' in record))).toBe(true);
});
test('tabla privada de importación conserva el documento completo', async ({ page }) => {
  const state = await setup(page);
  await page.evaluate(people => { rows = people; renderPreview(); }, people);
  const table = await page.locator('#previewTable').textContent();
  for (const [, document] of people) {
    expect(table).toContain(document);
  }
  expect(state.downloads()).toBe(0); expect(state.api.writes).toEqual([]); expect(state.errors).toEqual([]);
});
test('confirmación cancelada no crea lotes ni archivos y conserva la numeración',async({page})=>{
  const state=await setup(page);
  await page.locator('#genBtn').click();await expect(page.locator('#eyf-confirm')).toBeVisible();
  expect(state.api.writes).toEqual([]);await page.locator('#eyf-confirm-cancel').click();
  await expect(page.locator('#genBtn')).toBeEnabled();
  expect(state.api.writes).toEqual([]);expect(state.archives).toHaveLength(0);expect(state.downloads()).toBe(0);
});
test('fallo de archivo cifrado bloquea la descarga del generador real',async({page})=>{
  const state=await setup(page,{failArchive:true,automaticMerge:true});await emit(page);
  await expect(page.locator('#status')).toContainText('El archivo quedó protegido para recuperación');
  await expect(page.locator('#genBtn')).toBeEnabled();expect(state.downloads()).toBe(0);
  expect(await page.evaluate(()=>fixtureArchiveState.waits)).toBe(0);
});

for(const template of ['normal','bavaria','bomberos','bolivar'])test('diez personas: fallo al guardar el PDF cifrado bloquea '+template,async({page})=>{
  const state=await setup(page,{template,format:'pdf',participants:tenParticipants,failArchive:true,automaticMerge:true});await emit(page);
  await expect(page.locator('#status')).toContainText('El archivo quedó protegido para recuperación');
  await expect(page.locator('#genBtn')).toBeEnabled();expect(state.downloads()).toBe(0);
  expect(state.archives).toHaveLength(1);expect(await page.evaluate(()=>fixtureArchiveState.waits)).toBe(0);expect(state.errors).toEqual([]);
});
