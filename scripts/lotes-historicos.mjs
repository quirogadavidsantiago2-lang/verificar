import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export function jsonEstable(value) {
  if (Array.isArray(value)) return '[' + value.map(jsonEstable).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + jsonEstable(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
export const huellaJSON = value => createHash('sha256').update(jsonEstable(value)).digest('hex');
export function cargarHistoricos() {
  const value = JSON.parse(readFileSync(new URL('../config/lotes-historicos.json', import.meta.url), 'utf8'));
  if (!value || value.version !== 1 || !value.lotes || Array.isArray(value.lotes) || typeof value.lotes !== 'object' ||
      Object.entries(value.lotes).some(([id, item]) => !/^[A-Z0-9]{4}$/.test(id) || !item || !/^[a-f0-9]{40}$/.test(item.blob || '') || !/^[a-f0-9]{64}$/.test(item.sha256 || '')))
    throw new Error('El manifiesto de lotes históricos no es válido.');
  return value.lotes;
}
