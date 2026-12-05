import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { validateLibraryHistory } from '../scripts/biblioteca-inmutable.mjs';

const script = resolve(import.meta.dirname, '../scripts/biblioteca-inmutable.mjs');
const guardShell = resolve(import.meta.dirname, '../scripts/lotes-inmutables.sh');
const metadata = 'biblioteca/entradas/TEST.eyf', artifact = 'biblioteca/archivos/TEST.eyf';
const envelope = label => JSON.stringify({ v: 1, alg: 'AES-GCM', salt: Buffer.alloc(16).toString('base64'), iv: Buffer.alloc(12).toString('base64'), data: Buffer.from(label.padEnd(32, '_')).toString('base64') });
const lot = id => JSON.stringify({ lote: id, creado: '2026-12-04T12:00:00Z', registros: { P001: { n: 'Persona sintética', d: '***123', c: 'Curso de prueba', h: '8', l: 'Ciudad', f: '2026-12-04', i: 'Instructor' } } });

function fixture(t, { mode = '100644', dataMode = '100644', withData = true } = {}) {
  const temp = resolve(tmpdir()), root = mkdtempSync(join(temp, 'eyf-library-guard-'));
  t.after(() => {
    assert.ok(root.startsWith(temp + sep), 'Solo se limpia el repositorio temporal de esta prueba.');
    rmSync(root, { recursive: true, force: true });
  });
  const run = (args, options = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options }).trim();
  const git = (...args) => run(args);
  function put(path, content, type = '100644') {
    const sha = run(['hash-object', '-w', '--stdin'], { input: content });
    git('update-index', '--add', '--cacheinfo', type + ',' + sha + ',' + path);
    return sha;
  }
  const remove = (...paths) => git('update-index', '--force-remove', '--', ...paths);
  const commit = () => { git('commit', '-m', 'fixture sintética'); return git('rev-parse', 'HEAD'); };
  git('init', '-q'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'core.autocrlf', 'false');
  if (withData) put('data/TEST.json', lot('TEST'), dataMode);
  const metadataSha = put(metadata, envelope('índice TEST'), mode), artifactSha = put(artifact, envelope('archivo TEST'));
  const base = commit();
  return { root, git, put, remove, commit, base, metadataSha, artifactSha, check: (from = base, to = 'HEAD') => validateLibraryHistory(from, to, { cwd: root }) };
}

