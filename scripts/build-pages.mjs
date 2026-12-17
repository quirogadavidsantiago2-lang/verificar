#!/usr/bin/env node
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname,relative,extname,sep,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pagesHeaders} from './headers-pages.mjs';
import {huellaJSON} from './lotes-historicos.mjs';
import {validarPolitica} from './politica-datos.mjs';

const REPO=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const ROOT_FILES=['index.html','404.html','robots.txt','privacidad.html'];
const DIRS=['assets','vendor','generador','data','config'];
const CONFIG_FILES=new Set(['seguridad.json','lotes-historicos.json','lotes-retirados.json','main-ruleset.json']);
const extensions={assets:new Set(['.css','.js','.svg','.png','.jpg','.jpeg','.webp','.ico','.woff','.woff2','.ttf','.txt']),vendor:new Set(['.js','.txt','.md']),generador:new Set(['.html','.js','.css']),data:new Set(['.json']),config:new Set(['.json'])};
const denied=/^(?:\.|IA_DE_CERTIFICADOS)/i;
const deniedDirectory=/^(?:templates?|plantillas|firmas|signatures|certificados|biblioteca|respaldo-pruebas|docs|scripts|tests|node_modules|test-results|playwright-report)$/i;
const privateExtension=/\.(?:eyf|env|pem|key|p12|pfx|pptx|xlsx|docx|pdf|zip|patch)$/i;
function contained(parent,path){return path!==parent&&path.startsWith(parent+sep);}
function regular(path){const info=lstatSync(path);if(info.isSymbolicLink()||!info.isFile())throw Error('La publicación solo admite archivos regulares, sin enlaces.');return info;}
function directory(path){const info=lstatSync(path);if(info.isSymbolicLink()||!info.isDirectory())throw Error('El origen debe ser una carpeta regular, sin enlaces.');return realpathSync(path);}
function safeFile(dir,path){
  const parts=path.split('/');if(parts.some(part=>denied.test(part))||privateExtension.test(path))throw Error('Se encontró un archivo privado o prohibido en una carpeta pública.');
  if(!extensions[dir].has(extname(path).toLowerCase()))throw Error('Extensión no permitida en la publicación.');
  if(dir==='generador'&&extname(path).toLowerCase()==='.html'&&path!=='index.html')throw Error('Solo index.html es una página pública autorizada del generador.');
  if(dir==='data'&&!/^(?:[A-Z0-9]{4}(?:\.(?:v2|indice))?|anulados)\.json$/.test(path))throw Error('Ruta de datos de publicación no permitida.');
  if(dir==='config'&&!CONFIG_FILES.has(path))throw Error('Configuración no autorizada para publicación.');
}
export function buildPages({root=REPO,dataDir=process.env.DATA_DIR}={}){
  root=directory(resolve(root));const output=resolve(root,'public'),files=new Map();
  if(!contained(root,output)||relative(root,output)!=='public')throw Error('Salida fuera del proyecto.');
  for(const name of ROOT_FILES){const source=join(root,name);if(!existsSync(source)){if(name==='privacidad.html')continue;throw Error('Falta un archivo público obligatorio.');}regular(source);files.set(name,readFileSync(source));}
  let dataRoot;
  for(const dir of DIRS){
    const source=dir==='data'&&dataDir?resolve(root,dataDir):join(root,dir);
    const actual=directory(source);if(actual===output||contained(output,actual))throw Error('La salida no puede ser un origen del build.');if(dir==='data')dataRoot=actual;
    const walk=(folder,prefix='')=>{for(const name of readdirSync(folder).sort()){
      const path=prefix+name,from=join(folder,name),info=lstatSync(from);
      if(info.isSymbolicLink())throw Error('No se publican enlaces simbólicos.');
      if(denied.test(name)||privateExtension.test(name))throw Error('Se encontró un archivo privado o prohibido en una carpeta pública.');
      if(info.isDirectory()){if(deniedDirectory.test(name))throw Error('Se encontró una carpeta privada en una carpeta pública.');if(dir==='data'||dir==='config')throw Error('No se admiten subcarpetas de datos o configuración.');walk(from,path+'/');}
      else{regular(from);safeFile(dir,path);files.set(dir+'/'+path,readFileSync(from));}
    }};walk(actual);
  }
  const validation=spawnSync(process.execPath,[join(REPO,'scripts/validate-data.mjs'),dataRoot],{cwd:root,encoding:'utf8',maxBuffer:1024*1024});
  if(validation.status!==0)throw Error('Los datos de publicación no pasan el validador.');
  if(!files.has('config/seguridad.json'))throw Error('Falta la política obligatoria del build.');
  let policy;try{policy=validarPolitica(JSON.parse(files.get('config/seguridad.json').toString('utf8')));}catch{throw Error('No se pudo comprobar la política del build.');}
  if(policy.nuevosLotesCifrados){
    let manifest;try{manifest=JSON.parse(files.get('config/lotes-historicos.json').toString('utf8'));if(manifest.version!==1||!manifest.lotes||Array.isArray(manifest.lotes)||typeof manifest.lotes!=='object')throw Error();}catch{throw Error('Falta el manifiesto de lotes históricos del build.');}
    for(const[path,bytes]of files)if(/^data\/[A-Z0-9]{4}\.json$/.test(path)){
      // Git puede materializar CRLF al hacer checkout en Windows. La huella
      // revisada corresponde a su blob LF; solo se normaliza la copia de salida.
      const canonical=Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n')),id=path.slice(5,9),pin=manifest.lotes[id],blob=createHash('sha1').update('blob '+canonical.length+'\0').update(canonical).digest('hex');
      if(!pin||pin.blob!==blob||pin.sha256!==huellaJSON(JSON.parse(bytes.toString('utf8'))))throw Error('La política del build exige lotes nuevos v2; un lote legado no coincide con sus huellas revisadas.');
      files.set(path,canonical);
    }
  }
  const hashed=new Map();
  for(const[name,bytes]of [...files])if(name==='assets/app.js'||name.startsWith('assets/')&&name.endsWith('.css')){
    const ext=extname(name),digest=createHash('sha256').update(bytes).digest('hex').slice(0,12),target=name.slice(0,-ext.length)+'.'+digest+ext;
    hashed.set(name,target);files.set(target,bytes);
  }
  // Las copias originales siguen disponibles para el HTML privado document.write
  // y CSS inyectado. Solo las referencias estáticas de HTML usan fingerprints.
  for(const[name,bytes]of files)if(name.endsWith('.html')){
    const html=bytes.toString('utf8').replace(/\b(src|href)=(['"])([^'"]+)\2/g,(whole,attr,quote,url)=>{
      if(/^(?:[a-z]+:|\/\/|#)/i.test(url))return whole;
      const path=url.split(/[?#]/)[0],resolved=posix.normalize(path.startsWith('/')?path.slice(1):posix.join(posix.dirname(name),path));
      if(!hashed.has(resolved))return whole;
      let next=posix.relative(posix.dirname(name),hashed.get(resolved));if(path.startsWith('/')&&!next.startsWith('/'))next='/'+hashed.get(resolved);
      return attr+'='+quote+next+quote;
    });files.set(name,Buffer.from(html));
  }
  const headerText=pagesHeaders([...hashed.values()]);files.set('_headers',Buffer.from(headerText));
  // Inspección final antes de limpiar o escribir, nunca se toca data/ de origen.
  for(const name of files.keys())if(name!=='_headers'&&(name.startsWith('/')||name.split('/').includes('..')||privateExtension.test(name)||name.split('/').some(part=>denied.test(part))))throw Error('La salida contiene una ruta prohibida.');
  if(existsSync(output)){
    directory(output);
    const audit=folder=>{for(const entry of readdirSync(folder)){const target=join(folder,entry),info=lstatSync(target),path=relative(output,target).split(sep).join('/');if(info.isSymbolicLink()||denied.test(entry)||privateExtension.test(entry)||info.isDirectory()&&deniedDirectory.test(entry)||info.isFile()&&path.startsWith('generador/')&&extname(path).toLowerCase()==='.html'&&path!=='generador/index.html')throw Error('La salida existente contiene enlaces o archivos prohibidos.');if(info.isDirectory())audit(target);}};audit(output);
    for(const entry of readdirSync(output)){const target=resolve(output,entry);if(!contained(output,target))throw Error('No se pudo limpiar una salida segura.');rmSync(target,{recursive:true,force:true});}
  }
  else mkdirSync(output);
  for(const[name,bytes]of [...files].sort(([a],[b])=>a.localeCompare(b))){const target=resolve(output,...name.split('/'));if(!contained(output,target))throw Error('Ruta fuera de salida.');mkdirSync(dirname(target),{recursive:true});writeFileSync(target,bytes);}
  return {output,files:[...files.keys()].sort(),hashed:Object.fromEntries(hashed)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const result=buildPages();console.log('✔ Publicación preparada: '+result.files.length+' archivos públicos; '+Object.keys(result.hashed).length+' recursos con hash.');}
  catch(error){console.error('::error::'+error.message);process.exitCode=1;}
}
