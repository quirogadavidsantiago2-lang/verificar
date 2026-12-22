import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import JSZip from 'jszip';
import {PDFDocument} from 'pdf-lib';
import {cloudFixture, libraryPage, archiveFixture} from './vault-harness.mjs';

test('convierte PDF a PowerPoint y vuelve a PDF conservando las páginas', async ({page}) => {
  await page.route('**/generador/formatos-fixture', route => route.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body></body></html>'}));
  await page.goto('/generador/formatos-fixture');
  for (const path of ['node_modules/pdf-lib/dist/pdf-lib.min.js']) await page.addScriptTag({content:readFileSync(resolve(path),'utf8')});
  for (const url of ['/generador/pdf-ef.js','/generador/conversion-archivos.js']) await page.addScriptTag({url});
  const output = await page.evaluate(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    for (const color of [[.8,.1,.1],[.1,.2,.6]]) {
      const page = pdf.addPage([720,540]);
      page.drawRectangle({x:20,y:20,width:680,height:500,color:PDFLib.rgb(...color)});
    }
    const ppt = await EyfFileConversion.toPowerPoint(new Blob([await pdf.save()],{type:'application/pdf'}));
    const converted = await EyfFileConversion.toPDF(ppt);
    return {ppt:[...new Uint8Array(await ppt.arrayBuffer())],pdf:[...new Uint8Array(await converted.arrayBuffer())]};
  });
  const zip = await JSZip.loadAsync(Uint8Array.from(output.ppt), {checkCRC32:true});
  expect(Object.keys(zip.files).filter(path=>/^ppt\/slides\/slide\d+\.xml$/.test(path))).toHaveLength(2);
  expect((await PDFDocument.load(Uint8Array.from(output.pdf))).getPageCount()).toBe(2);
});

for (const [name, label, format] of [['Certificados.pptx','Descargar PDF','pdf'],['Certificados.pdf','Descargar PowerPoint','pptx']]) {
  test('biblioteca ofrece conversión de '+name, async ({browser}) => {
    const page = await libraryPage(browser, cloudFixture());
    await archiveFixture(page, {name});
    await page.evaluate(() => {
      window.EyfFileConversion = {
        toPDF:async()=>new Blob(['PDF convertido'],{type:'application/pdf'}),
        toPowerPoint:async()=>new Blob(['PowerPoint convertido'],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'})
      };
      EyfLibrary.open();
    });
    const button = page.getByRole('button',{name:label});
    await expect(button).toBeVisible();
    const event = page.waitForEvent('download'); await button.click();
    expect((await event).suggestedFilename()).toBe('Certificados.'+format);
    await page.close();
  });
}
