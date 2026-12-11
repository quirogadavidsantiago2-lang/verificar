import {test,expect} from '@playwright/test';
import {cloudFixture,libraryPage,archiveFixture,batchFixture} from './vault-harness.mjs';
const legacy='https://quirogadavidsantiago2-lang.github.io/verificar/',free='https://grupo-eyf.pages.dev/';
const secret='A'.repeat(43),code='T123-A123';
async function protectedLibrary(browser,currentBase,storedURL){
  const cloud=cloudFixture(),page=await libraryPage(browser,cloud),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push(request.url()));
  await page.evaluate(base=>{CertBridge.CONFIG={...CertBridge.CONFIG,baseURL:base};window.fixtureCopied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{fixtureCopied.push(value);}}});},currentBase);
  const batch={...batchFixture,publicPayload:{v:2,lote:batchFixture.lote,creado:batchFixture.creado,registros:{}},publicIndex:{},verificationUrls:{A123:storedURL,B234:free+'?c=T123-B234#k='+('B'.repeat(43))}};
  await archiveFixture(page,{batch});await page.evaluate(()=>EyfLibrary.open());await expect(page.locator('#eyf-library-dialog')).toBeVisible();
  const card=page.locator('.eyf-library-card[data-lote="T123"]');await card.locator('details.eyf-library-certificates summary').click();
  const row=card.locator('[data-code="'+code+'"]');await expect(row).toBeVisible();return {page,cloud,row,errors,requests};
}
for(const [name,current,stored]of [['GitHub a Cloudflare',free,legacy],['Cloudflare a GitHub',legacy,free],['base configurada personalizada','https://cliente.example.test/verificar/','https://cliente.example.test/verificar/']])test('biblioteca conserva el enlace original v2 entre sedes: '+name,async({browser})=>{
  const url=stored+'?c='+code+'#k='+secret,{page,cloud,row,errors,requests}=await protectedLibrary(browser,current,url);
  await expect(row.locator('a.eyf-library-verify')).toHaveAttribute('href',url);
  await row.locator('button[data-action="copy"]').click();expect(await page.evaluate(()=>fixtureCopied)).toEqual([url]);
  expect(requests).toEqual([]);expect(errors).toEqual([]);expect(JSON.stringify(cloud.stages)).not.toContain(secret);
  expect(await page.evaluate(()=>location.href)).not.toContain(secret);await page.close();
});
test('biblioteca bloquea clones, rutas, credenciales y consultas ajenas sin copiar claves',async({browser})=>{
  const malicious=[
    'https://grupo-eyf.pages.dev.example.test/?c='+code+'#k='+secret,
    'https://grupo-eyf.pages.dev/otra-ruta/?c='+code+'#k='+secret,
    'https://user:password@grupo-eyf.pages.dev/?c='+code+'#k='+secret,
    free+'?c='+code+'&token=FAKE_TOKEN#k='+secret,
    legacy+'?c=T123-B234#k='+secret,
    'http://grupo-eyf.pages.dev/?c='+code+'#k='+secret
  ];
  for(const url of malicious){
    const {page,row,errors,requests}=await protectedLibrary(browser,free,url);
    await expect(row.locator('a.eyf-library-verify')).toHaveCount(0);await expect(row).toContainText('Enlace privado no disponible');
    await expect(row.locator('button[data-action="copy"]')).toBeDisabled();expect(await page.evaluate(()=>fixtureCopied)).toEqual([]);expect(requests).toEqual([]);expect(errors).toEqual([]);await page.close();
  }
});
