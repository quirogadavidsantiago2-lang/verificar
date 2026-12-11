#!/usr/bin/env node
// Verifica copias restauradas sin red, contraseñas, tokens ni descifrado.
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,lstatSync,realpathSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname,basename,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {IDS_RETIRADOS} from './lotes-retirados.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const fail=message=>{throw new Error(message);};
const inside=(root,path)=>path===root||path.startsWith(root+sep);
function roots(publico,privado,manifestPath){
  const dirs=[publico,privado].map(path=>{const info=lstatSync(resolve(path));if(!info.isDirectory()||info.isSymbolicLink())fail('Las restauraciones deben ser directorios regulares.');return realpathSync(path);});
  if(inside(dirs[0],dirs[1])||inside(dirs[1],dirs[0]))fail('Las dos restauraciones deben estar separadas.');
  const target=join(realpathSync(dirname(resolve(manifestPath))),basename(manifestPath));
  if(dirs.some(root=>inside(root,target)))fail('El manifiesto debe estar fuera de ambos repositorios.');
  return {publico:dirs[0],privado:dirs[1],target};
}
function files(root){
  const result=[];
  function walk(folder){
    for(const name of readdirSync(folder).sort()){
      if(folder===root&&name==='.git')continue;
      if(/[\p{Cc}\p{Cf}]/u.test(name))fail('Nombre de archivo no admitido.');
      const path=join(folder,name),info=lstatSync(path);
      if(info.isSymbolicLink())fail('No se permiten enlaces simbólicos en la restauración.');
      if(info.isDirectory()){walk(path);continue;}
      if(!info.isFile()||info.size>200*1024*1024)fail('Tipo o tamaño de archivo no admitido.');
      const rel=relative(root,path).split(sep).join('/');
      if(/(?:^|\/)\.env(?:\.|$)|\.(?:pem|key)$/i.test(rel))fail('Hay un archivo de credenciales que no debe incluirse en este respaldo de repositorios.');
      result.push({path:rel,bytes:info.size,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')});
      if(result.length>100000)fail('El respaldo supera la cantidad de archivos admitida.');
    }
  }
  walk(root);return result.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
function base64(value,size,min=0){
  if(typeof value!=='string'||!value||value.length%4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))return false;
  const bytes=Buffer.from(value,'base64');return bytes.toString('base64')===value&&(size===null?bytes.length>=min:bytes.length===size);
}
function json(path){try{return JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));}catch{fail('Un archivo cifrado no contiene JSON válido.');}}
function privateStructure(root,list){
  const generator=list.find(x=>x.path==='generador/carga.eyf');if(!generator)fail('Falta la carga cifrada del generador privado.');
  const g=json(join(root,generator.path));
  if(!object(g)||Object.keys(g).sort().join(',')!=='alg,iterations,kdf,payload,v'||g.v!==1||g.alg!=='AES-GCM'||g.kdf!=='PBKDF2-SHA256'||g.iterations!==600000||!base64(g.payload,null,44))fail('La carga privada no usa el sobre cifrado esperado.');
  const pairs=new Map();
  for(const entry of list.filter(x=>x.path.startsWith('biblioteca/'))){
    const match=/^biblioteca\/(entradas|archivos)\/([A-Z0-9]{4})\.eyf$/.exec(entry.path);
    if(!match)fail('Hay una ruta inesperada en la biblioteca activa.');
    if(IDS_RETIRADOS.includes(match[2]))fail('Un lote retirado reaparece en la biblioteca activa.');
    if(entry.bytes>(match[1]==='entradas'?512*1024:12*1024*1024))fail('Un sobre supera el tamaño permitido.');
    const value=json(join(root,entry.path));
    if(!object(value)||Object.keys(value).sort().join(',')!=='alg,data,iv,salt,v'||value.v!==1||value.alg!=='AES-GCM'||!base64(value.salt,16)||!base64(value.iv,12)||!base64(value.data,null,16))fail('Un sobre de biblioteca tiene estructura incompatible.');
    const found=pairs.get(match[2])||new Set();found.add(match[1]);pairs.set(match[2],found);
  }
  if([...pairs.values()].some(pair=>pair.size!==2))fail('Falta una mitad de una pareja cifrada de biblioteca.');
  return pairs.size;
}
function structuralValidation(publico,privado,privateFiles){
  const checked=spawnSync(process.execPath,[join(here,'validate-data.mjs'),join(publico,'data')],{cwd:publico,encoding:'utf8',timeout:120000,maxBuffer:1024*1024});
  // El validador comprueba JSON, parejas v2, Rgi, máscara y IDs retirados.
  // No reenviar sus mensajes: un archivo inválido podría contener datos personales.
  if(checked.status!==0)fail('Los lotes públicos no superan el validador de datos (JSON, parejas v2, Rgi o retirados).');
  return privateStructure(privado,privateFiles);
}
function snapshot(r){
  const publico=files(r.publico),privado=files(r.privado);
  if(publico.some(x=>x.path.startsWith('biblioteca/')||x.path.endsWith('.eyf')))fail('Hay material cifrado privado dentro de la restauración pública.');
  const parejas=structuralValidation(r.publico,r.privado,privado);return {publico,privado,parejas};
}
export function crearManifiesto(publico,privado,manifestPath){
  const r=roots(publico,privado,manifestPath),s=snapshot(r);
  const manifest={v:1,creado:new Date().toISOString(),repositorios:{publico:s.publico,privado:s.privado}};
  writeFileSync(r.target,JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return {archivosPublicos:s.publico.length,archivosPrivados:s.privado.length,parejas:s.parejas};
}
function manifestOK(value){
  if(!object(value)||Object.keys(value).sort().join(',')!=='creado,repositorios,v'||value.v!==1||typeof value.creado!=='string'||!Number.isFinite(Date.parse(value.creado))||!object(value.repositorios)||Object.keys(value.repositorios).sort().join(',')!=='privado,publico')return false;
  for(const entries of Object.values(value.repositorios)){
    if(!Array.isArray(entries)||!entries.length||entries.length>100000)return false;
    const paths=new Set();
    for(const entry of entries){
      if(!object(entry)||Object.keys(entry).sort().join(',')!=='bytes,path,sha256'||typeof entry.path!=='string'||!entry.path||entry.path.split('/').some(x=>!x||x==='.'||x==='..')||/[\\:\p{Cc}\p{Cf}]/u.test(entry.path)||entry.path.startsWith('.git/')||!Number.isSafeInteger(entry.bytes)||entry.bytes<0||!/^[a-f0-9]{64}$/.test(entry.sha256||'')||paths.has(entry.path))return false;
      paths.add(entry.path);
    }
  }
  return true;
}
export function verificarRespaldo(publico,privado,manifestPath){
  const r=roots(publico,privado,manifestPath),stat=lstatSync(r.target);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>32*1024*1024)fail('El manifiesto debe ser un archivo regular acotado.');
  let expected;try{expected=JSON.parse(readFileSync(r.target,'utf8'));}catch{fail('El manifiesto externo no es JSON válido.');}
  if(!manifestOK(expected))fail('El manifiesto externo tiene formato incompatible.');
  const actual=snapshot(r);
  for(const role of ['publico','privado']){
    const previous=[...expected.repositorios[role]].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    if(JSON.stringify(actual[role])!==JSON.stringify(previous))fail('Los archivos restaurados no coinciden exactamente con el manifiesto SHA-256.');
  }
  return {archivosPublicos:actual.publico.length,archivosPrivados:actual.privado.length,parejas:actual.parejas};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2),create=args[0]==='--crear-manifiesto';if(create)args.shift();
  if(args.length!==3){console.error('Uso: node scripts/verificar-respaldo.mjs [--crear-manifiesto] PUBLICO_RESTAURADO PRIVADO_RESTAURADO MANIFIESTO_EXTERNO.json');process.exitCode=1;}
  else try{const result=(create?crearManifiesto:verificarRespaldo)(...args);console.log('✔ '+(create?'Manifiesto externo creado':'Respaldo restaurado verificado')+': '+result.archivosPublicos+' archivos públicos, '+result.archivosPrivados+' privados y '+result.parejas+' parejas cifradas. No se descifraron certificados.');}
  catch(error){console.error('✖ Respaldo no válido: '+(error.code?'No se pudo acceder a las rutas o escribir un manifiesto nuevo.':error.message));process.exitCode=1;}
}
