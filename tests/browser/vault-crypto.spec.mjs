import {test,expect} from '@playwright/test';
import {cloudFixture,libraryPage} from './vault-harness.mjs';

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
