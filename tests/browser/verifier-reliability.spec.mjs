import {visit} from './navigation.mjs';
import { test, expect } from '@playwright/test';

const row = { n: 'PERSONA SINTÉTICA', d: '***123', c: 'CURSO DE PRUEBA', h: '8', l: 'Tunja', f: '2026-12-09', i: 'Instructor ficticio' };
const batch = { lote: 'RLY0', creado: '2026-12-09T10:00:00Z', registros: { A123: row } };
const states = { version: 1, anulados: {} };
async function freezeClock(page) {
  await page.clock.install({ time: new Date('2026-12-09T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-09T12:00:01Z'));
}
async function mockData(page) {
  await page.route('**/data/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/RLY0.json')) return route.fulfill({ json: batch });
    if (path.endsWith('/anulados.json')) return route.fulfill({ json: states });
    return route.fulfill({ status: 404, body: 'fixture only' });
  });
}
async function fakeCamera(page, playMode) {
  test.skip(page.context().browser().browserType().name() !== 'chromium', 'La cámara sintética usa canvas.captureStream de Chromium.');
  await page.addInitScript(mode => {
    window.fixtureStreams = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 100;
      canvas.getContext('2d').fillRect(0, 0, 100, 100);
      const stream = canvas.captureStream(10); fixtureStreams.push(stream); return stream;
    };
    let plays = 0;
    HTMLMediaElement.prototype.play = () => {
      if (mode === 'reject') return Promise.reject(new DOMException('fixture playback denied', 'NotAllowedError'));
      if (mode === 'never') return new Promise(() => {});
      if (mode === 'resolve-late' && ++plays === 1) return new Promise(resolve => { window.fixtureResolvePlay = resolve; });
      if (mode === 'resolve-late') return Promise.resolve();
      if (++plays === 1) return new Promise((_, reject) => { window.fixtureRejectPlay = reject; });
      return Promise.resolve();
    };
  }, playMode);
}

test('consulta colgada vence a los 15 segundos, permite reintentar e ignora una respuesta antigua', async ({ page }) => {
  await mockData(page); await freezeClock(page);
  await page.addInitScript(value => {
    const nativeFetch = window.fetch; let requests = 0;
    window.fetch = (url, options) => {
      if (String(url).endsWith('data/RLY0.json') && ++requests === 1) {
        window.fixtureSignal = options.signal;
        return new Promise(resolve => { window.fixtureLateResponse = () => resolve(new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })); });
      }
      return nativeFetch(url, options);
    };
  }, batch);
  await visit(page,'/?c=RLY0-A123'); await page.waitForFunction(() => window.fixtureLateResponse);
  await page.clock.fastForward(14999); await expect(page.locator('#v-cargando')).toBeVisible();
  await page.clock.fastForward(1); await expect(page.locator('#e-titulo')).toHaveText('La consulta está tardando demasiado');
  expect(await page.evaluate(() => fixtureSignal.aborted)).toBe(true);
  await expect(page.locator('#v-valido')).toBeHidden(); await expect(page.locator('#btn-reintentar')).toBeVisible();
  await page.locator('#btn-reintentar').click(); await expect(page.locator('#v-valido')).toBeVisible();
  await page.evaluate(() => fixtureLateResponse()); await page.clock.fastForward(60000);
  await expect(page.locator('#v-valido')).toBeVisible(); await expect(page.locator('#v-codigo')).toHaveText('RLY0-A123');
});

test('el límite es único para toda la comprobación y aborta también la consulta de anulaciones', async ({ page }) => {
  let release, pendingState = false;
  const failed = []; page.on('requestfailed', request => failed.push(request.url()));
  await mockData(page); await freezeClock(page);
  await page.route('**/data/RLY0.json', async route => { await new Promise(resolve => { release = resolve; }); await route.fulfill({ json: batch }); });
  await page.route('**/data/anulados.json', () => { pendingState = true; });
  await visit(page,'/?c=RLY0-A123'); await expect.poll(() => typeof release).toBe('function');
  await page.clock.fastForward(10000); release(); await expect.poll(() => pendingState).toBe(true);
  await page.clock.fastForward(5000); await expect(page.locator('#e-titulo')).toHaveText('La consulta está tardando demasiado');
  await expect.poll(() => failed.some(url => url.endsWith('/data/anulados.json'))).toBe(true);
  await expect(page.locator('#v-valido')).toBeHidden();
});

