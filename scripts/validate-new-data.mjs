#!/usr/bin/env node
// Valida reglas nuevas solo en lotes añadidos, leyendo objetos Git, sin alterar data/.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validarLoteNuevo } from './reglas-datos.mjs';
import { cargarHistoricos, huellaJSON } from './lotes-historicos.mjs';
import { IDS_RETIRADOS } from './lotes-retirados.mjs';
import '../generador/registros-v2.js';
import {validarPolitica} from './politica-datos.mjs';

export function validarNuevos(baseRef, finalRef = 'HEAD', { cwd = process.cwd() } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore','pipe','pipe'] });
  const commit = ref => {
    const value = git('rev-parse','--verify','--end-of-options',ref + '^{commit}').trim();
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)) throw new Error('Referencia de commit inválida.');
    return value;
  };
  const files = sha => new Map(git('ls-tree','-rz','--full-tree',sha,'--','data/','config/seguridad.json').split('\0').filter(Boolean).map(line => {
    const match = /^(\d{6}) (\S+) ([a-f0-9]+)\t([\s\S]+)$/.exec(line);
    if (!match) throw new Error('Árbol de datos inválido.');
    return [match[4], { mode:match[1],type:match[2],sha:match[3] }];
  }));
  const head = files(commit(finalRef)), before = baseRef && baseRef !== '-' ? files(commit(baseRef)) : null;
  const historical = before ? null : cargarHistoricos();
  const policyFile=head.get('config/seguridad.json');let policy=null;
  if(policyFile){if(policyFile.type!=='blob'||policyFile.mode!=='100644')throw new Error('La política debe ser un archivo regular.');try{policy=validarPolitica(JSON.parse(git('cat-file','blob',policyFile.sha)));}catch{throw new Error('No se pudo comprobar la política de privacidad.');}}
  let checked = 0; const processed = new Set();
  for (const [path,file] of head) {
    const v2 = /^data\/([A-Z0-9]{4})\.(v2|indice)\.json$/.exec(path);
    if (v2) {
      const lote = v2[1]; if (processed.has(lote)) continue; processed.add(lote);
      if (IDS_RETIRADOS.includes(lote)) throw new Error('No se permite reintroducir un lote de pruebas retirado.');
      if (head.has('data/' + lote + '.json') || before && before.has('data/' + lote + '.json')) throw new Error('Un lote no puede mezclar formato antiguo y v2.');
      const names = ['data/' + lote + '.v2.json','data/' + lote + '.indice.json'], pair = names.map(name => head.get(name));
      if (pair.some(item => !item || item.mode !== '100644' || item.type !== 'blob')) throw new Error('El lote v2 requiere su pareja completa de archivos regulares.');
      if (before && names.some(name => before.has(name))) {
        if (names.some((name,i) => !before.has(name) || before.get(name).sha !== pair[i].sha || before.get(name).mode !== pair[i].mode || before.get(name).type !== pair[i].type)) throw new Error('No se permite modificar un lote v2 anterior.');
      }
      let values; try { values = pair.map(item => JSON.parse(git('cat-file','blob',item.sha))); } catch { throw new Error('El lote v2 no es JSON válido.'); }
      if (values.some(value => !value || value.lote !== lote) || globalThis.EyfRecordsV2.validatePublic(...values).length) throw new Error('El lote v2 o su índice no cumple el formato público protegido.');
      if (!before || !before.has(names[0])) checked++;
      continue;
    }
    const match = /^data\/([A-Z0-9]{4})\.json$/.exec(path);
    if (!match) continue;
    if (IDS_RETIRADOS.includes(match[1])) throw new Error('No se permite reintroducir un lote de pruebas retirado.');
    if (file.mode !== '100644' || file.type !== 'blob') throw new Error('Un lote nuevo debe ser un archivo regular 100644.');
    if (before && before.has(path)) {
      const original = before.get(path);
      if (original.sha !== file.sha || original.mode !== file.mode || original.type !== file.type) throw new Error('No se permite modificar un lote anterior.');
      continue;
    }
    let batch;
    try { batch = JSON.parse(git('cat-file','blob',file.sha).replace(/^\uFEFF/,'')); }
    catch { throw new Error('Un lote nuevo no es JSON válido.'); }
    if (!before && historical[match[1]]) {
      if (historical[match[1]].blob !== file.sha || historical[match[1]].sha256 !== huellaJSON(batch)) throw new Error('El lote histórico no coincide con su manifiesto revisado.');
      continue;
    }
    if(policy&&policy.nuevosLotesCifrados)throw new Error('La política exige lotes nuevos cifrados v2 con su índice público.');
    const errors = validarLoteNuevo(batch);
    if (!batch || batch.lote !== match[1]) errors.push('El identificador del lote debe coincidir con el archivo.');
    if (errors.length) throw new Error('Lote nuevo ' + match[1] + ': ' + errors.join(' '));
    checked++;
  }
  return checked;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log('✔ Nuevas reglas verificadas en ' + validarNuevos(process.argv[2],process.argv[3] || 'HEAD') + ' lote(s) nuevos.'); }
  catch (_) { console.error('::error title=Lote nuevo inválido::No se pudo validar un lote nuevo o su historial. Revisa fecha, horas, nombres y presencia uniforme de Rgi.'); process.exitCode = 1; }
}
