import {visit} from './navigation.mjs';
import {test,expect} from '@playwright/test';

const row={n:'PERSONA FICTICIA ENTREGA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'CIUDAD FICTICIA',f:'2026-12-15',i:'INSTRUCTOR FICTICIO'};
const batch={lote:'DLV0',creado:'2026-12-15T12:00:00Z',registros:{A123:row}},state={version:1,anulados:{}};
const pendingRoutes=new WeakMap();
test.afterEach(async({page})=>{
  for(const route of pendingRoutes.get(page)||[])await route.abort('aborted');
  await page.unrouteAll({behavior:'wait'});
});
function hold(page,route){const pending=pendingRoutes.get(page)||[];pending.push(route);pendingRoutes.set(page,pending);}
async function mockBatch(page){await page.route('**/data/DLV0.json',route=>route.fulfill({json:batch}));}
async function fakeCamera(page,{decoder=true}={}){
  await page.addInitScript(({decoder})=>{
    window.fixtureStreams=[];window.fixtureFailFrame=false;
    if(decoder)window.jsQR=()=>null;
    const videoStreams=new WeakMap();
    Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{configurable:true,get(){return videoStreams.get(this)||null;},set(stream){videoStreams.set(this,stream);}});
    for(const[key,value]of Object.entries({videoWidth:100,videoHeight:100,readyState:4}))Object.defineProperty(HTMLVideoElement.prototype,key,{configurable:true,get:()=>value});
    HTMLMediaElement.prototype.play=()=>Promise.resolve();
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){if(image instanceof HTMLVideoElement){if(fixtureFailFrame)throw new DOMException('Fotograma ficticio perdido','InvalidStateError');return;}return Reflect.apply(draw,this,[image,...args]);};
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
      const track=new EventTarget();track.readyState='live';track.stop=()=>{track.readyState='ended';};
      const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};fixtureStreams.push(stream);return stream;
    }}});
    window.fixtureEndTrack=index=>{const track=fixtureStreams[index].getTracks()[0];track.readyState='ended';track.dispatchEvent(new Event('ended'));};
  },{decoder});
}
async function openScanner(page){await visit(page,'/',{waitUntil:'domcontentloaded'});await page.locator('#btn-escanear').click();await expect(page.locator('#escaner')).toBeVisible();}
async function stopped(page){expect(await page.evaluate(()=>fixtureStreams.every(stream=>stream.getTracks().every(track=>track.readyState==='ended')))).toBe(true);expect(await page.locator('#video').evaluate(video=>video.srcObject)).toBeNull();await expect(page.locator('#btn-escanear')).toBeEnabled();await expect(page.locator('#escaner')).toBeHidden();}

