import { test, expect } from '@playwright/test';
import { resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { mockGitHub } from './mock-github.mjs';
import { pngDataURLCode } from './artifact-qr.mjs';

const modulePath = process.env.BRIDGE_SCRIPT || resolve(import.meta.dirname, '../../generador/puente.js');
const vendorPath = process.env.QR_VENDOR || resolve(import.meta.dirname, '../../vendor/qrcode-generator.js');
const validator = process.env.VALIDATOR_PATH || resolve(import.meta.dirname, '../../scripts/validate-data.mjs');
const dummyToken = 'github_pat_TESTONLY000000000000';
const records = [123, 456, 789].map((n, i) => ({ n: 'PERSONA DE PRUEBA ' + (i + 1), d: '***' + n, c: 'CURSO DE PRUEBA', h: '20', l: 'Tunja', f: '2026-12-02', i: 'INSTRUCTOR DE PRUEBA', r: 'Rgi.' + (1006 + i) }));

test('QR con E&F: cuarenta códigos distintos se decodifican correctamente',async({page})=>{
  await harness(page);
  const people=Array.from({length:40},(_,i)=>({...records[0],r:'Rgi.'+(1006+i)}));
  const codes=await page.evaluate(async people=>(await bridge.prepare(people)).codes,people);
  expect(codes).toHaveLength(40);
  for(const item of codes)expect(pngDataURLCode(item.qrDataUrl)).toBe(item.url);
});

test('automático: diez registros publicados tras CI, sin PR manual y con diez QR', async ({page}) => {
  const api=await harness(page,{automaticMerge:true},{config:{publicationMode:'automatic'}});
  const ten=Array.from({length:10},(_,i)=>({...records[0],n:'PERSONA '+i,d:'***'+(100+i),r:'Rgi.'+(1006+i)}));
  await page.evaluate(async people=>{
    window.batch=await bridge.prepare(people); await bridge.publish(batch); window.delivered=false;
    bridge.waitForPublication(batch).then(()=>window.delivered=true);
  },ten);
  await expect.poll(()=>api.main).toBe(true);
  expect(await page.evaluate(()=>window.delivered)).toBe(false);
  await expect(page.locator('#certbridge-check')).toBeEnabled(); await page.evaluate(()=>bridge.checkPublicationNow());
  await expect.poll(()=>page.evaluate(()=>window.delivered)).toBe(true);
  expect(Object.keys(api.batches[0].registros)).toHaveLength(10);validateBatch(api.batches[0]);
  for(const code of await page.evaluate(()=>batch.codes)) expect(pngDataURLCode(code.qrDataUrl)).toBe(code.url);
  expect(api.writes.filter(w=>w.method==='PATCH')).toHaveLength(1);
  await expect(page.locator('#certbridge-open-pr')).toBeHidden();
  expect(api.unexpected).toEqual([]);
});
for(const failure of ['failedCI','extraChange']) test('automático bloquea '+failure,async({page})=>{
  const api=await harness(page,{automaticMerge:true,[failure]:true},{config:{publicationMode:'automatic'}});
  await page.evaluate(async people=>{const batch=await bridge.prepare(people);await bridge.publish(batch);window.failed=false;bridge.waitForPublication(batch).catch(()=>window.failed=true);},records);
  await expect.poll(()=>page.evaluate(()=>window.failed)).toBe(true);
  expect(api.main).toBe(false);expect(api.writes.filter(w=>w.method==='PATCH')).toHaveLength(0);
});
for(const scenario of ['holdPages','rejectAdvance']) test('automático mantiene bloqueo '+scenario,async({page})=>{
  const api=await harness(page,{automaticMerge:true,[scenario]:true},{config:{publicationMode:'automatic'}});
  await page.evaluate(async people=>{const batch=await bridge.prepare(people);await bridge.publish(batch);window.delivered=false;bridge.waitForPublication(batch).then(()=>window.delivered=true,()=>{});},records);
  await expect.poll(()=>api.writes.filter(w=>w.method==='PATCH').length).toBe(1);
  await expect(page.locator('#certbridge-check')).toBeEnabled();await page.evaluate(()=>bridge.checkPublicationNow());
  await expect(page.locator('#certbridge-check')).toBeEnabled();expect(await page.evaluate(()=>window.delivered)).toBe(false);
  if(scenario==='rejectAdvance')expect(api.main).toBe(false);
  await page.evaluate(()=>bridge.cancel());
});
async function harness(page, options = {}, createOptions = {}) {
  // All remote requests are mocked; these tests cannot write to a real repository.
  await page.route('**/*', route => {
    if (route.request().url().startsWith('http://127.0.0.1:4174/')) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><h1>Prueba sintética del puente</h1></body></html>' });
    return route.abort('blockedbyclient');
  });
  const api = await mockGitHub(page, options);
  await page.goto('http://127.0.0.1:4174/');
  await page.addScriptTag({ path: vendorPath });
  await page.addScriptTag({ path: modulePath });
  await page.evaluate(({ token, options }) => { window.bridge = CertBridge.create({ pollMs: 0, pollAttempts: 1, config: {publicationMode:'manual'}, ...options }); bridge.mount(); bridge.setToken(token); }, { token: dummyToken, options: createOptions });
  return api;
}
function validateBatch(batch) {
  const dir = mkdtempSync(join(tmpdir(), 'puente-test-'));
  try {
    writeFileSync(join(dir, batch.lote + '.json'), JSON.stringify(batch));
    const run = spawnSync(process.execPath, [validator, dir], { encoding: 'utf8' });
    expect(run.status, run.stdout + run.stderr).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('tres personas: JSON exacto, QR sin CDN, Rgi desde máximo remoto y publicación en rama', async ({ page }) => {
  const api = await harness(page, { autoPublish: true });
  expect(await page.evaluate(() => bridge.suggestNextRgi())).toBe(1006);
  const codes = await page.evaluate(async people => {
    window.batch = await bridge.prepare(people); await bridge.publish(batch); await bridge.waitForPublication(batch);
    return batch.codes;
  }, records);
  expect(codes).toHaveLength(3); expect(new Set(codes.map(x => x.registro)).size).toBe(3);
  for (const item of codes) {
    expect(item.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(item.url).toBe('https://quirogadavidsantiago2-lang.github.io/verificar/?c=' + item.code);
    expect(pngDataURLCode(item.qrDataUrl)).toBe(item.url);
  }
  expect(api.batches).toHaveLength(1); expect(Object.keys(api.batches[0]).sort()).toEqual(['creado', 'lote', 'registros']); validateBatch(api.batches[0]);
  expect(api.branches).toHaveLength(1); expect(api.branches[0]).toMatch(/^certificados\/lote-/); expect(api.unexpected).toEqual([]);
});
test('Rgi repetidos y documento sin máscara fallan antes de escribir', async ({ page }) => {
  const api = await harness(page);
  for (const invalid of [
    [{ ...records[0], r: 'Rgi.1001' }],
    [{ ...records[0], r: 'rgi.01001' }],
    [records[0], { ...records[1], r: records[0].r }],
    [{ ...records[0], d: '800000123' }],
  ]) {
    const result = await page.evaluate(async people => { try { await bridge.prepare(people); return 'unexpected success'; } catch (error) { return error.message; } }, invalid);
    expect(result).not.toBe('unexpected success');
  }
  expect(api.writes).toEqual([]);
});
test('colisión al crear archivo reintenta otro lote sin sobrescribir', async ({ page }) => {
  const api = await harness(page, { autoPublish: true, collisions: 1 });
  const result = await page.evaluate(async people => {
    window.batch = await bridge.prepare(people); const before = batch.lote;
    await bridge.publish(batch); await bridge.waitForPublication(batch); return { before, after: batch.lote, codes: batch.codes };
  }, records);
  expect(result.after).not.toBe(result.before); expect(api.branches).toHaveLength(2); expect(api.batches).toHaveLength(1);
  for (const item of result.codes) { expect(item.code.startsWith(result.after + '-')).toBe(true); expect(pngDataURLCode(item.qrDataUrl)).toBe(item.url); }
  for (const write of api.writes.filter(write => write.method === 'PUT')) { expect(write.body.sha).toBeUndefined(); expect(write.body.branch).not.toBe('main'); }
  expect(api.unexpected).toEqual([]);
});
test('fallo de API conserva bloqueada la entrega', async ({ page }) => {
  const api = await harness(page, { failPublish: true });
  const message = await page.evaluate(async people => {
    window.__delivered = false;
    try { const batch = await bridge.prepare(people); await bridge.publish(batch); await bridge.waitForPublication(batch); window.__delivered = true; }
    catch (error) { return error.message; }
  }, records);
  expect(message).toContain('HTTP 403'); expect(await page.evaluate(() => window.__delivered)).toBe(false); expect(api.batches).toEqual([]);
});
for (const scenario of ['merge', 'pages-missing', 'pages-different']) test('entrega espera: ' + scenario, async ({ page }) => {
  const api = await harness(page, { differentPages: scenario === 'pages-different' });
  if (scenario !== 'merge') api.main = true;
  if (scenario === 'pages-different') api.pages = true;
  await page.evaluate(async people => {
    window.batch = await bridge.prepare(people); await bridge.publish(batch); window.__delivered = false; window.__failed = false;
    bridge.waitForPublication(batch).then(() => { window.__delivered = true; }, () => { window.__failed = true; });
  }, records);
  await expect(page.locator('#certbridge-check')).toBeEnabled(); expect(await page.evaluate(() => window.__delivered)).toBe(false);
  await expect(page.locator('#certbridge-status')).toContainText(scenario === 'merge' ? 'Falta fusionar' : scenario === 'pages-missing' ? '1–2 minutos' : 'contenido exacto');
  await page.evaluate(()=>bridge.cancel()); await expect.poll(() => page.evaluate(() => window.__failed)).toBe(true); expect(await page.evaluate(() => window.__delivered)).toBe(false);
});
test('token queda solo en sessionStorage y borrarlo cancela espera', async ({ page }) => {
  const api = await harness(page);
  expect(await page.evaluate(() => sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBe(dummyToken);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(dummyToken);
  await page.evaluate(async people => {
    window.batch = await bridge.prepare(people); await bridge.publish(batch); window.__failed = false;
    bridge.waitForPublication(batch).catch(() => { window.__failed = true; });
  }, records);
  await expect(page.locator('#certbridge-check')).toBeEnabled(); await page.locator('#certbridge-settings').click(); await page.locator('#certbridge-clear').click();
  await expect.poll(() => page.evaluate(() => window.__failed)).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem(CertBridge.TOKEN_KEY))).toBeNull();
  expect(api.writes.some(write => JSON.stringify(write.body).includes(dummyToken))).toBe(false);
});
test('reintenta lotes/registros existentes y evita duplicados dentro del lote', async ({ page }) => {
  const api = await harness(page, { autoPublish: true });
  await page.evaluate(() => {
    const sequence = ['DEMO', 'FRES', 'AAAA', 'BBBB', 'RRR1', 'RRR1', 'RRR2', 'RRR3', 'ZZZ1'];
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    window.bridge = CertBridge.create({ pollMs: 0, pollAttempts: 1, randomBytes(bytes) {
      const value = sequence.shift() || 'ZZZ2'; bytes.fill(0);
      for (let i = 0; i < 4; i++) bytes[i] = alphabet.indexOf(value[i]); return bytes;
    } });
  });
  const result = await page.evaluate(async people => {
    const batch = await bridge.prepare(people); await bridge.publish(batch); return { lote: batch.lote, ids: Object.keys(batch.registros) };
  }, records);
  expect(result).toEqual({ lote: 'FRES', ids: ['RRR1', 'RRR2', 'RRR3'] }); expect(api.batches).toHaveLength(1); expect(api.unexpected).toEqual([]);
});
test('fuente de aleatoriedad inutilizable falla y no escribe', async ({ page }) => {
  const api = await harness(page);
  const message = await page.evaluate(async people => {
    const broken = CertBridge.create({ randomBytes(bytes) { bytes.fill(255); return bytes; } });
    try { await broken.prepare(people); return 'unexpected success'; } catch (error) { return error.message; }
  }, records);
  expect(message).not.toBe('unexpected success'); expect(api.writes).toEqual([]);
});

test('publicacion automatica sin pulsar comprobar',async({page})=>{const api=await harness(page,{automaticMerge:true},{pollMs:20,pollAttempts:8,config:{publicationMode:'automatic'}});await page.evaluate(async people=>{const batch=await bridge.prepare(people);await bridge.publish(batch);await bridge.waitForPublication(batch);},records);expect(api.main).toBe(true);await expect(page.locator('#certbridge-check')).toBeHidden();});
