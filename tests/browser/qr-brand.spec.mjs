import {test,expect} from '@playwright/test';
import {resolve,join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {pngDataURLCode} from './artifact-qr.mjs';

const root=resolve(import.meta.dirname,'../..');
test('QR de marca: enlaces únicos cortos y largos se leen también reducidos y en gris',async({page})=>{
  const requests=[];
  await page.route('**/*',route=>{requests.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>QR sintético E&F</title></head><body></body></html>'});});
  await page.goto('http://127.0.0.1:4173/qr-brand-fixture');requests.length=0;
  for(const path of ['vendor/qrcode-generator.js','generador/reglas-datos.js','generador/puente.js'])await page.addScriptTag({path:join(root,path)});
  const result=await page.evaluate(async()=>{
    const people=Array.from({length:8},(_,i)=>({n:'PERSONA FICTICIA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'CIUDAD',f:'2026-12-17',i:'INSTRUCTOR',r:'Rgi.'+(i+1)}));
    const codes=[];
    // A long, synthetic base path exercises the same QR density as protected
    // URLs. Actual #k links are additionally decoded by the v2 artifact suite.
    for(const baseURL of ['https://grupo-eyf.pages.dev/','https://grupo-eyf.pages.dev/'+('A1b2c3D4'.repeat(7))+'/'])
      codes.push(...(await CertBridge.create({config:{baseURL}}).prepareTest(people)).codes);
    const variants=[];
    for(const item of [codes[0],codes[8],codes[15]]){
      const image=new Image();image.src=item.qrDataUrl;await image.decode();
      for(const mode of ['reduced','gray']){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=mode==='reduced'?Math.round(image.width*.75):image.width;
        const context=canvas.getContext('2d');context.drawImage(image,0,0,canvas.width,canvas.height);
        if(mode==='gray'){
          const pixels=context.getImageData(0,0,canvas.width,canvas.height);
          for(let i=0;i<pixels.data.length;i+=4){const value=Math.round(.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2]);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;}
          context.putImageData(pixels,0,0);
        }
        variants.push({url:item.url,mode,qrDataUrl:canvas.toDataURL('image/png')});
      }
    }
    return {codes,variants};
  });
  expect(result.codes).toHaveLength(16);
  for(const item of [...result.codes,...result.variants])expect(pngDataURLCode(item.qrDataUrl),item.mode||'original').toBe(item.url);
  expect(new Set(result.codes.map(item=>item.url)).size).toBe(16);expect(requests).toEqual([]);
  if(process.env.EYF_QR_PREVIEW_PATH&&test.info().project.name==='chromium')writeFileSync(resolve(process.env.EYF_QR_PREVIEW_PATH),Buffer.from(result.codes[0].qrDataUrl.split(',')[1],'base64'));
});
