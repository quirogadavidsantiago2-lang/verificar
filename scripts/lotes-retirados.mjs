import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export const IDS_RETIRADOS = Object.freeze(['0WGM','5QQ0','755J','F6KF','JHZJ','NBWI']);
export function cargarRetirados() {
  const value = JSON.parse(readFileSync(new URL('../config/lotes-retirados.json',import.meta.url),'utf8'));
  if (!value || value.version !== 1 || !value.lotes || Object.keys(value).length !== 2 ||
      JSON.stringify(Object.keys(value.lotes).sort()) !== JSON.stringify([...IDS_RETIRADOS].sort()) ||
      Object.values(value.lotes).some(item => !item || Object.keys(item).length !== 3 || !/^[a-f0-9]{64}$/.test(item.sha256 || '') || !/^[a-f0-9]{40}$/.test(item.gitSha || '') || item.motivo !== 'Lote de pruebas retirado'))
    throw new Error('El manifiesto puntual de retirada no es válido.');
  return value.lotes;
}
export function retiradaAutorizada(id, gitSha, bytes, manifest) {
  const entry = manifest && manifest[id];
  return IDS_RETIRADOS.includes(id) && !!entry && entry.gitSha === gitSha && entry.sha256 === createHash('sha256').update(bytes).digest('hex');
}
