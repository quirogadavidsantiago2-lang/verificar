// Generado por scripts/sincronizar-reglas.mjs desde la misma validación de CI.
(function(global){
// Reglas puras compartidas por CI y el generador. No imprimen datos de personas.
const esObjeto = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const campos = ['n', 'd', 'c', 'h', 'l', 'f', 'i'];
const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function fechaCalendarioValida(year, month, day) {
  if (![year,month,day].every(Number.isInteger) || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  const dias = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  return day <= dias[month - 1];
}
function fechaISOValida(value, requireTime = false) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match || !fechaCalendarioValida(+match[1], +match[2], +match[3]) || (requireTime && !match[4])) return false;
  if (!match[4]) return true;
  if (+match[4] > 23 || +match[5] > 59 || +(match[6] || 0) > 59) return false;
  if (match[8] !== 'Z' && (+match[8].slice(1,3) > 23 || +match[8].slice(4,6) > 59)) return false;
  return Number.isFinite(Date.parse(value));
}
function fechaCursoValida(value) {
  if (fechaISOValida(value)) return true;
  if (typeof value !== 'string') return false;
  const match = /^(\d{1,2})(?: y (\d{1,2}))? de ([a-z]+)(?: de)? (\d{4})$/i.exec(value);
  if (!match) return false;
  const month = meses.indexOf(match[3].toLowerCase()) + 1, year = +match[4];
  return fechaCalendarioValida(year, month, +match[1]) && (!match[2] || (+match[2] > +match[1] && fechaCalendarioValida(year, month, +match[2])));
}
function nombrePersonaValido(value) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) return false;
  // An apostrophe inside a surname is part of the name, not a quoted phrase.
  const text = value.normalize('NFC').replace(/(?<=\p{L})['’](?=\p{L})/gu, '');
  return !/\s{2,}|["'`´«»“”„‟‘’‚‛&]|[\p{Cc}\p{Cf}]/u.test(text);
}
function validarRegistroNuevo(row) {
  const errors = [];
  if (!esObjeto(row)) return ['Cada registro debe ser un objeto.'];
  if (Object.keys(row).some(key => ![...campos,'r'].includes(key))) errors.push('El registro contiene campos no permitidos.');
  for (const key of campos) if (key !== 'h' && (typeof row[key] !== 'string' || !row[key].trim())) errors.push('Falta un campo obligatorio de texto.');
  if (typeof row.n === 'string' && !nombrePersonaValido(row.n))
    errors.push('El nombre no admite espacios repetidos, comillas, & ni caracteres de control; el apóstrofo se admite solo entre letras.');
  if (typeof row.d !== 'string' || !/^\*{3}\d{1,3}$/.test(row.d)) errors.push('El documento debe estar enmascarado con los últimos tres dígitos.');
  const hours = typeof row.h === 'number' ? row.h : typeof row.h === 'string' && /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(row.h) ? Number(row.h.replace(',', '.')) : NaN;
  if (!Number.isFinite(hours) || hours <= 0) errors.push('Las horas deben ser un número positivo.');
  if (!fechaCursoValida(row.f)) errors.push('La fecha del curso debe ser una fecha real ISO o D [y D] de mes de AAAA.');
  if ('r' in row && (typeof row.r !== 'string' || !/^Rgi\.[1-9]\d*$/.test(row.r))) errors.push('El Rgi debe tener el formato Rgi.1001 con un número positivo.');
  return errors;
}
function validarLoteNuevo(batch) {
  if (!esObjeto(batch) || !/^[A-Z0-9]{4}$/.test(batch.lote || '') || !esObjeto(batch.registros)) return ['El lote nuevo tiene un formato inválido.'];
  const errors = [];
  if (Object.keys(batch).some(key => !['lote','creado','registros'].includes(key))) errors.push('El lote nuevo contiene campos no permitidos.');
  if (!fechaISOValida(batch.creado, true)) errors.push('La creación debe ser una fecha ISO real con zona horaria.');
  const records = Object.entries(batch.registros);
  if (!records.length) errors.push('El lote nuevo debe contener personas.');
  let withRgi = 0;
  for (const [id,row] of records) {
    if (!/^[A-Z0-9]{4}$/.test(id)) errors.push('Un código de registro no tiene cuatro letras mayúsculas o números.');
    errors.push(...validarRegistroNuevo(row));
    if (esObjeto(row) && Object.hasOwn(row, 'r')) withRgi++;
  }
  if (withRgi && withRgi !== records.length) errors.push('Todos los registros del lote deben tener Rgi o ninguno debe tenerlo.');
  return [...new Set(errors)];
}
function motivoPublicoSeguro(value) {
  if (typeof value !== 'string') return false;
  const text = value.normalize('NFKC');
  return !/(?:\d[ .()-]*){6,}|[^\s@]+@[^\s@]+\.[^\s@]+|(?:https?:\/\/|www\.)|(?:github_pat_|ghp_)/i.test(text);
}
function validarAnulados(value, existeCodigo = () => true) {
  if (!esObjeto(value) || value.version !== 1 || !esObjeto(value.anulados) || Object.keys(value).length !== 2)
    return ['El índice de anulaciones debe ser {version:1,anulados:{}}.'];
  const errors = [];
  for (const [code,entry] of Object.entries(value.anulados)) {
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) || !existeCodigo(code)) errors.push('Una anulación no corresponde a un certificado existente.');
    if (!esObjeto(entry) || Object.keys(entry).length !== 2 || !Object.hasOwn(entry,'fecha') || !Object.hasOwn(entry,'motivo') ||
      !fechaISOValida(entry.fecha,true) || typeof entry.motivo !== 'string' || !entry.motivo.trim() || entry.motivo !== entry.motivo.trim() || entry.motivo.length > 500 || /[\p{Cc}\p{Cf}]/u.test(entry.motivo))
      errors.push('La anulación debe contener una fecha ISO real con zona y un motivo de 1 a 500 caracteres sin controles.');
    if (esObjeto(entry) && typeof entry.motivo === 'string' && !motivoPublicoSeguro(entry.motivo))
      errors.push('El motivo público no debe contener documentos, teléfonos, correos, enlaces ni credenciales. Usa un motivo administrativo general.');
  }
  return [...new Set(errors)];
}

global.EyfDataRules=Object.freeze({esObjeto,fechaCalendarioValida,fechaISOValida,fechaCursoValida,nombrePersonaValido,validarRegistroNuevo,validarLoteNuevo,motivoPublicoSeguro,validarAnulados});
})(globalThis);
