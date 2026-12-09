import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pngDataURLCode} from './artifact-qr.mjs';
const root=resolve(import.meta.dirname,'../..');
for(const [origin,base]of [
  ['https://grupo-eyf.pages.dev','https://grupo-eyf.pages.dev/'],
  ['https://quirogadavidsantiago2-lang.github.io','https://quirogadavidsantiago2-lang.github.io/verificar/'],
  ['https://grupo-eyf.pages.dev.example.test','https://quirogadavidsantiago2-lang.github.io/verificar/']
])test('QR y registros protegidos usan la sede autorizada: '+origin,async({page})=>{
  const network=[];
  await page.route('**/*',route=>{network.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});});
  await page.goto(origin+'/generador/');
  for(const name of ['generador/reglas-datos.js','generador/registros-v2.js','vendor/qrcode-generator.js','generador/puente.js'])await page.addScriptTag({path:resolve(root,name)});
  const result=await page.evaluate(async()=>{
    const row={n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-09',i:'INSTRUCTOR'};
    const prepared=await CertBridge.prepareTest([row]);
    const sealed=await EyfRecordsV2.seal({lote:'HOST',creado:'2026-12-09T00:00:00Z',registros:{A123:row}},CertBridge.CONFIG.baseURL);
    return {base:CertBridge.CONFIG.baseURL,code:prepared.codes[0],sealed};
  });
  expect(result.base).toBe(base);
  expect(result.code.url).toBe(base+'?c='+result.code.code);
  expect(pngDataURLCode(result.code.qrDataUrl)).toBe(result.code.url);
  const protectedURL=new URL(result.sealed.urls.A123);
  expect(protectedURL.origin+protectedURL.pathname).toBe(base);
  expect(protectedURL.searchParams.get('c')).toBe('HOST-A123');
  expect(protectedURL.hash).toMatch(/^#k=[A-Za-z0-9_-]{43}$/);
  expect(network).toEqual([origin+'/generador/']);
});
