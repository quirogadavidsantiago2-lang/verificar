// Permite retirar únicamente la pareja cifrada. Los datos de verificación son inmutables.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
    const output = git('ls-tree', '-rz', '--full-tree', sha, '--', 'biblioteca', 'data');
    for (const entry of output.split('\0')) {
      if (!entry) continue;
      const match = /^(\d{6}) (\S+) ([a-f0-9]+)\t([\s\S]+)$/.exec(entry);
      if (!match || files.has(match[4])) throw new Error('El árbol de Git tiene un formato incompatible.');
      files.set(match[4], { mode: match[1], type: match[2], sha: match[3] });
    }
    return files;
  }
  const base = commit(baseRef), final = commit(finalRef), before = tree(base), after = tree(final);

  // También se comprueba aquí: invocar directamente este guardia no permite eludir data/.
  for (const [path, file] of before) {
    if ((path === 'data' || path.startsWith('data/')) && !same(file, after.get(path)))
      throw new Error('Los lotes de data/ no pueden modificarse ni borrarse.');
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
  for (const [path, file] of beforeLibrary) {
    const remaining = afterLibrary.get(path);
    if (remaining && !same(file, remaining)) throw new Error('Los archivos existentes de la biblioteca no pueden modificarse.');
    if (!remaining) removedLots.add(LIBRARY_PATH.exec(path)[2]);
  }
  for (const lote of removedLots) {
    const pair = ['biblioteca/entradas/' + lote + '.eyf', 'biblioteca/archivos/' + lote + '.eyf'];
    if (pair.some(path => !beforeLibrary.has(path) || afterLibrary.has(path)))
      throw new Error('Solo puede borrarse la pareja completa de ficha y archivo cifrados.');
    const data = 'data/' + lote + '.json', original = before.get(data), current = after.get(data);
    if (!original || original.type !== 'blob' || original.mode !== '100644' || !same(original, current))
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
