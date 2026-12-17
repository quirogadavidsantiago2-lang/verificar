import JSZip from 'jszip';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { posix } from 'node:path';

function decodePNG(bytes) {
  try { const png = PNG.sync.read(bytes); return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data || null; }
  catch { return null; }
}

export async function pptxQRCodes(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const codes = [];
  for (const name of Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))) {
    const xml = await zip.file(name).async('string');
    const relsName = name.replace('/slides/', '/slides/_rels/') + '.rels';
    const rels = await zip.file(relsName).async('string');
    const targets = new Map();
    for (const rel of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /\bId="([^"]+)"/.exec(rel[0])?.[1], target = /\bTarget="([^"]+)"/.exec(rel[0])?.[1];
      if (id && target) targets.set(id, posix.normalize(posix.join(posix.dirname(name), target)));
    }
    const decoded = [];
    for (const embedded of xml.matchAll(/\br:embed="([^"]+)"/g)) {
      const target = targets.get(embedded[1]);
      if (!target || !target.endsWith('.png') || !zip.file(target)) continue;
      const value = decodePNG(await zip.file(target).async('nodebuffer'));
      if (value) decoded.push(value);
    }
    codes.push({ slide: name, xml, decoded });
  }
  return codes;
}

export async function pdfQRCodes(bytes) {
  const doc = await PDFDocument.load(bytes);
  const decoded = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || String(object.dict.get(PDFName.of('Subtype'))) !== '/Image') continue;
    const width = Number(object.dict.get(PDFName.of('Width'))), height = Number(object.dict.get(PDFName.of('Height')));
    if (width < 100 || height < 100 || width > 2048 || height > 2048) continue;
    let raw; try { raw = decodePDFRawStream(object).decode(); } catch { continue; }
    const channels = raw.length / (width * height);
    if (![1, 3, 4].includes(channels)) continue;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = raw[i * channels];
      rgba[i * 4 + 1] = raw[i * channels + (channels === 1 ? 0 : 1)];
      rgba[i * 4 + 2] = raw[i * channels + (channels === 1 ? 0 : 2)];
      rgba[i * 4 + 3] = 255;
    }
    const qr = jsQR(rgba, width, height);
    if (qr) decoded.push(qr.data);
  }
  return { pages: doc.getPageCount(), decoded };
}

export async function pdfText(bytes){
  const document=await PDFDocument.load(bytes),text=[];
  for(const [,object]of document.context.enumerateIndirectObjects()){
    if(!(object instanceof PDFRawStream)||String(object.dict.get(PDFName.of('Subtype')))==='/Image')continue;
    let raw;try{raw=Buffer.from(decodePDFRawStream(object).decode()).toString('latin1');}catch{continue;}
    for(const match of raw.matchAll(/<([a-f\d]+)>\s*Tj/gi))text.push(Buffer.from(match[1],'hex').toString('latin1'));
  }
  return text.join('');
}

export function pngDataURLCode(dataURL) {
  return decodePNG(Buffer.from(dataURL.split(',')[1], 'base64'));
}
