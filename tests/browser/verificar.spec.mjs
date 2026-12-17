import {visit} from './navigation.mjs';
import { test, expect } from '@playwright/test';
import QRCode from 'qrcode';

const row = { n: 'Persona de prueba', d: '***123', c: 'Curso de prueba', h: '40', l: 'Bogotá', f: '2026-12-02', i: 'Instructor de prueba', r: 'Rgi.900001' };
const batch = { lote: 'T3ST', creado: '2026-12-02T12:00:00Z', registros: { A123: row } };
async function mockBatch(page, value = batch) { await page.route('**/data/T3ST.json', route => route.fulfill({ json: value })); }
async function submit(page, code) { await page.locator('#codigo').fill(code); await page.getByRole('button', { name: 'Verificar', exact: true }).click(); }
async function camera(page, text) {
  test.skip(page.context().browser().browserType().name() !== 'chromium', 'La cámara sintética usa canvas.captureStream de Chromium; la cámara física se prueba en el dispositivo.');
  const qr = await QRCode.toDataURL(text, { width: 512, margin: 4, errorCorrectionLevel: 'M' });
  await page.addInitScript(({ qr }) => {
    window.__cameraTracks = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image(); image.src = qr; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
      canvas.getContext('2d').drawImage(image, 0, 0);
      const stream = canvas.captureStream(10); window.__cameraTracks.push(...stream.getTracks());
      const timer = setInterval(() => canvas.getContext('2d').drawImage(image, 0, 0), 100);
      for (const track of stream.getTracks()) { const stop = track.stop.bind(track); track.stop = () => { clearInterval(timer); stop(); }; }
      return stream;
    };
  }, { qr });
}

