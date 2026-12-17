// Referencias y alcance sin pipelines ni nombres de archivo interpolados en shell.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
const commit = ref => {
  const value = git('rev-parse','--verify','--end-of-options',ref + '^{commit}').trim();
  if (!/^[a-f0-9]{40}$/.test(value)) throw new Error('Referencia inválida.');
  return value;
};
const head = commit('HEAD');
const requested = process.env.EVENT_NAME === 'pull_request' ? process.env.PR_BASE_SHA : process.env.BEFORE_SHA;
let base;
// El generador crea payload e índice en commits separados. La rama se valida
// contra lo publicado: BEFORE puede ser una pareja todavía incompleta.
const batchBranch = process.env.EVENT_NAME === 'push' && /^refs\/heads\/certificados\/lote-/.test(process.env.GITHUB_REF || '');
if (batchBranch) base = commit(git('merge-base','origin/main',head).trim());
else if (requested && /^[a-f0-9]{40}$/.test(requested) && !/^0+$/.test(requested)) {
  try { base = commit(requested); }
  catch (error) {
    // Dependabot puede reconstruir una rama y dejar el BEFORE anterior fuera
    // del checkout. Solo las ramas de trabajo pueden usar la base común.
    // Main, tags y la base explícita de un PR conservan su control estricto.
    const featurePush = process.env.EVENT_NAME === 'push' && /^refs\/heads\//.test(process.env.GITHUB_REF || '') && process.env.GITHUB_REF !== 'refs/heads/main';
    if (!featurePush) throw error;
    base = commit(git('merge-base','origin/main',head).trim());
  }
}
else {
  try { base = commit(git('merge-base','origin/main',head).trim()); }
  catch { try { base = commit('HEAD^'); } catch { base = head; } }
}
const paths = git('diff','--name-only','-z',base,head).split('\0').filter(Boolean);
const onlyData = paths.length > 0 && paths.every(path => path.startsWith('data/') || path.startsWith('biblioteca/'));
const output = `base=${base}\nhead=${head}\nsolo_datos=${onlyData}\n`;
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,output);
else process.stdout.write(output);
