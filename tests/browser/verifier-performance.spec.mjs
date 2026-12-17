import {visit} from './navigation.mjs';
import {test,expect} from '@playwright/test';
const batch={lote:'PERF',creado:'2026-12-09T00:00:00Z',registros:{A123:{n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-09',i:'INSTRUCTOR'}}};
const state={version:1,anulados:{}};
for(const first of ['lote','anulados'])test('consulta ambas fuentes en paralelo y espera las dos: primero '+first,async({page})=>{
  const releases={},reads=[];
  await page.route('**/data/**',async route=>{
    const kind=route.request().url().endsWith('/PERF.json')?'lote':'anulados';reads.push(kind);
    await new Promise(resolve=>{releases[kind]=resolve;});
    await route.fulfill({json:kind==='lote'?batch:state});
  });
  await visit(page,'/?c=PERF-A123');
  await expect.poll(()=>Object.keys(releases).sort()).toEqual(['anulados','lote']);
  expect(reads.sort()).toEqual(['anulados','lote']);
  const received=page.waitForResponse(response=>response.url().endsWith(first==='lote'?'/PERF.json':'/anulados.json'));
  releases[first]();await (await received).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await expect(page.locator('#v-valido')).toBeHidden();
  releases[first==='lote'?'anulados':'lote']();await expect(page.locator('#v-valido')).toBeVisible();
});

test('un lote inexistente conserva su error y aborta el estado pendiente',async({page})=>{
  let releaseLot,stateStarted=false;const failed=[],errors=[];
  page.on('requestfailed',request=>failed.push(request.url()));page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/data/PERF.json',async route=>{await new Promise(resolve=>{releaseLot=resolve;});await route.fulfill({status:404});});
  await page.route('**/data/PERF.indice.json',route=>route.fulfill({status:404}));
  await page.route('**/data/anulados.json',()=>{stateStarted=true;});
  await visit(page,'/?c=PERF-A123');await expect.poll(()=>stateStarted&&!!releaseLot).toBe(true);releaseLot();
  await expect(page.locator('#e-titulo')).toHaveText('No encontramos este certificado');
  await expect.poll(()=>failed.some(url=>url.endsWith('/anulados.json'))).toBe(true);expect(errors).toEqual([]);
});

test('un fallo temprano de anulaciones no genera rechazo sin manejar ni tapa el error del lote',async({page})=>{
  let releaseLot;const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/data/PERF.json',async route=>{await new Promise(resolve=>{releaseLot=resolve;});await route.fulfill({contentType:'application/json',body:'{'});});
  await page.route('**/data/anulados.json',route=>route.abort('failed'));
  await visit(page,'/?c=PERF-A123');await expect.poll(()=>!!releaseLot).toBe(true);releaseLot();
  await expect(page.locator('#e-titulo')).toHaveText('No pudimos leer el registro');expect(errors).toEqual([]);
});

test('TEST y un fragmento inválido no consultan ninguna fuente',async({page})=>{
  const requests=[];await page.route('**/data/**',route=>{requests.push(route.request().url());return route.fulfill({status:500});});
  await visit(page,'/?c=TEST-A123');await expect(page.locator('#e-titulo')).toHaveText('Certificado de prueba — sin validez');
  await visit(page,'/?c=PERF-A123#k=invalid');await expect(page.locator('#e-titulo')).toHaveText('No pudimos abrir el certificado protegido');
  expect(requests).toEqual([]);
});

test('el plazo total de 15 segundos aborta ambas lecturas paralelas',async({page})=>{
  const reads=[],failed=[];page.on('requestfailed',request=>failed.push(request.url()));
  await page.clock.install({time:new Date('2026-12-09T00:00:00Z')});await page.clock.pauseAt(new Date('2026-12-09T00:00:01Z'));
  await page.route('**/data/**',route=>{reads.push(route.request().url());});
  await visit(page,'/?c=PERF-A123');await expect.poll(()=>reads.length).toBe(2);
  await page.clock.fastForward(15000);await expect(page.locator('#e-titulo')).toHaveText('La consulta está tardando demasiado');
  await expect.poll(()=>failed.length).toBe(2);await expect(page.locator('#v-valido')).toBeHidden();
});
