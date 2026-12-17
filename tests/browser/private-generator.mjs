import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';

// Apply the same audited migration as the private gate, without decrypting,
// modifying or publishing the owner's local fixture.
export function privateGeneratorHTML(path,root){
  const context={window:{}};
  vm.runInNewContext(readFileSync(join(root,'generador/actualizar-biblioteca.js'),'utf8'),context);
  return context.window.EyfUpgrade.webPDF(readFileSync(path,'utf8'));
}
