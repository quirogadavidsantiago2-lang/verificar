import {test,expect} from '@playwright/test';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';

test('interfaz cifrada: panel oculto, conexión en diálogo y carga protegida intacta',async({page})=>{
  const root=resolve(import.meta.dirname,'../..'), dir=mkdtempSync(join(tmpdir(),'interfaz-cifrada-'));
  const key=randomBytes(18).toString('base64url');
  try{
    const input=join(dir,'fixture.html'),encrypted=join(dir,'encrypted.html'),updated=join(dir,'updated.html'),themed=join(dir,'themed.html');
    writeFileSync(input,'<!doctype html><html><head>\n</head>\n<body><div class="wrap"><div class="brandbar"><h1>Certificados de prueba</h1></div><button id="genBtn">Generar</button></div><script data-certbridge-build="generador/puente.js">window.__oldModule=true;</script><script>document.addEventListener("DOMContentLoaded",()=>CertBridge.mount());</script>\n</body>\n</html>');
    execFileSync(process.execPath,[join(root,'scripts/encriptar-generador.mjs'),input,encrypted],{input:key+'\n'});
    execFileSync(process.execPath,[join(root,'scripts/actualizar-interfaz-cifrada.mjs'),encrypted,updated]);
    execFileSync(process.execPath,[join(root,'scripts/aplicar-diseno-cifrado.mjs'),updated,themed]);
    const payload=s=>/<script id="d" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/.exec(s)[1];
    expect(payload(readFileSync(themed,'utf8'))).toBe(payload(readFileSync(encrypted,'utf8')));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='http://127.0.0.1:4174')return route.abort();
      if(url.pathname.endsWith('/puente.js'))return route.fulfill({contentType:'text/javascript',body:readFileSync(join(root,'generador/puente.js'))});
      if(url.pathname.endsWith('/diseno.js'))return route.fulfill({contentType:'text/javascript',body:readFileSync(join(root,'generador/diseno.js'))});
      if(url.pathname.startsWith('/assets/'))return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:readFileSync(join(root,url.pathname.slice(1)))});
      return route.fulfill({contentType:'text/html',body:readFileSync(themed)});
    });
    await page.goto('http://127.0.0.1:4174/generador/');
    await page.locator('#k').fill(key);await page.locator('#b').click();
    await expect(page.locator('#genBtn')).toBeVisible();
    await expect(page.locator('.eyf-generator-intro')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-eyf-app','generator');
    await expect(page.locator('#certbridge-panel')).toBeHidden();
    await expect(page.locator('#certbridge-token')).toBeHidden();
    await expect(page.locator('#certbridge-progress')).toBeHidden();
    expect(await page.evaluate(()=>window.__oldModule)).toBeUndefined();
    await page.locator('#certbridge-settings').click();await expect(page.locator('#certbridge-token')).toBeVisible();
    await page.getByRole('button',{name:'Cerrar',exact:true}).click();await expect(page.locator('#certbridge-panel')).toBeHidden();
  }finally{rmSync(dir,{recursive:true,force:true});}
});