test('carga jsQR pendiente vence, permite reintentar y una carga vieja no abre otra cámara',async({page})=>{
  await fakeCamera(page,{decoder:false});
  // Browser and runner clocks can differ slightly. Pause at a fixed future
  // instant before navigation, never at the runner's potentially earlier now.
  await page.clock.install({time:new Date('2026-12-17T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-17T12:01:00Z'));
  let reads=0,late;
  await page.route('**/vendor/jsQR.js*',route=>{if(++reads===1){late=route;hold(page,route);return;}return route.fulfill({contentType:'text/javascript',body:'window.jsQR=()=>null;'});});
  await visit(page,'/',{waitUntil:'domcontentloaded'});await page.locator('#btn-escanear').click();await expect.poll(()=>reads).toBe(1);
  await page.clock.fastForward(10000);await expect(page.locator('#btn-escanear')).toBeEnabled({timeout:1500});await expect(page.locator('#aviso')).toContainText('No se pudo cargar el escáner');
  await page.locator('#btn-escanear').click();await expect(page.locator('#escaner')).toBeVisible();expect(await page.evaluate(()=>fixtureStreams.length)).toBe(1);
  await late.fulfill({contentType:'text/javascript',body:'window.jsQR=()=>null;'});pendingRoutes.set(page,[]);
  await page.clock.fastForward(10000);expect(await page.evaluate(()=>fixtureStreams.length)).toBe(1);await expect(page.locator('#escaner')).toBeVisible();
  await page.locator('#btn-cancelar').click();await stopped(page);
});
test('un script jsQR inválido no solicita cámara y conserva el reintento',async({page})=>{
  await fakeCamera(page,{decoder:false});await page.route('**/vendor/jsQR.js',route=>route.fulfill({contentType:'text/javascript',body:'/* fixture sin decodificador */'}));
  await visit(page,'/',{waitUntil:'domcontentloaded'});await page.locator('#btn-escanear').click();
  await expect(page.locator('#aviso')).toContainText('No se pudo cargar el escáner',{timeout:1500});expect(await page.evaluate(()=>fixtureStreams.length)).toBe(0);await expect(page.locator('#btn-escanear')).toBeEnabled();
});
test('una carga del escáner cancelada por consulta manual no activa cámara ni cambia el resultado',async({page})=>{
  await fakeCamera(page,{decoder:false});await mockBatch(page);await page.route('**/data/anulados.json',route=>route.fulfill({json:state}));let held;
  await page.route('**/vendor/jsQR.js',route=>{held=route;hold(page,route);});
  await visit(page,'/',{waitUntil:'domcontentloaded'});await page.locator('#btn-escanear').click();await expect.poll(()=>!!held).toBe(true);
  await page.locator('#codigo').fill('DLV0-A123');await page.locator('#form-codigo button').click();await expect(page.locator('#v-valido')).toBeVisible();
  await expect(page.locator('script[src="vendor/jsQR.js"]')).toHaveCount(0,{timeout:1500});
  await held.fulfill({contentType:'text/javascript',body:'window.jsQR=()=>null;'});pendingRoutes.set(page,[]);
  expect(await page.evaluate(()=>fixtureStreams.length)).toBe(0);await expect(page.locator('#v-valido')).toBeVisible();
});
test('un error de fotograma apaga la cámara sin pageerror y permite abrir otra',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await fakeCamera(page);await openScanner(page);
  await page.evaluate(()=>{fixtureFailFrame=true;});await expect(page.locator('#aviso')).toContainText('cámara',{timeout:1500});await stopped(page);expect(errors).toEqual([]);
  await page.evaluate(()=>{fixtureFailFrame=false;});await page.locator('#btn-escanear').click();await expect(page.locator('#escaner')).toBeVisible();expect(await page.evaluate(()=>fixtureStreams.length)).toBe(2);
  await page.locator('#btn-cancelar').click();await stopped(page);
});
for(const interruption of ['pista terminada','error de vídeo'])test(interruption+' apaga la cámara; eventos viejos no cierran la nueva',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await fakeCamera(page);await openScanner(page);
  await page.evaluate(kind=>{if(kind==='pista terminada')fixtureEndTrack(0);else document.getElementById('video').dispatchEvent(new Event('error'));},interruption);
  await expect(page.locator('#aviso')).toContainText('cámara',{timeout:1500});await stopped(page);
  await page.locator('#btn-escanear').click();await expect(page.locator('#escaner')).toBeVisible();await page.evaluate(()=>fixtureEndTrack(0));
  await expect(page.locator('#escaner')).toBeVisible();await expect(page.locator('#aviso')).toBeHidden();expect(await page.evaluate(()=>fixtureStreams.map(stream=>stream.getTracks()[0].readyState))).toEqual(['ended','live']);
  await page.locator('#btn-cancelar').click();await stopped(page);expect(errors).toEqual([]);
});
for(const offline of [true,false])test('recupera anulaciones tras fallo de transporte con navigator.onLine='+!offline,async({page})=>{
  await mockBatch(page);let reads=0,fail;
  await page.route('**/data/anulados.json',route=>{reads++;if(reads===1){fail=()=>route.abort('failed');return;}return route.fulfill({json:state});});
  await visit(page,'/?c=DLV0-A123',{waitUntil:'domcontentloaded'});await expect.poll(()=>!!fail).toBe(true);
  if(offline)await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
  await fail();await expect(page.locator('#v-error')).toBeVisible();await expect(page.locator('#v-valido')).toBeHidden();
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>true});dispatchEvent(new Event('online'));});
  await expect(page.locator('#v-valido')).toBeVisible({timeout:1500});expect(reads).toBe(2);await expect(page.locator('#v-nombre')).toHaveText(row.n);
});
for(const failure of ['json','http'])test('reconectar no oculta anulaciones incompatibles: '+failure,async({page})=>{
  await mockBatch(page);let reads=0;
  await page.route('**/data/anulados.json',route=>{reads++;return route.fulfill(failure==='json'?{contentType:'application/json',body:'{'}:{status:503});});
  await visit(page,'/?c=DLV0-A123',{waitUntil:'domcontentloaded'});await expect(page.locator('#e-titulo')).toHaveText('No pudimos comprobar el estado del certificado');
  await page.evaluate(()=>dispatchEvent(new Event('online')));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(reads).toBe(1);await expect(page.locator('#v-valido')).toBeHidden();
});