test('biblioteca: permite retirar la pareja y conserva el SHA del lote', t => {
  const f = fixture(t), original = f.git('rev-parse', f.base + ':data/TEST.json');
  f.remove(metadata, artifact); f.commit();
  assert.equal(f.git('rev-parse', 'HEAD:data/TEST.json'), original);
  assert.deepEqual(f.check(), { removedLots: 1 });
  const cli = spawnSync(process.execPath, [script, f.base, 'HEAD'], { cwd: f.root, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stdout + cli.stderr);
});

test('biblioteca: admite archivos nuevos y una comparación sin cambios', t => {
  const f = fixture(t);
  assert.deepEqual(f.check(), { removedLots: 0 });
  f.put('data/OTRO.json', lot('OTRO'));
  f.put('biblioteca/entradas/OTRO.eyf', envelope('índice OTRO'));
  f.put('biblioteca/archivos/OTRO.eyf', envelope('archivo OTRO')); f.commit();
  assert.deepEqual(f.check(), { removedLots: 0 });
});

for (const path of [metadata, artifact]) test('biblioteca: rechaza retirar solo ' + path, t => {
  const f = fixture(t); f.remove(path); f.commit();
  assert.throws(() => f.check(), /pareja completa/);
});

test('biblioteca: rechaza modificar un archivo existente', t => {
  const f = fixture(t); f.put(artifact, envelope('archivo cambiado')); f.commit();
  assert.throws(() => f.check(), /no pueden modificarse/);
});

for (const path of ['biblioteca/extra/TEST.eyf', 'biblioteca/entradas/OTRO.txt', 'biblioteca/archivos/OTRO.eyf/extra']) test('biblioteca: rechaza ruta adicional ' + path, t => {
  const f = fixture(t); f.put(path, envelope('fuera del esquema')); f.commit();
  assert.throws(() => f.check(), /ruta no autorizada/);
});

for (const mode of ['120000', '100755']) test('biblioteca: una pareja previa de tipo ' + mode + ' no se puede retirar', t => {
  // El índice Git representa el enlace: no se crean enlaces del sistema ni se exige permiso en Windows.
  const f = fixture(t, { mode }); f.remove(metadata, artifact); f.commit();
  assert.throws(() => f.check(), /archivos regulares/);
});

test('biblioteca: rechaza el cambio de archivo a enlace simbólico', t => {
  const f = fixture(t); f.put(metadata, '../archivo', '120000'); f.commit();
  assert.throws(() => f.check(), /archivos regulares/);
});

test('biblioteca: rechaza renombrar una pareja existente', t => {
  const f = fixture(t); f.remove(metadata, artifact);
  f.git('update-index', '--add', '--cacheinfo', '100644,' + f.metadataSha + ',biblioteca/entradas/OTRO.eyf');
  f.git('update-index', '--add', '--cacheinfo', '100644,' + f.artifactSha + ',biblioteca/archivos/OTRO.eyf');
  f.put('data/OTRO.json', lot('OTRO')); f.commit();
  assert.throws(() => f.check(), /renombrarse/);
});

for (const change of ['contenido', 'borrado', 'tipo']) test('biblioteca: retirar archivos no autoriza cambiar data/ (' + change + ')', t => {
  const f = fixture(t); f.remove(metadata, artifact);
  if (change === 'contenido') f.put('data/TEST.json', lot('TEST') + '\n');
  if (change === 'borrado') f.remove('data/TEST.json');
  if (change === 'tipo') f.put('data/TEST.json', lot('TEST'), '120000');
  f.commit(); assert.throws(() => f.check(), /data\//);
});

test('biblioteca: no retira una pareja sin lote de verificación previo', t => {
  const f = fixture(t, { withData: false }); f.remove(metadata, artifact); f.commit();
  assert.throws(() => f.check(), /lote de verificación debe existir/);
});

test('biblioteca: exige que el lote conservado ya fuera un blob 100644', t => {
  const f = fixture(t, { dataMode: '100755' }); f.remove(metadata, artifact); f.commit();
  assert.throws(() => f.check(), /lote de verificación debe existir/);
});

test('biblioteca: tampoco permite modificar data/ sin retirar un archivo', t => {
  const f = fixture(t); f.put('data/TEST.json', lot('TEST') + '\n'); f.commit();
  assert.throws(() => f.check(), /data\//);
});

test('biblioteca: referencias inexistentes u opciones fallan de forma cerrada', t => {
  const f = fixture(t);
  for (const bad of ['ref-inexistente', '--help', '']) assert.throws(() => f.check(bad));
  assert.throws(() => f.check(f.base, 'ref-inexistente'));
});

test('biblioteca: PERMITIR_EDITAR_LOTES no habilita modificar data/', t => {
  const f = fixture(t); f.remove(metadata, artifact); f.put('data/TEST.json', lot('TEST') + '\n'); f.commit();
  const result = spawnSync(process.execPath, [script, f.base, 'HEAD'], { cwd: f.root, encoding: 'utf8', env: { ...process.env, PERMITIR_EDITAR_LOTES: '1' } });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /data\//);
});

const shell = process.env.SH_EXECUTABLE || 'sh';
const hasShell = spawnSync(shell, ['-c', 'exit 0']).status === 0;
test('guardia completo: pareja sí, data no y ninguna variable de excepción', { skip: !hasShell && 'Se requiere sh (Git Bash en Windows)' }, t => {
  const f = fixture(t); f.remove(metadata, artifact); f.commit();
  const check = () => spawnSync(shell, [guardShell.replaceAll('\\', '/'), f.base, 'HEAD'], { cwd: f.root, encoding: 'utf8', env: { ...process.env, PERMITIR_EDITAR_LOTES: '1' } });
  let result = check(); assert.equal(result.status, 0, result.stdout + result.stderr);
  f.put('data/TEST.json', lot('TEST') + '\n'); f.commit();
  result = check(); assert.equal(result.status, 1, result.stdout + result.stderr);
});
