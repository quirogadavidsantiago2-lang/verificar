import {visit} from './navigation.mjs';
import {test,expect} from '@playwright/test';

const record={n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO DE PRUEBA',h:'8',l:'CIUDAD',f:'2026-12-09',i:'INSTRUCTOR'};
function rgb(value){return value.match(/[\d.]+/g).slice(0,3).map(Number);}
function luminance(value){const [r,g,b]=rgb(value).map(channel=>{const c=channel/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}
function contrast(a,b){const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
async function colors(page,selector){return page.locator(selector).evaluate(el=>{const style=getComputedStyle(el);return{color:style.color,background:style.backgroundColor,stroke:style.getPropertyValue('--trazo').trim()};});}
async function checkState(page,id){
  const state=await colors(page,id+' .estado'),title=await colors(page,id+' h2'),sub=await colors(page,id+' .sub'),icon=await colors(page,id+' .icono');
  expect(contrast(title.color,state.background),'contraste del título').toBeGreaterThanOrEqual(4.5);
  expect(contrast(sub.color,state.background),'contraste del texto secundario').toBeGreaterThanOrEqual(4.5);
  expect(contrast(icon.color,state.background),'contraste del icono').toBeGreaterThanOrEqual(3);
  expect(icon.stroke).toBe('#fff');
  expect(state.background).not.toBe('rgb(43, 34, 16)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  return{state,title,sub,icon};
}
for(const colorScheme of ['light','dark'])for(const width of [390,1365])test('paleta E&F y contraste en '+colorScheme+' a '+width+'px',async({page},info)=>{
  await page.emulateMedia({colorScheme});await page.setViewportSize({width,height:900});
  await page.route('**/data/T3ST.json',route=>route.fulfill({json:{lote:'T3ST',creado:'2026-12-09T00:00:00Z',registros:{A123:record}}}));
  await page.route('**/data/MISS.json',route=>route.fulfill({status:404}));
  await page.route('**/data/MISS.indice.json',route=>route.fulfill({status:404}));
  await page.route('**/data/FAIL.json',route=>route.abort('failed'));
  const report={colorScheme,width,states:{}};
  await visit(page,'/?c=DEMO-AAAA');await expect(page.locator('#v-demo')).toBeVisible();
  await expect(page.locator('#v-titulo')).toHaveText('Certificado de demostración');
  expect(await page.locator('#v-valido').getAttribute('data-tono')).toBe('aviso');
  report.states.demo=await checkState(page,'#v-valido');
  const banner=await colors(page,'#v-demo');
  expect(banner.background).toBe('rgb(255, 242, 243)');expect(banner.color).toBe('rgb(165, 31, 41)');
  expect(contrast(banner.color,banner.background)).toBeGreaterThanOrEqual(4.5);
  report.banner=banner;
  await page.screenshot({path:info.outputPath('demo-'+colorScheme+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  await visit(page,'/?c=T3ST-A123');await expect(page.locator('#v-titulo')).toHaveText('Certificado válido');
  report.states.valid=await checkState(page,'#v-valido');await expect(page.locator('#v-demo')).toBeHidden();
  await visit(page,'/?c=MISS-A123');await expect(page.locator('#e-titulo')).toHaveText('No encontramos este certificado');
  report.states.warning=await checkState(page,'#v-error');
  await visit(page,'/?c=FAIL-A123');await expect(page.locator('#e-titulo')).toHaveText('No pudimos consultar el certificado');
  report.states.error=await checkState(page,'#v-error');
  expect(report.states.demo.state.background).toBe('rgb(237, 243, 246)');
  expect(report.states.warning.state.background).toBe('rgb(237, 243, 246)');
  expect(report.states.error.state.background).toBe('rgb(255, 242, 243)');
  await info.attach('contraste-y-paleta',{body:Buffer.from(JSON.stringify(report,null,2)),contentType:'application/json'});
});
