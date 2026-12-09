import {existsSync,readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
export function validarPolitica(value){
  if(!value||value.version!==1||Object.keys(value).length!==3||typeof value.bibliotecaPrivada!=='boolean'||typeof value.nuevosLotesCifrados!=='boolean')throw new Error('La política de privacidad no es válida.');
  return value;
}
export function leerPolitica(cwd=process.cwd()){
  const path=join(cwd,'config','seguridad.json');
  if(!existsSync(path))return null;
  const file=lstatSync(path);if(!file.isFile()||file.isSymbolicLink())throw new Error('La política debe ser un archivo regular.');
  try{return validarPolitica(JSON.parse(readFileSync(path,'utf8')));}catch{throw new Error('No se pudo comprobar la política de privacidad.');}
}
