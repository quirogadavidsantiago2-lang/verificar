// Ejecutar localmente. El navegador recibe solo cifrados; el servidor recibe solo cifrados nuevos.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync,mkdtempSync,realpathSync,lstatSync} from 'node:fs';
import {resolve,join,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {generatorPayload,bytes64} from './rotacion-crypto.mjs';
const root=realpathSync(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
if(process.argv.length!==3){console.error('Uso: node scripts/rotar-clave-local.mjs <ruta-al-checkout-privado>');process.exit(1);}
let privateRoot,generator;
function privateFile(path){const file=realpathSync(join(privateRoot,path)),compare=x=>process.platform==='win32'?x.toLowerCase():x;if(!compare(file).startsWith(compare(privateRoot+sep))||!lstatSync(file).isFile())throw Error('Origen privado no válido.');return file;}
try{
  privateRoot=realpathSync(resolve(process.argv[2]));
  const compare=x=>process.platform==='win32'?x.toLowerCase():x;
  if(compare(privateRoot)===compare(root)||compare(privateRoot).startsWith(compare(root+sep))||!lstatSync(privateRoot).isDirectory())throw Error('El origen debe estar fuera del repositorio público.');
  generator=readFileSync(privateFile('generador/carga.eyf'),'utf8');
  if(bytes64(generatorPayload(JSON.parse(generator))).length<44)throw Error('Carga privada incompleta.');
}catch{console.error('Se requiere un checkout privado fuera del repositorio público, con generador/carga.eyf válido. No se inició el servidor.');process.exit(1);}
const output=mkdtempSync(join(resolve(root,'..'),'rotacion-segura-'));
const prefix='/'+randomBytes(16).toString('hex'),inputs=[];
for(const dir of ['entradas','archivos'])if(existsSync(join(privateRoot,'biblioteca',dir)))for(const name of readdirSync(join(privateRoot,'biblioteca',dir)))if(/^[A-Z0-9]{4}\.eyf$/.test(name))inputs.push('biblioteca/'+dir+'/'+name);
const shell=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Rotación privada E&F</title><style>body{font:16px/1.6 system-ui;background:#eef3f7;color:#142c3f;margin:0;padding:24px}main{max-width:620px;margin:auto;background:white;border-radius:16px;padding:30px;border-top:5px solid #d71920}input,button{box-sizing:border-box;width:100%;min-height:46px;margin:8px 0 18px;font:inherit}input{border:1px solid #8296a5;border-radius:8px;padding:8px}button{background:#17384c;color:white;border:0;border-radius:8px}label{display:block}p{color:#466173}#status{white-space:pre-wrap}</style><main><h1>Cambiar la frase de acceso</h1><p>Escribe las claves solamente aquí. No se envían a GitHub ni al asistente. El proceso se realiza en tu navegador; al servidor local llegan únicamente los archivos cifrados nuevos.</p><p>Usa una frase nueva de 4 o 5 palabras elegidas al azar, con al menos 14 caracteres. Mantén esa frase en tu gestor de contraseñas.</p><form id="form"><label>Clave anterior<input id="old" type="password" autocomplete="off" required></label><label>Nueva frase<input id="next" type="password" minlength="14" autocomplete="new-password" required></label><label>Repite la frase<input id="repeat" type="password" minlength="14" autocomplete="new-password" required></label><button id="submit">Cifrar y verificar las copias</button></form><p id="status" role="status" aria-live="polite"></p></main><script type="module">import{rotateEncrypted}from './crypto.mjs';const form=document.querySelector('#form'),status=document.querySelector('#status');form.addEventListener('submit',async e=>{e.preventDefault();const old=document.querySelector('#old'),next=document.querySelector('#next'),repeat=document.querySelector('#repeat'),button=document.querySelector('#submit');if(next.value!==repeat.value){status.textContent='Las frases no coinciden.';return;}button.disabled=true;status.textContent='Abriendo y cifrando las copias en este navegador…';try{const list=await(await fetch('./inputs',{cache:'no-store'})).json();const generator=await(await fetch('./generator',{cache:'no-store'})).text();const files=await Promise.all(list.map(async path=>({path,envelope:await(await fetch('./input/'+path,{cache:'no-store'})).json()})));const result=await rotateEncrypted(generator,files,old.value,next.value);old.value='';next.value='';repeat.value='';const saved=await fetch('./result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(result)});if(!saved.ok)throw Error('No se pudo guardar la copia cifrada.');form.hidden=true;status.textContent='Rotación completada y verificada. Los archivos nuevos quedaron cifrados localmente. Avísale al asistente que ya terminaste; no compartas tu frase.';}catch(err){status.textContent=err.message;button.disabled=false;}});</script></html>`;
let done=false;
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:4188'),path=url.pathname;res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(!path.startsWith(prefix+'/')){res.writeHead(404).end();return;}
  const item=path.slice(prefix.length+1);
  try{
    if(req.method==='GET'){
      if(item===''){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(shell);}
      else if(item==='crypto.mjs'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync(join(root,'scripts/rotacion-crypto.mjs')));}
      else if(item==='inputs'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(inputs));}
      else if(item==='generator'){res.setHeader('Content-Type','application/json');res.end(generator);}
      else if(item.startsWith('input/')&&inputs.includes(item.slice(6))){res.setHeader('Content-Type','application/json');res.end(readFileSync(privateFile(item.slice(6))));}
      else res.writeHead(404).end();return;
    }
    if(req.method!=='POST'||item!=='result'||req.headers.origin!=='http://127.0.0.1:4188'||req.headers['content-type']!=='application/json'||done){res.writeHead(403).end();return;}
    let text='';for await(const chunk of req){text+=chunk;if(text.length>100*1024*1024)throw Error('Límite excedido.');}
    const result=JSON.parse(text);
    if(result.version!==1||!result.generator||result.generator.iterations!==600000||!Array.isArray(result.files)||result.files.length!==inputs.length||new Set(result.files.map(f=>f.path)).size!==inputs.length||result.files.some(f=>!inputs.includes(f.path)))throw Error('Paquete no válido.');
    if(!/^[A-Za-z0-9+/=]+$/.test(result.generator.payload)||result.generator.payload.length<100)throw Error('Carga no válida.');
    for(const file of result.files){const e=file.envelope;if(e.v!==1||e.alg!=='AES-GCM'||!['salt','iv','data'].every(k=>typeof e[k]==='string'&&/^[A-Za-z0-9+/=]+$/.test(e[k])))throw Error('Sobre no válido.');}
    const packageFiles=[{path:'generador/carga.eyf',text:JSON.stringify(result.generator)},...result.files.map(f=>({path:f.path,text:JSON.stringify(f.envelope)}))];
    for(const file of packageFiles){const target=join(output,file.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,file.text,{flag:'wx'});}
    writeFileSync(join(output,'manifest.json'),JSON.stringify({version:1,files:packageFiles.map(f=>({path:f.path,size:Buffer.byteLength(f.text),sha256:createHash('sha256').update(f.text).digest('hex')}))},null,2),{flag:'wx'});
    done=true;res.setHeader('Content-Type','application/json');res.end('{"ok":true}');console.log('ROTACION_COMPLETADA '+output);
  }catch{res.writeHead(400).end('No se pudo validar la copia cifrada.');}
});
server.listen(4188,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:4188'+prefix+'/',output})));
