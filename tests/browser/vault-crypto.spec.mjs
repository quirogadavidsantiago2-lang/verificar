import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {cloudFixture,libraryPage} from './vault-harness.mjs';
async function cryptoFixture(page){
  await page.route('**/crypto-performance-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>Fixture criptográfica sintética</body></html>'}));
  await page.goto('/crypto-performance-fixture');
  await page.addScriptTag({path:resolve(import.meta.dirname,'../../generador/cripto-biblioteca.js')});
}

test('proveedor real: IV aleatorio, misma clave entre sesiones y autenticación ante cambios',async({browser})=>{
  const cloud=cloudFixture(),first=await libraryPage(browser,cloud);
  const envelopes=await first.evaluate(async()=>{
    const bytes=new TextEncoder().encode('ARCHIVO DE PRUEBA CRIPTOGRAFICA');
    return [await EyfVaultCrypto.encrypt(bytes),await EyfVaultCrypto.encrypt(bytes)];
  });
  expect(envelopes[0].iv).not.toBe(envelopes[1].iv);expect(envelopes[0].data).not.toBe(envelopes[1].data);
  const second=await libraryPage(browser,cloud);
  expect(await second.evaluate(async envelope=>new TextDecoder().decode(await EyfVaultCrypto.decrypt(envelope)),envelopes[0])).toBe('ARCHIVO DE PRUEBA CRIPTOGRAFICA');
  const changedCiphertext=(envelopes[0].data[0]==='A'?'B':'A')+envelopes[0].data.slice(1);
  for(const modified of [{...envelopes[0],v:2},{...envelopes[0],iv:'AA=='},{...envelopes[0],data:changedCiphertext},{...envelopes[0],salt:'AA=='}]){
    expect(await second.evaluate(async env=>{try{await EyfVaultCrypto.decrypt(env);return false;}catch{return true;}},modified)).toBe(true);
  }
  await first.close();await second.close();
});

test('clave derivada reutilizada abre archivos anteriores y los nuevos conservan compatibilidad y salts históricos',async({page})=>{
  await cryptoFixture(page);
  const result=await page.evaluate(async()=>{
    const base=await crypto.subtle.importKey('raw',new TextEncoder().encode('synthetic-interop-password'),'PBKDF2',false,['deriveKey']);
    const salt=crypto.getRandomValues(new Uint8Array(16)),oldSalt=crypto.getRandomValues(new Uint8Array(16)),bytes=new TextEncoder().encode('ARCHIVO SINTÉTICO COMPATIBLE');
    await EyfCrypto.install(base,salt);const previous=await EyfVaultCrypto.encrypt(bytes);
    const currentKey=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const original=crypto.subtle.deriveKey.bind(crypto.subtle);let derivations=0;crypto.subtle.deriveKey=(...args)=>{derivations++;return original(...args);};
    await EyfCrypto.install(base,salt,{currentKey});const oldOpened=new TextDecoder().decode(await EyfVaultCrypto.decrypt(previous));
    const next=await EyfVaultCrypto.encrypt(bytes),reuseDerivations=derivations;
    await EyfCrypto.install(base,salt);const newOpened=new TextDecoder().decode(await EyfVaultCrypto.decrypt(next));
    await EyfCrypto.install(base,oldSalt);const historical=await EyfVaultCrypto.encrypt(bytes);
    await EyfCrypto.install(base,salt,{currentKey});const beforeHistorical=derivations;
    const historicalOpened=new TextDecoder().decode(await EyfVaultCrypto.decrypt(historical));
    return {oldOpened,newOpened,historicalOpened,reuseDerivations,historicalDerivations:derivations-beforeHistorical,keys:Object.keys(next).sort(),differentIV:previous.iv!==next.iv};
  });
  for(const key of ['oldOpened','newOpened','historicalOpened'])expect(result[key]).toBe('ARCHIVO SINTÉTICO COMPATIBLE');
  expect(result.reuseDerivations).toBe(0);expect(result.historicalDerivations).toBe(1);expect(result.differentIV).toBe(true);
  expect(result.keys).toEqual(['alg','data','iv','salt','v']);
});

test('una clave reutilizada debe ser CryptoKey AES-GCM256 no extraíble y permitir cifrar y descifrar',async({page})=>{
  await cryptoFixture(page);
  const rejected=await page.evaluate(async()=>{
    const base=await crypto.subtle.importKey('raw',new TextEncoder().encode('synthetic-invalid-key-password'),'PBKDF2',false,['deriveKey']),salt=new Uint8Array(16);
    const candidates=[
      await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']),
      await crypto.subtle.generateKey({name:'AES-GCM',length:128},false,['encrypt','decrypt']),
      await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['decrypt']),
      await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt']),
      await crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign']),
      {type:'secret',extractable:false,algorithm:{name:'AES-GCM',length:256},usages:['encrypt','decrypt']}
    ];
    const result=[];for(const currentKey of candidates){try{await EyfCrypto.install(base,salt,{currentKey});result.push(false);}catch{result.push(typeof EyfVaultCrypto==='undefined');}}return result;
  });
  expect(rejected).toEqual(Array(6).fill(true));
});
