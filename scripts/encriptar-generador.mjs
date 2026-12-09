#!/usr/bin/env node
// Cifra el generador con una clave (AES-256-GCM; clave derivada con PBKDF2-SHA256, 600 000 iteraciones)
// y escribe una carga privada que se descifra EN EL NAVEGADOR.
//
// Uso: node scripts/encriptar-generador.mjs IA_DE_CERTIFICADOS_profesional.html ../verificar-privado/generador/carga.eyf
// La clave se pide por teclado (no se muestra ni queda en el historial). Mínimo 14 caracteres.
// Nunca subas el HTML sin cifrar al repositorio: contiene las plantillas y las firmas.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as c, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) { console.error('Uso: node scripts/encriptar-generador.mjs <generador.html> <ruta-privada/carga.eyf>'); process.exit(1); }
if(resolve(salida)===resolve(dirname(fileURLToPath(import.meta.url)),'../generador/index.html'))throw new Error('El acceso público no admite la carga cifrada. Usa una salida privada generador/carga.eyf fuera de este repositorio.');
const ITER = 600000;

async function pedirClave() {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  if (process.stdin.isTTY) rl._writeToOutput = (s) => { if (s.startsWith('Clave')) process.stdout.write(s); }; // oculta lo que se teclea
  return new Promise((ok) => rl.question('Frase del generador (mín. 14 caracteres; usa 4 o 5 palabras aleatorias): ', (r) => { rl.close(); if (process.stdin.isTTY) console.log(); ok(r); }));
}
const clave = await pedirClave();
if (clave.length < 14 || /^\d+$/.test(clave) || /^(.)\1+$/.test(clave)) { console.error('✖ Usa una frase de al menos 14 caracteres; se recomiendan 4 o 5 palabras aleatorias. No uses solo números ni un carácter repetido.'); process.exit(1); }

const sal = randomBytes(16), iv = randomBytes(12);
const base = await c.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
const llave = await c.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const cifrado = Buffer.from(await c.subtle.encrypt({ name: 'AES-GCM', iv }, llave, gzipSync(readFileSync(entrada), { level: 9 })));
const carga = Buffer.concat([sal, iv, cifrado]).toString('base64');
if(salida.endsWith('.eyf')){
  mkdirSync(dirname(salida),{recursive:true});
  writeFileSync(salida,JSON.stringify({v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:ITER,payload:carga}),{flag:'wx'});
  console.log('✔ Carga cifrada creada para el repositorio privado. Conserva la frase fuera de los archivos.');
  process.exit(0);
}

const pagina = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light dark">
<title>Acceso restringido</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:16px;background:#f3f5f8;color:#121c29;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
main{width:100%;max-width:24rem;background:#fff;border:1px solid #d9dfe7;border-top:4px solid #d71920;border-radius:8px;padding:24px}
h1{margin:0 0 8px;font-size:1.25rem;color:#0b2a4a}p{margin:0 0 16px;color:#556375;font-size:.9rem}label{display:block;margin-bottom:8px;font-weight:600}
input,button{width:100%;min-height:48px;border-radius:8px;font:inherit}input{padding:0 12px;border:2px solid #7b8798;background:#fff;color:#121c29}
button{margin-top:12px;border:0;background:#d71920;color:#fff;font-weight:600;cursor:pointer}button:disabled{background:#e3e7ed;color:#4d5a6b;cursor:default}
input:focus-visible,button:focus-visible{outline:3px solid #1d5fd1;outline-offset:2px}#e{color:#b42318;font-weight:600;margin:12px 0 0;min-height:1.5em}
@media(prefers-color-scheme:dark){body{background:#0b1119;color:#e9eef5}main{background:#121b27;border-color:#263446;border-top-color:#d71920}h1{color:#cfe0f5}p{color:#9fb0c3}input{background:#121b27;color:#e9eef5;border-color:#9fb0c3}#e{color:#ff9b92}}</style><script data-eyf-vault-bootstrap src="cripto-biblioteca.js?v=biblioteca-1"></script><script src="actualizar-biblioteca.js?v=biblioteca-1"></script></head>
<body><main><h1>Acceso restringido</h1><p>Generador de certificados de E&amp;F Grupo Empresarial. Escribe la clave para continuar.</p>
<form id="f"><label for="k">Clave</label><input id="k" type="password" autocomplete="current-password" required><button id="b" type="submit">Entrar</button><p id="e" role="alert"></p></form></main>
<script id="d" type="text/plain">${carga}</script>
<script>
(function(){
  var ITER=${ITER}, f=document.getElementById('f'), k=document.getElementById('k'), b=document.getElementById('b'), e=document.getElementById('e');
  var t=atob(document.getElementById('d').textContent.trim()), x=new Uint8Array(t.length); for(var i=0;i<t.length;i++)x[i]=t.charCodeAt(i);
  f.addEventListener('submit',async function(ev){
    ev.preventDefault(); e.textContent=''; b.disabled=true; b.textContent='Abriendo…';
    try{
      var base=await crypto.subtle.importKey('raw',new TextEncoder().encode(k.value),'PBKDF2',false,['deriveKey']);
      var llave=await crypto.subtle.deriveKey({name:'PBKDF2',salt:x.slice(0,16),iterations:ITER,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
      var plano=await crypto.subtle.decrypt({name:'AES-GCM',iv:x.slice(16,28)},llave,x.slice(28));
      var html=await new Response(new Blob([plano]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      await EyfCrypto.install(base,x.slice(0,16));
      k.value='';
      html=EyfUpgrade.transform(html);
      document.open(); document.write(html); document.close();
    }catch(err){
      await new Promise(function(r){setTimeout(r,1000)});
      e.textContent=(window.crypto&&crypto.subtle)?'Clave incorrecta.':'Este navegador no puede abrir el generador (necesita HTTPS).';
      b.disabled=false; b.textContent='Entrar'; k.select();
    }
  });
})();
</script></body></html>`;
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, pagina);
console.log(`✔ Generador cifrado en ${salida} (${(pagina.length / 1e6).toFixed(1)} MB). Súbelo a GitHub en esa ruta.`);
