// Optional private test. Supply GENERADOR_LOCAL pointing at the integrated HTML.
// No templates, signatures, generated certificates or credentials are part of this source.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { mockGitHub } from './mock-github.mjs';
import { pptxQRCodes, pdfQRCodes } from './artifact-qr.mjs';

const generator = process.env.GENERADOR_LOCAL;
const validator = process.env.VALIDATOR_PATH || resolve(import.meta.dirname, '../../scripts/validate-data.mjs');
const dummyToken = 'github_pat_TESTONLY000000000000';
const people = [['PERSONA DE PRUEBA UNO', '800000123'], ['PERSONA DE PRUEBA DOS', '800000456'], ['PERSONA DE PRUEBA TRES', '800000789']];

test('diez certificados reales: publicación automática y diez QR descargados',async({page})=>{
  test.setTimeout(60000);
  const state=await setup(page,{template:'normal',automaticMerge:true});
  await page.evaluate(()=>{rows=Array.from({length:10},(_,i)=>['PERSONA DE PRUEBA '+i,'800000'+(100+i)]);renderPreview();checkReady();});
  const event=page.waitForEvent('download',{timeout:55000});await page.locator('#genBtn').click();const download=await event;
  expect(state.api.main).toBe(true);expect(state.api.batches).toHaveLength(1);
  const batch=state.api.batches[0];validateBatch(batch);expect(Object.keys(batch.registros)).toHaveLength(10);
  const slides=await pptxQRCodes(readFileSync(await download.path()));expect(slides).toHaveLength(10);
  const urls=Object.keys(batch.registros).map(id=>'https://quirogadavidsantiago2-lang.github.io/verificar/?c='+batch.lote+'-'+id).sort();
  expect(slides.flatMap(s=>s.decoded.filter(u=>urls.includes(u))).sort()).toEqual(urls);
  expect(state.errors).toEqual([]);expect(state.api.unexpected).toEqual([]);
});
test.skip(!generator, 'Define GENERADOR_LOCAL para probar las plantillas privadas locales.');

