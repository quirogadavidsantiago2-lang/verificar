import {visit} from './navigation.mjs';
import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomBytes,webcrypto} from 'node:crypto';

const row={n:'PERSONA FICTICIA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'CIUDAD FICTICIA',f:'2026-12-09',i:'INSTRUCTOR FICTICIO',r:'Rgi.900001'};
const batch=lote=>({lote,creado:'2026-12-09T00:00:00Z',registros:{A123:row}});
const heldRoutes=new WeakMap();
test.afterEach(async({page})=>{
  // La vista de carga retiene una respuesta: resolverla antes de cerrar el contexto evita un teardown pendiente.
  for(const route of heldRoutes.get(page)||[])await route.abort('aborted');
  await page.unrouteAll({behavior:'wait'});
});
async function protectedBatch(){
  const key=randomBytes(32),iv=randomBytes(12),cryptoKey=await webcrypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
  const data=await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('E&F certificado v2|AX00-A123')},cryptoKey,new TextEncoder().encode(JSON.stringify(row)));
  return {key:key.toString('base64url'),value:{v:2,lote:'AX00',creado:batch('AX00').creado,registros:{A123:{iv:iv.toString('base64'),data:Buffer.from(data).toString('base64')}}}};
}
for(const colorScheme of ['light','dark'])for(const state of ['inicio','cargando','valido-v2','DEMO','anulado','no-encontrado','error-red']){
  test('accesibilidad '+state+' en tema '+colorScheme,async({page})=>{
    await page.emulateMedia({colorScheme});
    const encrypted=state==='valido-v2'?await protectedBatch():null;
    await page.route('**/data/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path.endsWith('/anulados.json'))return route.fulfill({json:{version:1,anulados:state==='anulado'?{'AX00-A123':{fecha:'2026-12-09T12:00:00Z',motivo:'Error administrativo'}}:{}}});
      if(state==='cargando'&&path.endsWith('/AX00.json')){const pending=heldRoutes.get(page)||[];pending.push(route);heldRoutes.set(page,pending);return;}
      if(state==='error-red'&&path.endsWith('/AX00.json'))return route.abort('failed');
      if(state==='no-encontrado')return route.fulfill({status:404,body:'Fixture ausente'});
      if(encrypted&&path.endsWith('/AX00.v2.json'))return route.fulfill({json:encrypted.value});
      if(path.endsWith('/DEMO.json'))return route.fulfill({json:{...batch('DEMO'),registros:{AAAA:{...row,r:'Rgi.1001'}}}});
      if(path.endsWith('/AX00.json'))return route.fulfill({json:batch('AX00')});
      return route.fulfill({status:404,body:'Fixture únicamente'});
    });
    const target=state==='inicio'?'/':state==='DEMO'?'/?c=DEMO-AAAA':'/?c=AX00-A123'+(encrypted?'#k='+encrypted.key:'');
    await visit(page,target);
    const view=state==='inicio'?'#v-inicio':state==='cargando'?'#v-cargando':['valido-v2','DEMO'].includes(state)?'#v-valido':'#v-error';
    await expect(page.locator(view)).toBeVisible();await page.evaluate(()=>document.fonts.ready);
    // La transición de entrada dura 200 ms: mide la vista estable, no un fotograma semitransparente.
    await expect(page.locator(view)).toHaveCSS('opacity','1');
    const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    await expect(page.locator(view)).toBeVisible();
    const violations=results.violations.filter(item=>['serious','critical'].includes(item.impact)).map(item=>({id:item.id,impact:item.impact,description:item.description,nodes:item.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}));
    expect(violations,JSON.stringify(violations,null,2)).toEqual([]);
  });
}
