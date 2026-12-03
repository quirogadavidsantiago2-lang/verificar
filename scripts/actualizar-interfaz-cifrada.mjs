// Actualiza solo el código público de interfaz; conserva íntegra la carga cifrada.
import {readFileSync,writeFileSync} from 'node:fs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Uso: node scripts/actualizar-interfaz-cifrada.mjs ENTRADA.html SALIDA.html');
const source=readFileSync(input,'utf8');
const anchor='      document.open(); document.write(html); document.close();';
if(source.split(anchor).length!==2)throw Error('Página cifrada incompatible o ya actualizada.');
const update=String.raw`      html=html.replace(/<script data-certbridge-build="generador\/puente\.js">[\s\S]*?<\/script>/, '<script src="puente.js?v=interfaz-limpia-1"><\/script>');`;
const result=source.replace(anchor,update+'\n'+anchor);
const payload=s=>/<script id="d" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/.exec(s)?.[1];
if(!payload(source)||payload(source)!==payload(result))throw Error('La carga cifrada no coincide.');
writeFileSync(output,result,{encoding:'utf8',flag:'wx'});
console.log('Interfaz pública actualizada; carga cifrada intacta.');