test('volver al inicio cancela el plazo y una consulta anterior no muestra un error después', async ({ page }) => {
  let requested = false; await mockData(page); await freezeClock(page);
  await page.route('**/data/RLY0.json', () => { requested = true; });
  await visit(page,'/'); await page.locator('#codigo').fill('RLY0-A123'); await page.locator('#form-codigo button').click();
  await expect.poll(() => requested).toBe(true); await page.goBack(); await expect(page.locator('#v-inicio')).toBeVisible();
  await page.clock.fastForward(60000); await expect(page.locator('#v-inicio')).toBeVisible(); await expect(page.locator('#v-error')).toBeHidden();
});

test('una cámara que no reproduce vídeo apaga las pistas y ofrece la entrada manual', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mockData(page); await fakeCamera(page, 'reject'); await visit(page,'/');
  await page.locator('#btn-escanear').click(); await expect(page.locator('#aviso')).toContainText('No se pudo mostrar la cámara');
  await expect(page.locator('#aviso')).toContainText('enlace completo'); await expect(page.locator('#escaner')).toBeHidden();
  await expect(page.locator('#btn-escanear')).toBeEnabled(); await expect(page.locator('#btn-escanear')).toBeFocused(); await expect(page.locator('#codigo')).toBeVisible();
  expect(await page.evaluate(() => fixtureStreams.length > 0 && fixtureStreams.every(stream => stream.getTracks().every(track => track.readyState === 'ended')))).toBe(true);
  expect(await page.locator('#video').evaluate(video => video.srcObject)).toBeNull(); expect(errors).toEqual([]);
});

test('un fallo tardío de vídeo no cierra una nueva cámara que ya está abierta', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mockData(page); await fakeCamera(page, 'late'); await visit(page,'/'); await page.locator('#btn-escanear').click();
  await page.waitForFunction(() => window.fixtureRejectPlay);
  await page.evaluate(() => {
    let hidden = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange')); hidden = false; document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('#btn-escanear').click(); await expect(page.locator('#escaner')).toBeVisible();
  await page.evaluate(() => fixtureRejectPlay(new DOMException('fixture stale playback', 'NotAllowedError')));
  await expect(page.locator('#escaner')).toBeVisible(); await expect(page.locator('#aviso')).toBeHidden();
  expect(await page.evaluate(() => fixtureStreams.map(stream => stream.getTracks().map(track => track.readyState)))).toEqual([['ended'], ['live']]);
  await page.locator('#btn-cancelar').click(); expect(await page.evaluate(() => fixtureStreams.every(stream => stream.getTracks().every(track => track.readyState === 'ended')))).toBe(true); expect(errors).toEqual([]);
});

test('una reproducción que nunca comienza apaga la cámara a los 10 segundos y permite reintentar', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mockData(page); await freezeClock(page); await fakeCamera(page, 'never'); await visit(page,'/');
  await page.locator('#btn-escanear').click(); await expect.poll(() => page.evaluate(() => fixtureStreams.length)).toBe(1);
  await page.clock.fastForward(9999); await expect(page.locator('#btn-escanear')).toBeDisabled(); await expect(page.locator('#aviso')).toBeHidden();
  await page.clock.fastForward(1); await expect(page.locator('#aviso')).toContainText('No se pudo mostrar la cámara');
  await expect(page.locator('#btn-escanear')).toBeEnabled(); await expect(page.locator('#escaner')).toBeHidden(); await expect(page.locator('#codigo')).toBeVisible();
  expect(await page.evaluate(() => fixtureStreams.every(stream => stream.getTracks().every(track => track.readyState === 'ended')))).toBe(true);
  expect(await page.locator('#video').evaluate(video => video.srcObject)).toBeNull(); expect(errors).toEqual([]);
});

test('una reproducción que termina después del plazo no modifica la cámara nueva', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mockData(page); await freezeClock(page); await fakeCamera(page, 'resolve-late'); await visit(page,'/');
  await page.locator('#btn-escanear').click(); await page.waitForFunction(() => window.fixtureResolvePlay);
  await page.clock.fastForward(10000); await expect(page.locator('#aviso')).toContainText('No se pudo mostrar la cámara');
  await page.locator('#btn-escanear').click(); await expect(page.locator('#escaner')).toBeVisible();
  await page.evaluate(() => fixtureResolvePlay()); await page.clock.fastForward(30000);
  await expect(page.locator('#escaner')).toBeVisible(); await expect(page.locator('#aviso')).toBeHidden();
  expect(await page.evaluate(() => fixtureStreams.map(stream => stream.getTracks().map(track => track.readyState)))).toEqual([['ended'], ['live']]);
  await page.locator('#btn-cancelar').click(); expect(await page.evaluate(() => fixtureStreams.every(stream => stream.getTracks().every(track => track.readyState === 'ended')))).toBe(true); expect(errors).toEqual([]);
});
