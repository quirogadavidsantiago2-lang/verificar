// Upgrade the public unlock shell without decrypting or changing the private payload.
import {readFileSync,writeFileSync} from 'node:fs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw new Error('Uso: node scripts/activar-biblioteca-cifrada.mjs ENTRADA.html SALIDA.html');
const source=readFileSync(input,'utf8');
if(source.includes('data-eyf-vault-bootstrap'))throw new Error('Esta página ya tiene biblioteca.');
const anchor='      document.open(); document.write(html); document.close();';
if(source.split(anchor).length!==2)throw new Error('Página cifrada incompatible.');
let html=source.replace('</head>','<script data-eyf-vault-bootstrap src="cripto-biblioteca.js?v=biblioteca-1"></script><script src="actualizar-biblioteca.js?v=biblioteca-1"></script></head>');
// Keep the imported PBKDF2 material nonextractable and clear the password field.
html=html.replace(anchor,`      await EyfCrypto.install(base,x.slice(0,16));
      k.value='';
      html=EyfUpgrade.transform(html);
${anchor}`);
html=html.replaceAll('puente.js?v=eyf-profesional-1','puente.js?v=biblioteca-1').replaceAll('portal.css?v=eyf-profesional-1','portal.css?v=biblioteca-1');
const payload=s=>/<script id="d" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/.exec(s)?.[1];
if(!payload(source)||payload(source)!==payload(html))throw new Error('La carga cifrada no coincide.');
writeFileSync(output,html,{encoding:'utf8',flag:'wx'});
console.log('Biblioteca activada en el acceso protegido; carga cifrada intacta.');
