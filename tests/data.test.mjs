import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const validator = resolve(import.meta.dirname, '../scripts/validate-data.mjs');
const guard = resolve(import.meta.dirname, '../scripts/lotes-inmutables.sh');
const libraryValidator = resolve(import.meta.dirname, '../scripts/validate-library.mjs');
const row = { n: 'Persona de prueba', d: '***123', c: 'Curso', h: '40', l: 'Bogotá', f: '2026-12-02', i: 'Instructor', r: 'Rgi.900001' };
const lot = (id, record = row) => ({ lote: id, creado: '2026-12-02T12:00:00Z', registros: { A123: record } });
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'verificar-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function validate(dir) { return spawnSync(process.execPath, [validator, dir], { encoding: 'utf8' }); }
function put(dir, id, record = row) { writeFileSync(join(dir, id + '.json'), JSON.stringify(lot(id, record))); }

test('biblioteca: exige un par cifrado íntegro y rechaza metadatos abiertos',t=>{
  const dir=fixture(t);mkdirSync(join(dir,'entradas'));mkdirSync(join(dir,'archivos'));
  const file=join(dir,'entradas','TEST.eyf'),artifact=join(dir,'archivos','TEST.eyf');
  const envelope={v:1,alg:'AES-GCM',salt:Buffer.alloc(16).toString('base64'),iv:Buffer.alloc(12).toString('base64'),data:Buffer.alloc(32).toString('base64')};
  const check=()=>spawnSync(process.execPath,[libraryValidator,dir],{cwd:dir,encoding:'utf8'});
  writeFileSync(file,JSON.stringify(envelope));assert.equal(check().status,1);
  writeFileSync(artifact,JSON.stringify(envelope));assert.equal(check().status,0);
  writeFileSync(file,JSON.stringify({...envelope,nombre:'NO PUBLICAR'}));assert.equal(check().status,1);
  writeFileSync(file,JSON.stringify({...envelope,iv:'incorrecto'}));assert.equal(check().status,1);
});

test('valida tres personas sintéticas sin escribir en data real', t => {
  const dir = fixture(t); const value = lot('TEST');
  value.registros.B234 = { ...row, n: 'Segunda persona', r: 'Rgi.900002' };
  value.registros.C345 = { ...row, n: 'Tercera persona', r: 'Rgi.900003' };
  writeFileSync(join(dir, 'TEST.json'), JSON.stringify(value));
  const result = validate(dir); assert.equal(result.status, 0, result.stdout + result.stderr);
});
for (const document of ['123456789', '***1234', '*123', '***']) test('rechaza documento fuera de máscara: ' + document, t => {
  const dir = fixture(t); put(dir, 'TEST', { ...row, d: document });
  assert.equal(validate(dir).status, 1);
});
for (const rgi of ['Rgi.900001', 'rgi.900001', 'Rgi.0900001']) test('rechaza Rgi numérico duplicado: ' + rgi, t => {
  const dir = fixture(t); put(dir, 'TEST'); put(dir, 'OTRO', { ...row, r: rgi });
  assert.equal(validate(dir).status, 1);
});
test('rechaza nombre de lote, registro, fecha y JSON inválidos', t => {
  const dir = fixture(t); writeFileSync(join(dir, 'test.json'), '{'); assert.equal(validate(dir).status, 1);
  rmSync(join(dir, 'test.json')); const invalid = lot('OTRO'); invalid.creado = 'ayer'; invalid.registros = { invalid: row };
  writeFileSync(join(dir, 'TEST.json'), JSON.stringify(invalid)); assert.equal(validate(dir).status, 1);
});

const shell = process.env.SH_EXECUTABLE || 'sh';
const canRunShell = spawnSync(shell, ['-c', 'exit 0']).status === 0;
test('guardia inmutable: adición sí; edición, borrado, tipo y refs inválidas no', { skip: !canRunShell && 'Se requiere sh (Git Bash en Windows)' }, t => {
  const root = fixture(t); const data = join(root, 'data'); mkdirSync(data);
  function git(...args) { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout.trim(); }
  function commit() { git('add', '-A'); git('commit', '-m', 'fixture'); return git('rev-parse', 'HEAD'); }
  function check(base, head = 'HEAD') { return spawnSync(shell, [guard.replaceAll('\\', '/'), base, head], { cwd: root, encoding: 'utf8' }); }
  git('init'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'core.autocrlf', 'false');
  put(data, 'TEST'); const base = commit();
  put(data, 'OTRO', { ...row, r: 'Rgi.900002' }); commit(); const added = check(base); assert.equal(added.status, 0, added.stdout + added.stderr);
  put(data, 'TEST', { ...row, n: 'Cambio' }); commit(); assert.equal(check(base).status, 1);
  git('reset', '--hard', base); rmSync(join(data, 'TEST.json')); commit(); assert.equal(check(base).status, 1);
  git('reset', '--hard', base);
  const blob = git('hash-object', 'data/TEST.json');
  git('update-index', '--cacheinfo', '120000,' + blob + ',data/TEST.json'); git('commit', '-m', 'cambio de tipo');
  assert.equal(check(base).status, 1);
  assert.notEqual(check('ref-inexistente').status, 0);
  assert.notEqual(check(base, 'ref-inexistente').status, 0);
});