async function setup(page, { template = 'normal', format = 'pptx', includeBavariaRgi = true, ...options } = {}) {
  const html = readFileSync(generator, 'utf8'), logs = [], errors = [];
  let downloads = 0;
  page.on('console', message => logs.push(message.text())); page.on('pageerror', error => errors.push(error.message)); page.on('download', () => downloads++);
  page.on('dialog', dialog => dialog.accept());
  // Every external request is blocked except explicit synthetic GitHub/Pages routes.
  await page.route('**/*', route => {
    const url=new URL(route.request().url());
    if(url.origin!=='http://127.0.0.1:4174')return route.abort('blockedbyclient');
    const root=resolve(import.meta.dirname,'../..');
    if(url.pathname.endsWith('/puente.js'))return route.fulfill({contentType:'text/javascript',body:readFileSync(join(root,'generador/puente.js'))});
    if(url.pathname.endsWith('/diseno.js'))return route.fulfill({contentType:'text/javascript',body:readFileSync(join(root,'generador/diseno.js'))});
    if(/^\/assets\/[A-Za-z0-9_./-]+$/.test(url.pathname)&&!url.pathname.includes('..'))return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:readFileSync(join(root,url.pathname.slice(1)))});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  });
  const api = await mockGitHub(page, options);
  await page.goto('http://127.0.0.1:4174/generador-local'); await page.waitForFunction(() => typeof CertBridge === 'object' && typeof setTemplate === 'function');
  await page.locator('#certbridge-settings').click();
  await page.locator('#certbridge-token').fill(dummyToken); await page.locator('#certbridge-token').press('Tab');
  await expect(page.locator('#certbridge-status')).toContainText('Siguiente Rgi sugerido: 1006');
  await page.evaluate(({ template, format, people, includeBavariaRgi }) => {
    setTemplate(template); rows = people;
    cursoInput.value = 'CURSO DE PRUEBA'; horasInput.value = '20'; ciudadInput.value = 'Tunja';
    diaInput.value = '2'; mesInput.value = 'diciembre'; anioInput.value = '2026'; instructorNombreInput.value = 'INSTRUCTOR DE PRUEBA';
    regInicioInput.value = '1006'; regInicioBavariaInput.value = '1006'; incluirRegBavaria.checked = includeBavariaRgi;
    document.getElementById('exportFormat').value = format;
    goToStep(5); checkReady();
  }, { template, format, people, includeBavariaRgi });
  await expect(page.locator('#genBtn')).toBeEnabled();
  return { api, logs, errors, downloads: () => downloads };
}
function validateBatch(batch) {
  const dir = mkdtempSync(join(tmpdir(), 'generador-test-'));
  try {
    writeFileSync(join(dir, batch.lote + '.json'), JSON.stringify(batch));
    const result = spawnSync(process.execPath, [validator, dir], { encoding: 'utf8' }); expect(result.status, result.stdout + result.stderr).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
for (const [template, format] of [['bavaria', 'pptx'], ['normal', 'pptx'], ['bomberos', 'pptx'], ['bolivar', 'pptx'], ['bolivar', 'pdf']]) {
  test('generador real: tres personas, QR del archivo descargado ' + template + ' ' + format, async ({ page }) => {
    const state = await setup(page, { template, format, autoPublish: true });
    const event = page.waitForEvent('download'); await page.locator('#genBtn').click(); const download = await event;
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
      for (const slide of slides) for (const [, document] of people) expect(slide.xml).not.toContain(document);
    } else {
      const pdf = await pdfQRCodes(bytes); expect(pdf.pages).toBe(3); expect(pdf.decoded.filter(url => urls.includes(url)).sort()).toEqual(urls);
    }
    expect(state.downloads()).toBe(1); expect(state.errors).toEqual([]); expect(state.logs.join('\n')).not.toContain(dummyToken);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(dummyToken);
    expect(state.api.unexpected).toEqual([]);
  });
}
for (const template of ['bavaria', 'normal', 'bomberos', 'bolivar']) test('API falla: descarga bloqueada en ' + template, async ({ page }) => {
  const state = await setup(page, { template, failPublish: true }); await page.locator('#genBtn').click();
  await expect(page.locator('#status')).toContainText('HTTP 403'); await expect(page.locator('#genBtn')).toBeEnabled();
  expect(state.downloads()).toBe(0); expect(state.api.batches).toHaveLength(0); expect(state.errors).toEqual([]);
});
for (const scenario of ['merge', 'pages-missing', 'pages-different']) test('generador bloquea descarga pendiente: ' + scenario, async ({ page }) => {
  const state = await setup(page, { differentPages: scenario === 'pages-different' });
  if (scenario !== 'merge') state.api.main = true; if (scenario === 'pages-different') state.api.pages = true;
  await page.locator('#genBtn').click(); await expect(page.locator('#certbridge-cancel')).toBeVisible(); await expect(page.locator('#certbridge-check')).toBeEnabled();
  await expect(page.locator('#certbridge-status')).toContainText(scenario === 'merge' ? 'Falta fusionar' : scenario === 'pages-missing' ? '1–2 minutos' : 'contenido exacto');
  expect(state.downloads()).toBe(0); expect(await page.locator('.wrap').evaluate(wrap => wrap.inert)).toBe(true);
  await page.locator('#certbridge-cancel').click(); await expect(page.locator('#genBtn')).toBeEnabled(); expect(state.downloads()).toBe(0);
});
test('Bavaria sin Rgi omite r, y el lote conserva formato exacto', async ({ page }) => {
  const state = await setup(page, { template: 'bavaria', includeBavariaRgi: false, autoPublish: true });
  const event = page.waitForEvent('download'); await page.locator('#genBtn').click(); await event;
  validateBatch(state.api.batches[0]); expect(Object.values(state.api.batches[0].registros).every(record => !('r' in record))).toBe(true);
});
test('tabla de importación muestra únicamente los últimos tres dígitos', async ({ page }) => {
  const state = await setup(page);
  await page.evaluate(people => { rows = people; renderPreview(); }, people);
  const table = await page.locator('#previewTable').textContent();
  for (const [, document] of people) {
    expect(table).toContain('***' + document.slice(-3));
    expect(table).not.toContain(document);
  }
  expect(state.downloads()).toBe(0); expect(state.api.writes).toEqual([]); expect(state.errors).toEqual([]);
});
