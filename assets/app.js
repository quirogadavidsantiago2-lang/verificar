(() => {
  'use strict';
  // Escáner QR: librería jsQR, versión fija, con SRI. Se carga solo al pulsar "Escanear".
  const JSQR = { url: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', sri: 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx' };
  const CODIGO = /^([A-Z0-9]{4})-([A-Z0-9]{4})$/; // XXXX-XXXX (debe coincidir con scripts/validate-data.mjs)
  const $ = (id) => document.getElementById(id);
  const vistas = { inicio: $('v-inicio'), cargando: $('v-cargando'), valido: $('v-valido'), error: $('v-error') };
  const MSG = { // [tono, título, detalle]
    formato: ['aviso', 'El código no es válido', 'Debe tener 8 letras o números, como aparecen debajo del QR (por ejemplo, AB12-CD34). Revisa que esté completo.'],
    noencontrado: ['aviso', 'No encontramos este certificado', 'El código no aparece en nuestros registros. Revisa que esté completo y sin errores. Si es correcto y sigue sin aparecer, comunícate con E&F Grupo Empresarial para confirmarlo.'],
    offline: ['error', 'Sin conexión', 'No hay conexión a internet. Conéctate y vuelve a intentarlo; se reintenta solo al recuperar la señal.'],
    red: ['error', 'No pudimos consultar el certificado', 'Parece un problema de conexión. Revisa tu internet e inténtalo de nuevo.'],
    datos: ['error', 'No pudimos leer el registro', 'El archivo del lote tiene un problema. Inténtalo más tarde o avisa a E&F Grupo Empresarial.']
  };

  let ticket = 0, solicitudCamara = 0, ultimoCodigo = '', ultimoTipo = '', flujo = null, escaneando = false, ultimoQR = '', t0 = 0;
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
  function setURL(codigo, push) {
    const u = new URL(location.href);
    codigo ? u.searchParams.set('c', codigo) : u.searchParams.delete('c');
    history[push ? 'pushState' : 'replaceState'](null, '', u);
  }
  function error(tipo, codigo) {
    const [tono, titulo, detalle] = MSG[tipo];
    ultimoTipo = tipo;
    vistas.error.dataset.tono = tono;
    $('e-icono').setAttribute('href', tono === 'aviso' ? '#i-aviso' : '#i-error');
    $('e-titulo').textContent = titulo;
    $('e-detalle').textContent = detalle;
    $('e-codigo').textContent = codigo || '';
    $('e-codigo').hidden = !codigo;
    $('btn-reintentar').hidden = tono !== 'error' || tipo === 'datos';
    mostrar('error');
  }
  function valido(codigo, x) {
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
    const ahora = new Date();
    $('v-fecha').dateTime = ahora.toISOString();
    $('v-fecha').textContent = new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeStyle: 'short' }).format(ahora);
    mostrar('valido');
  }
  async function consultar(codigo) {
    const yo = ++ticket;
    ultimoCodigo = codigo;
    const [, lote, reg] = CODIGO.exec(codigo);
    mostrar('cargando');
    let r;
    try { r = await fetch('data/' + lote + '.json', { cache: 'no-store' }); }
    catch (e) { return yo === ticket && error(navigator.onLine === false ? 'offline' : 'red', codigo); }
    if (yo !== ticket) return;
    if (r.status === 404) return error('noencontrado', codigo); // mismo mensaje si falta el lote o el registro
    if (!r.ok) return error('red', codigo);
    let d;
    try { d = await r.json(); } catch (e) { return yo === ticket && error('datos', codigo); }
    if (yo !== ticket) return;
    const regs = d && d.registros;
    if (!regs || typeof regs !== 'object') return error('datos', codigo);
    const x = Object.prototype.hasOwnProperty.call(regs, reg) ? regs[reg] : null;
    if (!x || typeof x !== 'object') return error('noencontrado', codigo);
    // Pages también puede servir datos de un commit cuya Action falle: no mostrar un documento sin máscara.
    if (d.lote !== lote || Array.isArray(regs) || Array.isArray(x) ||
        typeof x.d !== 'string' || !/^\*{3}[0-9]{1,3}$/.test(x.d)) return error('datos', codigo);
    valido(codigo, x);
  }

  // ---- Escáner ----
  function cargarJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((ok, fallo) => {
      const s = document.createElement('script');
      s.src = JSQR.url; s.integrity = JSQR.sri; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = fallo;
      document.head.appendChild(s);
    });
  }
  function aviso(t) { $('aviso').textContent = t; $('aviso').hidden = !t; }
  async function abrirEscaner() {
    const solicitud = ++solicitudCamara;
    aviso('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      return aviso('Este navegador no permite usar la cámara aquí. Ábrelo en Chrome o Safari, o escribe el código.');
    $('btn-escanear').disabled = true;
    try { await cargarJsQR(); }
    catch (e) { if (solicitud !== solicitudCamara) return; $('btn-escanear').disabled = false; return aviso('No se pudo cargar el escáner. Revisa tu conexión o escribe el código.'); }
    if (solicitud !== solicitudCamara) return;
    if (document.hidden) return cerrarEscaner();
    let nuevoFlujo;
    try { nuevoFlujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
    catch (e) {
      if (solicitud !== solicitudCamara) return;
      $('btn-escanear').disabled = false;
      return aviso(e.name === 'NotAllowedError' ? 'No hay permiso para usar la cámara. Actívalo en el navegador o escribe el código.'
        : e.name === 'NotFoundError' ? 'No se encontró una cámara en este dispositivo. Escribe el código.'
        : 'No se pudo abrir la cámara. Escribe el código.');
    }
    if (solicitud !== solicitudCamara || document.hidden) {
      nuevoFlujo.getTracks().forEach((p) => p.stop());
      if (solicitud === solicitudCamara) cerrarEscaner();
      return;
    }
    flujo = nuevoFlujo;
    const v = $('video');
    v.srcObject = flujo;
    await v.play().catch(() => {});
    if (solicitud !== solicitudCamara) return;
    $('escaner-msg').textContent = 'Apunta la cámara al código QR.';
    $('escaner').hidden = false; $('btn-escanear').hidden = true; $('btn-escanear').disabled = false;
    escaneando = true; ultimoQR = ''; t0 = 0;
    requestAnimationFrame((t) => ciclo(t, solicitud));
  }
  function cerrarEscaner() {
    solicitudCamara++;
    escaneando = false;
    if (flujo) flujo.getTracks().forEach((p) => p.stop());
    flujo = null; $('video').srcObject = null;
    $('escaner').hidden = true; $('btn-escanear').hidden = false; $('btn-escanear').disabled = false;
  }
  function ciclo(t, solicitud) {
    if (!escaneando || solicitud !== solicitudCamara) return;
    const v = $('video');
    if (t - t0 > 120 && v.videoWidth) {
      t0 = t;
      const k = Math.min(1, 640 / v.videoWidth), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
      if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
      ctx.drawImage(v, 0, 0, w, h);
      const q = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (q && q.data && q.data !== ultimoQR) {
        ultimoQR = q.data;
        const c = extraer(q.data);
        if (c) { cerrarEscaner(); setURL(c, true); return consultar(c); }
        $('escaner-msg').textContent = 'Ese QR no es de un certificado de E&F. Prueba con otro.';
      }
    }
    requestAnimationFrame((siguiente) => ciclo(siguiente, solicitud));
  }

  // ---- Eventos ----
  $('btn-escanear').onclick = abrirEscaner;
  $('btn-cancelar').onclick = cerrarEscaner;
  $('form-codigo').onsubmit = (e) => {
    e.preventDefault();
    const c = extraer($('codigo').value);
    $('aviso-codigo').textContent = c ? '' : 'Escribe los 8 caracteres que aparecen debajo del QR.';
    $('aviso-codigo').hidden = !!c;
    if (!c) return;
    cerrarEscaner(); setURL(c, true); consultar(c);
  };
  const otro = () => { ticket++; cerrarEscaner(); setURL(null, true); $('codigo').value = ''; $('aviso-codigo').hidden = true; aviso(''); mostrar('inicio'); };
  $('btn-otro').onclick = otro;
  $('btn-otro2').onclick = otro;
  $('btn-reintentar').onclick = () => consultar(ultimoCodigo);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cerrarEscaner(); });
  window.addEventListener('pagehide', cerrarEscaner);
  window.addEventListener('popstate', arrancar);
  window.addEventListener('online', () => { if (!vistas.error.hidden && ultimoTipo === 'offline') consultar(ultimoCodigo); });

  function arrancar() {
    ticket++; // invalida consultas pendientes también al volver al inicio o a un código inválido
    cerrarEscaner();
    const p = new URLSearchParams(location.search).get('c');
    if (p === null) return mostrar('inicio');
    const c = extraer(p);
    c ? consultar(c) : error('formato', '');
  }
  arrancar();
})();
