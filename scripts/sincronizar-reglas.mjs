import{readFileSync,writeFileSync}from'node:fs';import{dirname,resolve}from'node:path';import{fileURLToPath}from'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),source=readFileSync(resolve(root,'scripts/reglas-datos.mjs'),'utf8');
const names=Array.from(source.matchAll(/export (?:const|function) (\w+)/g),m=>m[1]);
const text='// Generado por scripts/sincronizar-reglas.mjs desde la misma validación de CI.\n(function(global){\n'+source.replace(/export /g,'')+'\nglobal.EyfDataRules=Object.freeze({'+names.join(',')+'});\n})(globalThis);\n';
const target=resolve(root,'generador/reglas-datos.js');
if(process.argv.includes('--check')){if(readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==text.replace(/\r\n/g,'\n'))throw Error('Las reglas del navegador no están sincronizadas.');}else writeFileSync(target,text);
