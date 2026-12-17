(() => {
  'use strict';
  // jsQR 1.4.0 se distribuye localmente; no se envían códigos ni imágenes a terceros.
  const JSQR = 'vendor/jsQR.js';
  const CODIGO = /^([A-Z0-9]{4})-([A-Z0-9]{4})$/; // XXXX-XXXX (debe coincidir con scripts/validate-data.mjs)
  const $ = (id) => document.getElementById(id);
  const vistas = { inicio: $('v-inicio'), cargando: $('v-cargando'), valido: $('v-valido'), error: $('v-error') };
  const MSG = { // [tono, título, detalle]
    formato: ['aviso', 'El código no es válido', 'Debe tener 8 letras o números, como aparecen debajo del QR (por ejemplo, AB12-CD34). Revisa que esté completo.'],
    noencontrado: ['aviso', 'No encontramos este certificado', 'El código no aparece en nuestros registros. Revisa que esté completo y sin errores. Si es correcto y sigue sin aparecer, comunícate con E&F Grupo Empresarial para confirmarlo.'],
    offline: ['error', 'Sin conexión', 'No hay conexión a internet. Conéctate y vuelve a intentarlo; se reintenta solo al recuperar la señal.'],
    red: ['error', 'No pudimos consultar el certificado', 'Parece un problema de conexión. Revisa tu internet e inténtalo de nuevo.'],
    tiempo: ['error', 'La consulta está tardando demasiado', 'No pudimos completar la comprobación en 15 segundos. Revisa tu conexión y pulsa Reintentar. Todavía no se ha confirmado la validez del certificado.'],
    datos: ['error', 'No pudimos leer el registro', 'El archivo del lote tiene un problema. Inténtalo más tarde o avisa a E&F Grupo Empresarial.'],
    clave: ['aviso', 'No pudimos abrir el certificado protegido', 'Usa el enlace completo de su código QR. La clave falta, es incorrecta o el registro protegido está dañado.'],
    enlace: ['aviso', 'Necesitas el enlace completo', 'Este certificado protege los datos de su titular. Escanea el QR original o pega su enlace completo. El código impreso por sí solo no permite consultarlo.'],
    anulaciones: ['error', 'No pudimos comprobar el estado del certificado', 'El registro de anulaciones no está disponible o tiene un problema. No podemos confirmar la validez del certificado. Vuelve a intentarlo más tarde.'],
    anulado: ['aviso', 'Certificado anulado', 'Este certificado fue anulado por E&F Grupo Empresarial y no debe aceptarse como válido.'],
    test: ['aviso', 'Certificado de prueba — sin validez', 'El lote TEST está reservado para pruebas. Este código no acredita una formación ni debe aceptarse como certificado válido.']
  };

  let ticket = 0, peticion = null, solicitudCamara = 0, ultimoCodigo = '', ultimoTipo = '', ultimoErrorRed = false, flujo = null, escaneando = false, ultimoQR = '', t0 = 0, cancelarCargaQR = null, liberarCamara = null;
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });

  function mostrar(nombre) {
    const perdido = Object.values(vistas).some((v) => !v.hidden && v.contains(document.activeElement));
    for (const k in vistas) vistas[k].hidden = k !== nombre;
    const h = vistas[nombre].querySelector('h2');
    document.title = h.textContent + ' · E&F Grupo Empresarial';
    $('anuncio').textContent = h.textContent;
    if (perdido) h.focus(); // si el botón pulsado desaparece, el foco pasa al título nuevo
  }
  // Normaliza a XXXX-XXXX: mayúsculas, con o sin guion o espacios.
  function normalizar(t) {
    const p = String(t).toUpperCase().replace(/[\u2010-\u2015\u2212\s-]/g, '');
    return /^[A-Z0-9]{8}$/.test(p) ? p.slice(0, 4) + '-' + p.slice(4) : null;
  }
  // Acepta el código escrito o una URL con ?c=. Solo se usa el código; nunca se navega a la URL leída.
  function extraer(texto) {
    const directo = normalizar(texto);
    if (directo) return directo;
    try { return normalizar(new URL(String(texto).trim(), location.href).searchParams.get('c') || ''); }
    catch (e) { return null; }
  }
  function fragmentoDeClave(texto) {
    if (normalizar(texto)) return '';
    try { const params = new URLSearchParams(new URL(String(texto).trim(), location.href).hash.slice(1)); return params.has('k') ? '#k=' + encodeURIComponent(params.getAll('k').length === 1 ? params.get('k') : 'invalid') : ''; }
    catch (_) { return ''; }
  }
  function setURL(codigo, push, fragmento = '') {
    const u = new URL(location.href);
    codigo ? u.searchParams.set('c', codigo) : u.searchParams.delete('c');
    u.hash = fragmento;
    history[push ? 'pushState' : 'replaceState'](null, '', u);
  }
  function error(tipo, codigo, falloRed = false) {
    const [tono, titulo, detalle] = MSG[tipo];
    ultimoTipo = tipo;
    ultimoErrorRed = tipo === 'offline' || falloRed;
    vistas.error.dataset.tono = tono;
    $('e-icono').setAttribute('href', tono === 'aviso' ? '#i-aviso' : '#i-error');
    $('e-titulo').textContent = titulo;
    $('e-detalle').textContent = detalle;
    $('e-codigo').textContent = codigo || '';
    $('e-codigo').hidden = !codigo;
    $('btn-reintentar').hidden = tono !== 'error' || tipo === 'datos';
    mostrar('error');
  }
  function valido(codigo, x, fechaServidor) {
    const txt = (v) => (v === undefined || v === null || String(v).trim() === '') ? '—' : String(v).trim();
    $('v-nombre').textContent = txt(x.n);
    document.querySelectorAll('#v-valido [data-campo]').forEach((fila) => {
      const k = fila.dataset.campo;
      let v = txt(x[k]);
      if (k === 'h' && /^\d+([.,]\d+)?$/.test(v)) v += v === '1' ? ' hora' : ' horas';
      if (k === 'r') fila.hidden = v === '—';
      fila.querySelector('dd').textContent = v; // textContent: los datos nunca se interpretan como HTML
    });
    $('v-codigo').textContent = codigo;
    const demo = codigo.startsWith('DEMO-');
    $('v-demo').hidden = !demo; vistas.valido.dataset.tono = demo ? 'aviso' : 'ok';
    $('v-titulo').textContent = demo ? 'Certificado de demostración' : 'Certificado válido';
    $('v-origen').textContent = demo ? 'Registro de ejemplo, sin valor de acreditación.' : 'Registrado en E&F Grupo Empresarial.';
    $('v-icono').setAttribute('href', demo ? '#i-aviso' : '#i-ok');
    const ahora = fechaServidor || new Date();
    $('v-consulta').textContent = fechaServidor ? 'Consultado el ' : 'Consulta con hora de este equipo: ';
    $('v-fecha').dateTime = ahora.toISOString();
    $('v-fecha').textContent = new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeStyle: 'short' }).format(ahora);
    mostrar('valido');
  }
  function invalidarConsulta() { ticket++; if (peticion) peticion.abort(); peticion = null; }
  function objeto(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function fechaISO(value) {
    if (typeof value !== 'string') return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!m) return false;
    const [year, month, day, hour, minute, second] = m.slice(1,7).map(Number), leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month-1] && hour < 24 && minute < 60 && (!m[6] || second < 60) && (m[8] === 'Z' || Number(m[8].slice(1,3)) < 24 && Number(m[8].slice(4,6)) < 60) && Number.isFinite(Date.parse(value));
  }
  function validarAnulados(value) {
    if (!objeto(value) || value.version !== 1 || Object.keys(value).length !== 2 || !objeto(value.anulados)) throw new Error('Estado incompatible.');
    for (const [code, entry] of Object.entries(value.anulados)) {
      if (!CODIGO.test(code) || !objeto(entry) || Object.keys(entry).length !== 2 || !fechaISO(entry.fecha) || typeof entry.motivo !== 'string' || !entry.motivo.trim() || entry.motivo !== entry.motivo.trim() || entry.motivo.length > 500 || /[\p{Cc}\p{Cf}]/u.test(entry.motivo)) throw new Error('Anulación incompatible.');
    }
    return value.anulados;
  }
  function fechaRespuesta(...responses) {
    for (const response of responses) {
      const header = response.headers.get('Date'), value = header ? new Date(header) : null;
      if (value && Number.isFinite(value.getTime())) return value;
    }
    return null;
  }
  function bytes64(text, length, max = 65552) {
    if (typeof text !== 'string' || !text || text.length > Math.ceil(max / 3) * 4 || text.length % 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) throw new Error('Cifrado incompatible.');
    const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
    if ((length !== null && bytes.length !== length) || bytes.length > max) throw new Error('Cifrado incompatible.');
    return bytes;
  }
  async function abrirProtegido(entry, codigo, clave) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(clave) || !objeto(entry) || Object.keys(entry).length !== 2 || !window.crypto || !crypto.subtle) throw new Error('Enlace protegido incompatible.');
    const raw = bytes64(clave.replace(/-/g, '+').replace(/_/g, '/') + '=', 32), iv = bytes64(entry.iv, 12), data = bytes64(entry.data, null);
    if (data.length < 16) throw new Error('Cifrado incompleto.');
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('E&F certificado v2|' + codigo) }, key, data);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
  }
  function registroSeguro(x) {
    return objeto(x) && ['n','c','l','f','i'].every(k => typeof x[k] === 'string' && x[k].trim()) &&
      (typeof x.h === 'string' && x.h.trim() || typeof x.h === 'number' && Number.isFinite(x.h)) &&
      typeof x.d === 'string' && /^\*{3}[0-9]{1,3}$/.test(x.d) && (!('r' in x) || typeof x.r === 'string' && x.r.trim());
  }
  async function consultar(codigo) {
    invalidarConsulta(); const yo = ticket, controller = new AbortController(); peticion = controller;
    let deadline;
    const clearDeadline = () => { if (deadline !== undefined) { clearTimeout(deadline); deadline = undefined; } };
    controller.signal.addEventListener('abort', clearDeadline, { once: true });
    try {
    ultimoCodigo = codigo;
    const [, lote, reg] = CODIGO.exec(codigo);
    mostrar('cargando');
    if (lote === 'TEST') return error('test', codigo);
    const fragment = new URLSearchParams(location.hash.slice(1)), protegido = fragment.has('k'), clave = fragment.get('k');
    if (protegido && (fragment.getAll('k').length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(clave))) return error('clave', codigo);
    // Un único límite incluye lote, descifrado y estado de anulaciones. Al vencer,
    // invalida la consulta para que una respuesta tardía no cambie el resultado.
    deadline = setTimeout(() => {
      if (yo !== ticket) return;
      invalidarConsulta(); error('tiempo', codigo);
    }, 15000);
    const fetchOptions = { cache: 'no-store', signal: controller.signal, referrerPolicy: 'no-referrer', credentials: 'omit', redirect: 'error' };
    // Las dos lecturas son independientes. El resultado siempre se asienta para
    // evitar rechazos sin manejar si el lote falla primero o cambia la vista.
    const estadoPendiente = (async () => {
      let response;
      try { response = await fetch('data/anulados.json', fetchOptions); }
      catch (_) { return { ok: false, red: true }; }
      try {
        if (!response.ok) throw new Error('Estado no disponible.');
        return { ok: true, response, anulados: validarAnulados(await response.json()) };
      } catch (_) { return { ok: false }; }
    })();
    let r;
    try { r = await fetch('data/' + lote + (protegido ? '.v2.json' : '.json'), fetchOptions); }
    catch (e) { return yo === ticket && error(navigator.onLine === false ? 'offline' : 'red', codigo); }
    if (yo !== ticket) return;
    if (r.status === 404 && !protegido) {
      // El índice es pequeño y no contiene datos personales. Un código v2 sin su
      // enlace completo necesita el QR, no debe declararse inexistente o válido.
      try {
        const indexResponse=await fetch('data/'+lote+'.indice.json',fetchOptions);
        if(yo!==ticket)return;
        if(indexResponse.status===404)return error('noencontrado',codigo);
        if(!indexResponse.ok)return error('red',codigo);
        let index;try{index=await indexResponse.json();}catch(_){return yo===ticket&&error('datos',codigo);}if(yo!==ticket)return;
        if(!objeto(index)||index.v!==2||index.lote!==lote||Object.keys(index).length!==3||!objeto(index.registros))return error('datos',codigo);
        const row=Object.hasOwn(index.registros,reg)?index.registros[reg]:null;
        if(row===null)return error('noencontrado',codigo);
        if(!objeto(row)||Object.keys(row).some(key=>key!=='r')||('r'in row&&(typeof row.r!=='string'||!/^Rgi\.[1-9]\d*$/.test(row.r))))return error('datos',codigo);
        return error('enlace',codigo);
      }catch(_){return yo===ticket&&error(navigator.onLine===false?'offline':'red',codigo);}
    }
    if (r.status === 404) return error('noencontrado', codigo); // mismo mensaje si falta el lote o el registro
    if (!r.ok) return error('red', codigo);
    let d;
    try { d = await r.json(); } catch (e) { return yo === ticket && error('datos', codigo); }
    if (yo !== ticket) return;
    const regs = d && d.registros;
    if (!objeto(regs) || d.lote !== lote || protegido && (d.v !== 2 || !fechaISO(d.creado) || Object.keys(d).length !== 4)) return error('datos', codigo);
    let x = Object.prototype.hasOwnProperty.call(regs, reg) ? regs[reg] : null;
    if (!objeto(x)) return error('noencontrado', codigo);
    if (protegido) { try { x = await abrirProtegido(x, codigo, clave); } catch (_) { return yo === ticket && error('clave', codigo); } }
    if (yo !== ticket) return;
    // Pages también puede servir datos de un commit cuya Action falle: no mostrar un documento sin máscara.
    if (!registroSeguro(x)) return error('datos', codigo);
    const comprobacion = await estadoPendiente;
    if (yo !== ticket) return;
    if (!comprobacion.ok) return error(comprobacion.red && navigator.onLine === false ? 'offline' : 'anulaciones', codigo, !!comprobacion.red);
    const { response: estado, anulados } = comprobacion;
    if (Object.prototype.hasOwnProperty.call(anulados, codigo)) {
      error('anulado', codigo);
      $('e-detalle').textContent = 'Este certificado fue anulado el ' + anulados[codigo].fecha + '. Motivo: ' + anulados[codigo].motivo.trim() + '. No debe aceptarse como válido.';
      return;
    }
    valido(codigo, x, fechaRespuesta(estado, r));
    } finally {
      clearDeadline(); controller.signal.removeEventListener('abort', clearDeadline);
      controller.abort(); // cancela la lectura paralela si el lote terminó con error
      if (peticion === controller) peticion = null;
    }
  }

  // ---- Escáner ----
  let cargasQR = 0;
  function cargarJsQR() {
    if (typeof window.jsQR === 'function') return Promise.resolve();
    return new Promise((ok, fallo) => {
      const s = document.createElement('script'); let terminado = false;
      const finalizar = (e) => {
        if (terminado) return;
        terminado = true; clearTimeout(plazo); s.onload = s.onerror = null;
        if (e) s.remove();
        if (cancelarCargaQR === cancelar) cancelarCargaQR = null;
        e ? fallo(e) : ok();
      };
      const cancelar = () => finalizar(new DOMException('Carga cancelada.', 'AbortError'));
      const plazo = setTimeout(() => finalizar(new DOMException('El escáner no respondió.', 'TimeoutError')), 10000);
      cancelarCargaQR = cancelar;
      s.src = JSQR + (cargasQR++ ? '?reintento=' + cargasQR : '');
      s.onload = () => finalizar(typeof window.jsQR === 'function' ? null : new Error('Decodificador no disponible.'));
      s.onerror = () => finalizar(new Error('No se pudo cargar el decodificador.'));
      document.head.appendChild(s);
    });
  }
  function aviso(t) { $('aviso').textContent = t; $('aviso').hidden = !t; }
  function falloCamara(solicitud) {
    if (solicitud !== solicitudCamara) return;
    cerrarEscaner();
    aviso('La cámara se interrumpió. Vuelve a intentarlo o pega el enlace completo del certificado.');
    $('btn-escanear').focus();
  }
  async function abrirEscaner() {
    const solicitud = ++solicitudCamara;
    aviso('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      return aviso('Este navegador no permite usar la cámara aquí. Puedes pegar el enlace completo del certificado en el formulario.');
    $('btn-escanear').disabled = true;
    try { await cargarJsQR(); }
    catch (e) { if (solicitud !== solicitudCamara) return; $('btn-escanear').disabled = false; return aviso('No se pudo cargar el escáner. Revisa tu conexión o pega el enlace completo del certificado.'); }
    if (solicitud !== solicitudCamara) return;
    if (document.hidden) return cerrarEscaner();
    let nuevoFlujo;
    try { nuevoFlujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
    catch (e) {
      if (solicitud !== solicitudCamara) return;
      $('btn-escanear').disabled = false;
      return aviso(e.name === 'NotAllowedError' ? 'No hay permiso para usar la cámara. Actívalo en el navegador o pega el enlace completo del certificado.'
        : e.name === 'NotFoundError' ? 'No se encontró una cámara en este dispositivo. Pega el enlace completo del certificado.'
        : 'No se pudo abrir la cámara. Pega el enlace completo del certificado.');
    }
    if (solicitud !== solicitudCamara || document.hidden) {
      nuevoFlujo.getTracks().forEach((p) => p.stop());
      if (solicitud === solicitudCamara) cerrarEscaner();
      return;
    }
    flujo = nuevoFlujo;
    const v = $('video');
    const pistas = nuevoFlujo.getTracks(), interrumpida = () => falloCamara(solicitud);
    for (const pista of pistas) pista.addEventListener('ended', interrumpida);
    v.addEventListener('error', interrumpida);
    liberarCamara = () => { for (const pista of pistas) pista.removeEventListener('ended', interrumpida); v.removeEventListener('error', interrumpida); };
    if (pistas.some(pista => pista.readyState === 'ended')) return falloCamara(solicitud);
    let videoDeadline;
    try {
      v.srcObject = flujo;
      // El permiso ya se concedió. No dejes la cámara encendida indefinidamente
      // si el navegador nunca termina de iniciar la reproducción del vídeo.
      await Promise.race([
        v.play(),
        new Promise((_, reject) => { videoDeadline = setTimeout(() => reject(new DOMException('El vídeo no comenzó.', 'TimeoutError')), 10000); })
      ]);
    }
    catch (_) {
      if (solicitud === solicitudCamara) {
        cerrarEscaner();
        aviso('No se pudo mostrar la cámara. Vuelve a intentarlo o pega el enlace completo del certificado.');
        $('btn-escanear').focus();
      } else nuevoFlujo.getTracks().forEach((p) => p.stop());
      return;
    } finally { clearTimeout(videoDeadline); }
    if (solicitud !== solicitudCamara) return;
    $('escaner-msg').textContent = 'Apunta la cámara al código QR.';
    $('escaner').hidden = false; $('btn-escanear').hidden = true; $('btn-escanear').disabled = false;
    escaneando = true; ultimoQR = ''; t0 = 0;
    requestAnimationFrame((t) => ciclo(t, solicitud));
  }
  function cerrarEscaner() {
    solicitudCamara++;
    escaneando = false;
    if (cancelarCargaQR) cancelarCargaQR();
    if (liberarCamara) { liberarCamara(); liberarCamara = null; }
    if (flujo) flujo.getTracks().forEach((p) => p.stop());
    flujo = null; $('video').srcObject = null;
    $('escaner').hidden = true; $('btn-escanear').hidden = false; $('btn-escanear').disabled = false;
  }
  function ciclo(t, solicitud) {
    if (!escaneando || solicitud !== solicitudCamara) return;
    const v = $('video');
    try {
    if (t - t0 > 120 && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
      t0 = t;
      const k = Math.min(1, 640 / v.videoWidth), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
      if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
      ctx.drawImage(v, 0, 0, w, h);
      const q = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (q && q.data && q.data !== ultimoQR) {
        ultimoQR = q.data;
        const c = extraer(q.data);
        if (c) { cerrarEscaner(); setURL(c, true, fragmentoDeClave(q.data)); return consultar(c); }
        $('escaner-msg').textContent = 'Ese QR no es de un certificado de E&F. Prueba con otro.';
      }
    }
    } catch (_) { return falloCamara(solicitud); }
    requestAnimationFrame((siguiente) => ciclo(siguiente, solicitud));
  }

  // ---- Eventos ----
  $('btn-escanear').onclick = abrirEscaner;
  $('btn-cancelar').onclick = cerrarEscaner;
  $('form-codigo').onsubmit = (e) => {
    e.preventDefault();
    const c = extraer($('codigo').value);
    $('aviso-codigo').textContent = c ? '' : 'Pega el enlace completo del QR o escribe un código como AB12-CD34.';
    $('aviso-codigo').hidden = !!c;
    $('codigo').setAttribute('aria-invalid',c?'false':'true');
    if (!c) { $('codigo').focus();return; }
    const fragmento = fragmentoDeClave($('codigo').value); $('codigo').value = c;
    cerrarEscaner(); setURL(c, true, fragmento); consultar(c);
  };
  $('codigo').addEventListener('input',()=>{$('codigo').removeAttribute('aria-invalid');$('aviso-codigo').hidden=true;});
  const otro = () => { invalidarConsulta(); cerrarEscaner(); setURL(null, true); $('codigo').value = ''; $('codigo').removeAttribute('aria-invalid');$('aviso-codigo').hidden = true; aviso(''); mostrar('inicio'); };
  $('btn-otro').onclick = otro;
  $('btn-otro2').onclick = otro;
  $('btn-reintentar').onclick = () => consultar(ultimoCodigo);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cerrarEscaner(); });
  window.addEventListener('pagehide', () => { invalidarConsulta(); cerrarEscaner(); });
  window.addEventListener('pageshow', event => { if (event.persisted) arrancar(); });
  window.addEventListener('popstate', arrancar);
  window.addEventListener('online', () => { if (!vistas.error.hidden && ultimoErrorRed) consultar(ultimoCodigo); });

  function arrancar() {
    invalidarConsulta(); // aborta consultas pendientes también al volver al inicio o a un código inválido
    cerrarEscaner();
    const p = new URLSearchParams(location.search).get('c');
    if (p === null) return mostrar('inicio');
    const c = extraer(p);
    c ? consultar(c) : error('formato', '');
  }
  arrancar();
})();
