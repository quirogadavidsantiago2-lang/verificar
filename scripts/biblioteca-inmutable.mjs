// Permite retirar únicamente la pareja cifrada. Los datos de verificación son inmutables.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validarAnulados, esObjeto } from './reglas-datos.mjs';
import { jsonEstable } from './lotes-historicos.mjs';
import { cargarRetirados, retiradaAutorizada, IDS_RETIRADOS } from './lotes-retirados.mjs';
import { validarPolitica } from './politica-datos.mjs';

const LIBRARY_PATH = /^biblioteca\/(entradas|archivos)\/([A-Z0-9]{4})\.eyf$/;
const same = (left, right) => right && left.mode === right.mode && left.type === right.type && left.sha === right.sha;

export function validateLibraryHistory(baseRef, finalRef = 'HEAD', { cwd = process.cwd() } = {}) {
  function git(...args) {
    try { return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch { throw new Error('No se pudo comprobar el historial de Git.'); }
  }
  function commit(ref) {
    if (typeof ref !== 'string' || !ref) throw new Error('Se requieren referencias válidas.');
    const sha = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) throw new Error('Referencia de commit no válida.');
    return sha;
  }
  function tree(sha) {
    const files = new Map();
    const output = git('ls-tree', '-rz', '--full-tree', sha, '--', 'biblioteca', 'data', 'config/lotes-historicos.json', 'config/lotes-retirados.json', 'config/seguridad.json');
    for (const entry of output.split('\0')) {
      if (!entry) continue;
      const match = /^(\d{6}) (\S+) ([a-f0-9]+)\t([\s\S]+)$/.exec(entry);
      if (!match || files.has(match[4])) throw new Error('El árbol de Git tiene un formato incompatible.');
      files.set(match[4], { mode: match[1], type: match[2], sha: match[3] });
    }
    return files;
  }
  const base = commit(baseRef), final = commit(finalRef), before = tree(base), after = tree(final);

  const retired = cargarRetirados(), removedData = new Set();
  for (const id of IDS_RETIRADOS) if (['.json','.v2.json','.indice.json'].some(suffix => after.has('data/' + id + suffix))) throw new Error('No se permite reintroducir un lote de pruebas retirado.');
  // La única retirada de data/ autorizada exige ID, blob y bytes exactos del manifiesto revisado.
  for (const [path, file] of before) {
    if ((path === 'data' || path.startsWith('data/')) && path !== 'data/anulados.json' && !same(file, after.get(path))) {
      const match = /^data\/([A-Z0-9]{4})\.json$/.exec(path);
      const bytes = match && !after.has(path) && file.mode === '100644' && file.type === 'blob'
        ? execFileSync('git',['cat-file','blob',file.sha],{cwd,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}) : null;
      if (bytes && retiradaAutorizada(match[1],file.sha,bytes,retired)) removedData.add(match[1]);
      else throw new Error('Los lotes de data/ no pueden modificarse ni borrarse.');
    }
  }
  for (const manifest of ['config/lotes-historicos.json','config/lotes-retirados.json','config/seguridad.json'])
    if (before.has(manifest) && !same(before.get(manifest),after.get(manifest))) throw new Error('Los manifiestos revisados no pueden ampliarse ni modificarse.');
  const policyFile=after.get('config/seguridad.json');
  if(policyFile){
    if(policyFile.type!=='blob'||policyFile.mode!=='100644')throw new Error('La política debe ser un archivo regular.');
    let policy;try{policy=validarPolitica(JSON.parse(git('cat-file','blob',policyFile.sha)));}catch{throw new Error('No se pudo comprobar la política de privacidad.');}
    if(policy.bibliotecaPrivada&&[...after.keys()].some(path=>path.startsWith('biblioteca/')))throw new Error('La biblioteca privada no permite copias ni fichas en el repositorio público.');
  }
  const anuladosPath = 'data/anulados.json';
  if (before.has(anuladosPath) || after.has(anuladosPath)) {
    const read = file => {
      if (!file || file.type !== 'blob' || file.mode !== '100644') throw new Error('El índice de anulaciones debe conservarse como archivo regular 100644.');
      try { return JSON.parse(git('cat-file','blob',file.sha)); } catch { throw new Error('El índice de anulaciones no es JSON válido.'); }
    };
    const previous = before.has(anuladosPath) ? read(before.get(anuladosPath)) : {version:1,anulados:{}};
    const current = read(after.get(anuladosPath)), cache = new Map();
    const exists = (files, code, prefix) => {
      const [lot,id] = code.split('-'), key = prefix + lot, file = files.get('data/' + lot + '.json') || files.get('data/' + lot + '.indice.json');
      if (!file || file.type !== 'blob' || file.mode !== '100644') return false;
      if (!cache.has(key)) { try { cache.set(key,JSON.parse(git('cat-file','blob',file.sha))); } catch { return false; } }
      const batch = cache.get(key);
      return esObjeto(batch) && batch.lote === lot && esObjeto(batch.registros) && Object.hasOwn(batch.registros,id);
    };
    if (validarAnulados(previous).length || validarAnulados(current,code => exists(before,code,'base:') && exists(after,code,'head:')).length)
      throw new Error('El índice de anulaciones no cumple el formato o referencia un certificado inexistente.');
    for (const [code,entry] of Object.entries(previous.anulados))
      if (!Object.hasOwn(current.anulados,code) || jsonEstable(entry) !== jsonEstable(current.anulados[code]))
        throw new Error('Las anulaciones existentes no pueden quitarse ni editarse; solo se agregan entradas.');
  }
  const beforeLibrary = new Map(), afterLibrary = new Map();
  for (const [source, target] of [[before, beforeLibrary], [after, afterLibrary]]) {
    for (const [path, file] of source) {
      if (path !== 'biblioteca' && !path.startsWith('biblioteca/')) continue;
      if (!LIBRARY_PATH.test(path)) throw new Error('La biblioteca contiene una ruta no autorizada.');
      if (file.type !== 'blob' || file.mode !== '100644') throw new Error('La biblioteca solo admite archivos regulares sin enlaces ni cambios de tipo.');
      target.set(path, file);
    }
  }

  // Git detecta los movimientos aunque se presenten como borrado y alta en el índice.
  const changes = git('diff', '--name-status', '-z', '--find-renames=50%', '-l0', '--no-ext-diff', '--no-textconv', base, final, '--', 'biblioteca/').split('\0');
  for (let i = 0; i < changes.length && changes[i];) {
    const status = changes[i++];
    if (/^[RC]/.test(status)) throw new Error('Los archivos existentes de la biblioteca no pueden renombrarse ni copiarse a otra ruta.');
    i++;
  }

  const removedLots = new Set();
  for (const lote of removedData) {
    const pair = ['biblioteca/entradas/' + lote + '.eyf','biblioteca/archivos/' + lote + '.eyf'];
    if (pair.some(path => afterLibrary.has(path)) || (pair.some(path => beforeLibrary.has(path)) && !pair.every(path => beforeLibrary.has(path))))
      throw new Error('La retirada puntual exige retirar la pareja cifrada completa si existe.');
  }
  for (const [path, file] of beforeLibrary) {
    const remaining = afterLibrary.get(path);
    if (remaining && !same(file, remaining)) throw new Error('Los archivos existentes de la biblioteca no pueden modificarse.');
    if (!remaining) removedLots.add(LIBRARY_PATH.exec(path)[2]);
  }
  for (const lote of removedLots) {
    const pair = ['biblioteca/entradas/' + lote + '.eyf', 'biblioteca/archivos/' + lote + '.eyf'];
    if (pair.some(path => !beforeLibrary.has(path) || afterLibrary.has(path)))
      throw new Error('Solo puede borrarse la pareja completa de ficha y archivo cifrados.');
    const legacy = 'data/' + lote + '.json';
    const records = before.has(legacy) ? [legacy] : ['data/' + lote + '.v2.json','data/' + lote + '.indice.json'];
    if (!removedData.has(lote) && records.some(path => { const original = before.get(path); return !original || original.type !== 'blob' || original.mode !== '100644' || !same(original,after.get(path)); }))
      throw new Error('El lote de verificación debe existir y conservar exactamente su contenido y tipo.');
  }
  return { removedLots: removedLots.size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = validateLibraryHistory(process.argv[2], process.argv[3] || 'HEAD');
    console.log('✔ Biblioteca protegida: ' + result.removedLots + ' parejas retiradas; lotes de verificación conservados.');
  } catch (error) {
    console.error('::error title=Biblioteca protegida::' + error.message);
    process.exitCode = 1;
  }
}