test('DEMO de solo lectura presenta documento parcial y Rgi', async ({ page }) => {
  await visit(page,'/?c=DEMO-AAAA'); await expect(page.locator('#v-valido')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Certificado de demostración', exact: true })).toBeVisible();
  await expect(page.locator('#v-demo')).toBeVisible(); await expect(page.locator('#v-demo')).toContainText('DEMOSTRACIÓN');
  await expect(page.getByRole('heading', { name: 'Certificado válido', exact: true })).toHaveCount(0);
  await expect(page.locator('[data-campo="d"] dd')).toHaveText(/^\*{3}\d{3}$/);
  await expect(page.locator('[data-campo="r"] dd')).toHaveText('Rgi.1001');
});
test('normaliza minúsculas, espacios, guiones y URL sin navegar fuera', async ({ page }) => {
  await mockBatch(page);
  for (const value of ['t3sta123', 't3st – a123', 'https://example.invalid/?c=T3ST-A123']) {
    await visit(page,'/'); await submit(page, value); await expect(page.locator('#v-codigo')).toHaveText('T3ST-A123'); expect(new URL(page.url()).hostname).toBe('127.0.0.1');
  }
});
test('mismo aviso para lote/registro inexistente; formato inválido no consulta data', async ({ page }) => {
  await mockBatch(page); await page.route('**/data/NADA.json', route => route.fulfill({ status: 404, body: 'Not found' }));
  for (const code of ['NADA-A123', 'T3ST-Z999']) { await visit(page,'/?c=' + code); await expect(page.locator('#e-titulo')).toHaveText('No encontramos este certificado'); }
  let reads = 0; page.on('request', req => { if (req.url().includes('/data/')) reads++; });
  await visit(page,'/?c=../../etc/passwd'); await expect(page.locator('#e-titulo')).toHaveText('El código no es válido'); expect(reads).toBe(0);
});
test('history funciona y móvil no tiene desbordamiento', async ({ page }) => {
  await mockBatch(page); await visit(page,'/'); await submit(page, 'T3ST-A123'); await expect(page.locator('#v-valido')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack(); await expect(page.locator('#v-inicio')).toBeVisible(); await page.goForward(); await expect(page.locator('#v-valido')).toBeVisible();
});
test('datos se escriben como texto, sin ejecutar HTML', async ({ page }) => {
  const attack = '<img src=x onerror="window.__xss=1">';
  await mockBatch(page, { ...batch, registros: { A123: { ...row, n: attack, c: attack } } });
  await visit(page,'/?c=T3ST-A123'); await expect(page.locator('#v-nombre')).toHaveText(attack); await expect(page.locator('#v-nombre img')).toHaveCount(0); expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});
test('JSON mal formado no declara válido', async ({ page }) => {
  await page.route('**/data/T3ST.json', route => route.fulfill({ contentType: 'application/json', body: '{' }));
  await visit(page,'/?c=T3ST-A123'); await expect(page.locator('#e-titulo')).toHaveText('No pudimos leer el registro'); await expect(page.locator('#v-valido')).toBeHidden();
});
for (const document of ['123456789', '***1234']) test('rechaza documento público inseguro: ' + document, async ({ page }) => {
  await mockBatch(page, { ...batch, registros: { A123: { ...row, d: document } } });
  await visit(page,'/?c=T3ST-A123'); await expect(page.locator('#e-titulo')).toHaveText('No pudimos leer el registro'); await expect(page.locator('#v-valido')).toBeHidden(); expect(await page.locator('body').textContent()).not.toContain(document);
});
test('sin conexión recupera automáticamente al volver online', async ({ page, context }) => {
  await visit(page,'/'); await context.setOffline(true); await page.route('**/data/T3ST.json', route => route.abort('internetdisconnected'));
  await submit(page, 'T3ST-A123'); await expect(page.locator('#e-titulo')).toHaveText('Sin conexión'); await expect(page.locator('#btn-reintentar')).toBeVisible();
  await page.unroute('**/data/T3ST.json'); await mockBatch(page); await context.setOffline(false); await expect(page.locator('#v-valido')).toBeVisible();
});
test('fallo de red permite reintentar la misma consulta', async ({ page }) => {
  await page.route('**/data/T3ST.json', route => route.abort('failed')); await visit(page,'/?c=T3ST-A123'); await expect(page.locator('#e-titulo')).toHaveText('No pudimos consultar el certificado');
  await page.unroute('**/data/T3ST.json'); await mockBatch(page); await page.locator('#btn-reintentar').click(); await expect(page.locator('#v-valido')).toBeVisible();
});
for (const [errorName, message] of [['NotAllowedError', 'No hay permiso para usar la cámara.'], ['NotFoundError', 'No se encontró una cámara en este dispositivo.']]) {
  test('cámara: ' + errorName + ' conserva entrada manual', async ({ page }) => {
    await page.addInitScript(name => { Object.defineProperty(navigator, 'mediaDevices', {configurable:true,value:{getUserMedia:async()=>{throw new DOMException('Test only',name);}}}); }, errorName);
    await visit(page,'/'); await page.locator('#btn-escanear').click(); await expect(page.locator('#aviso')).toContainText(message); await expect(page.locator('#btn-escanear')).toBeEnabled(); await expect(page.locator('#codigo')).toBeVisible();
  });
}
test('navegador sin API de cámara conserva el enlace manual',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:undefined}));
  await visit(page,'/');await page.locator('#btn-escanear').click();
  await expect(page.locator('#aviso')).toContainText('Este navegador no permite usar la cámara aquí');
  await expect(page.locator('#codigo')).toBeVisible();await expect(page.locator('#btn-escanear')).toBeEnabled();
});
test('cámara sintética: jsQR real decodifica QR y cierra pistas', async ({ page }) => {
  const requests = []; page.on('request', request => requests.push(request.url()));
  await mockBatch(page); await camera(page, 'https://quirogadavidsantiago2-lang.github.io/verificar/?c=T3ST-A123');
  await visit(page,'/'); await page.locator('#btn-escanear').click(); await expect(page.locator('#v-valido')).toBeVisible(); await expect(page.locator('#v-codigo')).toHaveText('T3ST-A123');
  expect(await page.evaluate(() => typeof window.jsQR)).toBe('function'); expect(await page.evaluate(() => window.__cameraTracks.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__cameraTracks.every(track => track.readyState === 'ended'))).toBe(true); expect(await page.locator('#video').evaluate(video => video.srcObject)).toBeNull();
  expect(requests.some(url => url.endsWith('/vendor/jsQR.js'))).toBe(true); expect(requests.some(url => new URL(url).hostname === 'cdn.jsdelivr.net')).toBe(false);
});
test('QR ajeno avisa; cancelar apaga pistas', async ({ page }) => {
  await camera(page, 'https://example.invalid/sin-certificado'); await visit(page,'/'); await page.locator('#btn-escanear').click(); await expect(page.locator('#escaner-msg')).toContainText('Ese QR no es de un certificado');
  await page.locator('#btn-cancelar').click(); await expect(page.locator('#escaner')).toBeHidden(); expect(await page.evaluate(() => window.__cameraTracks.every(track => track.readyState === 'ended'))).toBe(true);
});
test('ocultar página apaga cámara', async ({ page }) => {
  await camera(page, 'un QR que no contiene un certificado'); await visit(page,'/'); await page.locator('#btn-escanear').click(); await expect(page.locator('#escaner')).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.locator('#escaner')).toBeHidden(); expect(await page.evaluate(() => window.__cameraTracks.every(track => track.readyState === 'ended'))).toBe(true);
});
test('permiso de cámara tardío tras ocultar la página cierra el stream', async ({ page }) => {
  await camera(page, 'QR sintético sin certificado');
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async () => {
      await new Promise(resolve => { window.__allowCamera = resolve; });
      return original();
    };
  });
  await visit(page,'/'); await page.locator('#btn-escanear').click();
  await expect.poll(() => page.evaluate(() => typeof window.__allowCamera)).toBe('function');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange')); window.__allowCamera();
  });
  await expect.poll(() => page.evaluate(() => window.__cameraTracks.length)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__cameraTracks.every(track => track.readyState === 'ended'))).toBe(true);
  await expect(page.locator('#escaner')).toBeHidden();
});
for (const destination of ['/', '/?c=mal']) test('consulta tardía no sobrescribe navegación: ' + destination, async ({ page }) => {
  let release;
  await page.route('**/data/T3ST.json', async route => {
    await new Promise(resolve => { release = resolve; }); await route.fulfill({ json: batch });
  });
  await visit(page,'/'); await submit(page, 'T3ST-A123');
  await expect.poll(() => typeof release).toBe('function');
  await page.evaluate(url => { history.pushState(null, '', url); dispatchEvent(new PopStateEvent('popstate')); }, destination);
  release(); await page.waitForLoadState('networkidle');
  await expect(page.locator('#v-valido')).toBeHidden();
  await expect(page.locator(destination === '/' ? '#v-inicio' : '#v-error')).toBeVisible();
});
