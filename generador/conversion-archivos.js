/* Conversión local de copias de la biblioteca. No modifica el archivo original. */
(function (global) {
  'use strict';
  const vendor = new URL('../vendor/', document.currentScript.src);
  const scripts = new Map();
  function script(name) {
    if (!scripts.has(name)) scripts.set(name, new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = new URL(name, vendor).href;
      tag.onload = resolve;
      tag.onerror = () => { scripts.delete(name); tag.remove(); reject(Error('No se pudo cargar el conversor. Actualiza la página.')); };
      document.head.append(tag);
    }));
    return scripts.get(name);
  }
  let pdfModule;
  async function pdfjs() {
    if (!pdfModule) pdfModule = import(new URL('pdfjs.min.js', vendor).href).then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs.worker.min.js', vendor).href;
      return lib;
    }).catch(error => { pdfModule = null; throw error; });
    return pdfModule;
  }
  async function zip() { if (!global.JSZip) await script('jszip.min.js'); }
  async function toPDF(blob) {
    await zip();
    if (!global.EyfPdfEF || !global.PDFLib) throw Error('El exportador PDF no está disponible. Actualiza el generador.');
    return new Blob([await global.EyfPdfEF.convert(blob)], {type:'application/pdf'});
  }
  async function toPowerPoint(blob, progress = () => {}) {
    await zip();
    if (!global.PptxGenJS) await script('pptxgen.min.js');
    const lib = await pdfjs(), loading = lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())});
    let pdf;
    try {
      pdf = await loading.promise;
      if (!pdf.numPages || pdf.numPages > 1000) throw Error('Divide el PDF en archivos de hasta 1000 páginas.');
      const ppt = new global.PptxGenJS();
      const first = await pdf.getPage(1), base = first.getViewport({scale:1});
      const width = base.width / 72, height = base.height / 72;
      if (!(width > 0 && height > 0 && width <= 56 && height <= 56)) throw Error('El tamaño del PDF no es compatible con PowerPoint.');
      ppt.defineLayout({name:'CERTIFICADOS', width, height}); ppt.layout = 'CERTIFICADOS';
      for (let n = 1; n <= pdf.numPages; n++) {
        progress(n, pdf.numPages);
        const page = n === 1 ? first : await pdf.getPage(n), original = page.getViewport({scale:1});
        const scale = Math.min(2.5, 2200 / Math.max(original.width, original.height));
        const viewport = page.getViewport({scale}), canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        try {
          await page.render({canvasContext:canvas.getContext('2d'), viewport, background:'rgb(255,255,255)'}).promise;
          const slide = ppt.addSlide(), ratio = Math.min(width / original.width, height / original.height);
          const w = original.width * ratio, h = original.height * ratio;
          slide.addImage({data:canvas.toDataURL('image/jpeg', 0.95), x:(width-w)/2, y:(height-h)/2, w, h});
        } finally { canvas.width = 0; canvas.height = 0; page.cleanup(); }
      }
      const output = await ppt.write({outputType:'blob', compression:true});
      return new Blob([output], {type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
    } finally { await loading.destroy(); }
  }
  global.EyfFileConversion = Object.freeze({toPDF, toPowerPoint});
})(window);
