// Comprueba únicamente la estructura cifrada, sin claves ni datos de personas en logs.
import {existsSync,readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,basename} from 'node:path';
const root=process.argv[2]||'biblioteca',found=new Map(),errors=[];
if(existsSync(root))for(const dir of readdirSync(root)){
  if(!['entradas','archivos'].includes(dir)){errors.push('Carpeta desconocida en biblioteca.');continue;}
  const folder=join(root,dir);if(!lstatSync(folder).isDirectory()||lstatSync(folder).isSymbolicLink()){errors.push('Carpeta no válida.');continue;}
  for(const file of readdirSync(folder)){
    if(!/^[A-Z0-9]{4}\.eyf$/.test(file)){errors.push('Nombre de archivo no válido.');continue;}
    const path=join(folder,file),stat=lstatSync(path),limit=dir==='entradas'?512*1024:12*1024*1024;
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>limit){errors.push('Tipo o tamaño de archivo no válido.');continue;}
    try{
      const x=JSON.parse(readFileSync(path,'utf8'));
      const b64=(v,length)=>typeof v==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(v)&&v.length%4===0&&(length===null?Buffer.from(v,'base64').length>=16:Buffer.from(v,'base64').length===length);
      if(!x||x.v!==1||x.alg!=='AES-GCM'||Object.keys(x).some(k=>!['v','alg','salt','iv','data'].includes(k))||!b64(x.salt,16)||!b64(x.iv,12)||!b64(x.data,null))throw Error();
      const id=basename(file,'.eyf');const set=found.get(id)||new Set();set.add(dir);found.set(id,set);
    }catch{errors.push('Sobre cifrado inválido.');}
  }
}
for(const dirs of found.values())if(dirs.size!==2)errors.push('Una entrada no tiene su archivo cifrado asociado.');
if(errors.length){for(const e of errors)console.error('✖ Biblioteca: '+e);process.exitCode=1;}else console.log('✔ Biblioteca cifrada válida ('+found.size+' emisiones).');
