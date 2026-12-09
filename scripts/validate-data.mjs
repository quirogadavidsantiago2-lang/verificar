#!/usr/bin/env node
// Valida que cada data/*.json sea JSON válido y cumpla el formato de lote. Sin dependencias.
// Uso: node scripts/validate-data.mjs [carpeta]   (por defecto: data)
import { readdirSync, readFileSync, existsSync, statSync, lstatSync } from 'node:fs';
import { extname, basename } from 'node:path';
import { validarLoteNuevo, validarAnulados } from './reglas-datos.mjs';
import { cargarHistoricos, huellaJSON } from './lotes-historicos.mjs';
import { IDS_RETIRADOS } from './lotes-retirados.mjs';
import '../generador/registros-v2.js';

const DIR = (process.argv[2] || 'data').replace(/\/+$/, '');
const ID = /^[A-Z0-9]{4}$/;                      // lote y registro: 4 mayúsculas o números (igual que assets/app.js)
const MASCARA = /^\*{3}[0-9]{1,3}$/;             // "***123": solo los últimos 3 dígitos, nunca más
const ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const OBLIGATORIOS = { n: 'nombre', d: 'documento enmascarado', c: 'curso', h: 'horas', l: 'lugar', f: 'fecha', i: 'instructor' };
const OPCIONALES = { r: 'número Rgi' };
const errores = [], avisos = [];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const vacio = (v) => v === undefined || v === null || String(v).trim() === '';
const err = (archivo, msg) => errores.push({ archivo, msg });
const aviso = (archivo, msg) => avisos.push({ archivo, msg });
const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
let historicos = {};
try { historicos = cargarHistoricos(); } catch (_) { err('config/lotes-historicos.json', 'no se pudo comprobar el manifiesto de lotes históricos.'); }
const cacheLotes = new Map();
function existeCodigo(code) {
  const [lote,id] = code.split('-');
  if (!cacheLotes.has(lote)) {
    try {
      const legacy = `${DIR}/${lote}.json`, path = existsSync(legacy) ? legacy : `${DIR}/${lote}.indice.json`, info = lstatSync(path);
      if (!info.isFile() || info.isSymbolicLink()) return false;
      cacheLotes.set(lote, JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')));
    } catch (_) { return false; }
  }
  const batch = cacheLotes.get(lote);
  return isObj(batch) && batch.lote === lote && isObj(batch.registros) && Object.hasOwn(batch.registros,id);
}

if (!existsSync(DIR) || !statSync(DIR).isDirectory()) {
  err(DIR, `no existe la carpeta "${DIR}/".`);
} else {
  const rgis = new Map();
  const protegidos = new Map(), abiertos = new Set();
  const archivos = readdirSync(DIR).sort();
  if (!archivos.some((a) => extname(a) === '.json')) aviso(DIR, 'no hay ningún lote (*.json) todavía.');
  for (const nombre of archivos) {
    const ruta = `${DIR}/${nombre}`;
    if (extname(nombre) !== '.json') { if (!nombre.startsWith('.')) aviso(ruta, 'no es .json: el sitio lo ignora.'); continue; }
    const info = lstatSync(ruta);
    if (!info.isFile() || info.isSymbolicLink()) { err(ruta, 'debe ser un archivo regular, sin enlaces simbólicos.'); continue; }
    const protegido = /^([A-Z0-9]{4})\.(v2|indice)\.json$/.exec(nombre);
    const lote = protegido ? protegido[1] : basename(nombre, '.json');
    if (IDS_RETIRADOS.includes(lote)) err(ruta, 'este identificador de pruebas fue retirado y no puede reintroducirse.');
    if (nombre !== 'anulados.json' && !ID.test(lote)) err(ruta, `el nombre del archivo debe ser <LOTE>.json con 4 letras MAYÚSCULAS o números; con "${lote}" el sitio no podrá encontrarlo.`);
    const bytes = statSync(ruta).size;
    if (bytes > 1_000_000) aviso(ruta, `pesa ${(bytes / 1e6).toFixed(1)} MB y cada verificación descarga el lote completo; considera lotes más pequeños.`);

    let texto = readFileSync(ruta, 'utf8');
    if (texto.charCodeAt(0) === 0xFEFF) { texto = texto.slice(1); aviso(ruta, 'tiene BOM al inicio (se tolera, pero conviene quitarlo).'); }
    let d;
    try { d = JSON.parse(texto); }
    catch (e) {
      const m = /position (\d+)/.exec(e.message);
      let donde = '';
      if (m) { const pre = texto.slice(0, +m[1]).split('\n'); donde = ` (línea ${pre.length}, columna ${pre[pre.length - 1].length + 1})`; }
      err(ruta, `no es JSON válido${donde}.`);
      continue;
    }
    if (nombre === 'anulados.json') { for (const message of validarAnulados(d, existeCodigo)) err(ruta, message); continue; }
    if (protegido) {
      const pair = protegidos.get(lote) || {};
      pair[protegido[2]] = d; protegidos.set(lote,pair);
      if (!isObj(d) || d.lote !== lote) err(ruta, 'el identificador del lote cifrado no coincide con su archivo.');
      continue;
    }
    abiertos.add(lote);
    if (!isObj(d)) { err(ruta, 'la raíz debe ser un objeto {"lote":…,"creado":…,"registros":{…}}.'); continue; }
    if (historicos[lote]) {
      if (huellaJSON(d) !== historicos[lote].sha256) err(ruta, 'el contenido del lote histórico cambió; no se permite editarlo.');
    } else for (const message of validarLoteNuevo(d)) err(ruta, message);
    if (typeof d.lote !== 'string') err(ruta, 'falta "lote" (texto).');
    else if (d.lote !== lote) err(ruta, `"lote" vale "${d.lote}" pero el archivo se llama "${lote}.json"; deben coincidir.`);
    if (typeof d.creado !== 'string' || !ISO.test(d.creado) || Number.isNaN(Date.parse(d.creado))) err(ruta, '"creado" debe ser una fecha ISO 8601 (ej. 2026-12-02T15:30:00Z).');
    if (!isObj(d.registros)) { err(ruta, 'falta "registros" (objeto con un registro por clave YYYY).'); continue; }
    const claves = Object.keys(d.registros);
    if (claves.length === 0) aviso(ruta, '"registros" está vacío.');

    for (const k of claves) {
      const donde = `registro "${k}"`;
      if (!ID.test(k)) err(ruta, `${donde}: la clave debe tener 4 letras MAYÚSCULAS o números.`);
      const x = d.registros[k];
      if (!isObj(x)) { err(ruta, `${donde}: debe ser un objeto.`); continue; }
      for (const [campo, etiqueta] of Object.entries(OBLIGATORIOS)) {
        if (!(campo in x)) err(ruta, `${donde}: falta el campo "${campo}" (${etiqueta}).`);
        else if (campo === 'h' ? !(typeof x.h === 'number' || typeof x.h === 'string') || vacio(x.h) : typeof x[campo] !== 'string' || vacio(x[campo]))
          err(ruta, `${donde}: el campo "${campo}" (${etiqueta}) está vacío o no es ${campo === 'h' ? 'texto ni número' : 'texto'}.`);
      }
      // Nunca se imprime el valor de "d": los logs de Actions pueden ser públicos.
      if (typeof x.d === 'string' && x.d.trim() && !MASCARA.test(x.d.trim()))
        err(ruta, `${donde}: "d" no está enmascarado. Debe verse como "***123" (tres asteriscos + últimos dígitos, máximo 3). No subas el documento completo.`);
      if ('r' in x && (typeof x.r !== 'string' || vacio(x.r))) err(ruta, `${donde}: "r" (número Rgi) debe ser texto no vacío si existe.`);
      for (const campo of Object.keys(x)) if (!(campo in OBLIGATORIOS) && !(campo in OPCIONALES)) aviso(ruta, `${donde}: campo desconocido "${campo}" (el sitio no lo muestra).`);
      for (const campo of ['n', 'c', 'l', 'i']) if (typeof x[campo] === 'string' && /\d{7,}/.test(x[campo].replace(/[\s.,-]/g, '')))
        aviso(ruta, `${donde}: "${campo}" contiene 7 o más dígitos seguidos (¿un documento completo?).`);
      if (typeof x.r === 'string' && x.r.trim()) {
        const r = x.r.trim(), numero = /^rgi[\s.:-]*(\d+)$/i.exec(r);
        const clave = numero ? `Rgi.${BigInt(numero[1])}` : r.toUpperCase();
        const p = rgis.get(clave) || []; p.push(`${lote}-${k}`); rgis.set(clave, p);
      }
    }
  }
  for (const [lote,pair] of protegidos) {
    if (abiertos.has(lote)) err(DIR, 'un lote no puede tener simultáneamente archivos públicos antiguos y archivos v2.');
    for (const message of globalThis.EyfRecordsV2.validatePublic(pair.v2,pair.indice)) err(`${DIR}/${lote}.v2.json`,message);
    if (isObj(pair.indice) && isObj(pair.indice.registros)) for (const [id,row] of Object.entries(pair.indice.registros)) {
      if (!isObj(row) || typeof row.r !== 'string' || !/^Rgi\.[1-9]\d*$/.test(row.r)) continue;
      const key = 'Rgi.' + BigInt(row.r.slice(4)), list = rgis.get(key) || [];
      list.push(lote + '-' + id); rgis.set(key,list);
    }
  }
  for (const donde of rgis.values()) if (donde.length > 1) err(DIR, `un número de registro se repite en: ${donde.join(', ')}. Cada Rgi debe ser único.`);
}

const enCI = !!process.env.GITHUB_ACTIONS;
for (const a of avisos) console.log(enCI ? `::warning file=${a.archivo},title=Aviso en lote::${esc(a.msg)}` : `⚠ ${a.archivo}: ${a.msg}`);
for (const e of errores) console.log(enCI ? `::error file=${e.archivo},title=Lote inválido::${esc(e.msg)}` : `✖ ${e.archivo}: ${e.msg}`);
if (errores.length) {
  console.log(`\n✖ ${errores.length} error(es). Formato esperado de data/<LOTE>.json:`);
  console.log('  {"lote":"XXXX","creado":"2026-12-02T15:30:00Z","registros":{"YYYY":{"n":"Nombre","d":"***123","c":"Curso","h":"40","l":"Lugar","f":"2026-12-01","i":"Instructor","r":"Rgi.1001"}}}');
  process.exit(1);
}
console.log(`✔ data/ válido (${avisos.length} aviso(s)).`);
