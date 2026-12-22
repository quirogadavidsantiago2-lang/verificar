/* Browser PDF export for the three supported E&F templates.
 * Reads the user's in-memory PPTX. No templates, signatures, network or tokens. */
(function(global){
  'use strict';
  const DRAWING='http://schemas.openxmlformats.org/drawingml/2006/main';
  const PRESENTATION='http://schemas.openxmlformats.org/presentationml/2006/main';
  const RELATIONSHIPS='http://schemas.openxmlformats.org/package/2006/relationships';
  const OFFICE='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pt=value=>Number(value)/12700;
  const child=(node,name)=>Array.from(node?.children||[]).find(item=>item.localName===name)||null;
  const children=(node,name)=>Array.from(node?.children||[]).filter(item=>item.localName===name);
  const descendants=(node,ns,name)=>Array.from(node?.getElementsByTagNameNS(ns,name)||[]);
  function xml(text){
    if(typeof text!=='string'||text.length>2*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('La plantilla PDF contiene XML no permitido.');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('La plantilla PDF está incompleta.');
    return doc;
  }
  function number(node,key,fallback){const value=node?.getAttribute(key);return value===null||value===undefined?fallback:Number(value);}
  function hex(node,fallback='000000'){
    const fill=child(node,'solidFill');
    const direct=child(fill,'srgbClr')?.getAttribute('val');
    if(direct&&/^[a-f\d]{6}$/i.test(direct))return direct;
    const preset=child(fill,'prstClr')?.getAttribute('val');
    return ({black:'000000',white:'FFFFFF',red:'FF0000'})[preset]||fallback;
  }
  function rgb(value){return global.PDFLib.rgb(...[0,2,4].map(index=>parseInt(value.slice(index,index+2),16)/255));}
  function geometry(node){
    const transform=child(child(node,'spPr'),'xfrm'),offset=child(transform,'off'),extent=child(transform,'ext');
    const result={x:pt(number(offset,'x',NaN)),top:pt(number(offset,'y',NaN)),width:pt(number(extent,'cx',NaN)),height:pt(number(extent,'cy',NaN))};
    if(Object.values(result).some(value=>!Number.isFinite(value))||result.width<=0||result.height<=0||number(transform,'rot',0)!==0||number(transform,'flipH',0)||number(transform,'flipV',0))throw Error('Esta geometría de plantilla no es compatible con el PDF web.');
    return result;
  }
  function fontFor(props,fonts){
    const face=child(props,'latin')?.getAttribute('typeface')||'';
    if(/Algerian|Times|serif/i.test(face))return fonts.name;
    const bold=props?.getAttribute('b')==='1',italic=props?.getAttribute('i')==='1';
    return italic?(bold?fonts.boldItalic:fonts.italic):(bold?fonts.bold:fonts.regular);
  }
  function textStyle(props,fonts,size){return {font:fontFor(props,fonts),size:number(props,'sz',size*100)/100,color:hex(props)};}
  function paragraphs(shape,fonts,defaultSize){
    const body=child(shape,'txBody'),list=child(body,'lstStyle'),listDefaults=child(child(list,'lvl1pPr'),'defRPr');
    const defaultProps=textStyle(listDefaults,fonts,defaultSize);
    return children(body,'p').map(paragraph=>{
      const props=child(paragraph,'pPr'),defaults=child(props,'defRPr'),base={...defaultProps,...(defaults?textStyle(defaults,fonts,defaultProps.size):{})};
      const runs=[];
      for(const run of Array.from(paragraph.children)){
        if(run.localName==='br'){runs.push({text:'\n',...base});continue;}
        if(run.localName!=='r')continue;
        const style=child(run,'rPr');
        runs.push({text:child(run,'t')?.textContent||'',...base,...(style?textStyle(style,fonts,base.size):{})});
      }
      return {runs,align:props?.getAttribute('algn')||'l'};
    }).filter(paragraph=>paragraph.runs.some(run=>run.text.trim()));
  }
  function wrap(paragraph,width,scale){
    const lines=[];let pieces=[],used=0,height=0;
    const flush=()=>{if(pieces.length){while(pieces.at(-1)?.text===' '){used-=pieces.pop().width;}lines.push({pieces,width:used,height,align:paragraph.align});}pieces=[];used=0;height=0;};
    for(const run of paragraph.runs){
      const size=run.size*scale;
      // PDF-LIB's standard fonts cover Spanish and the names accepted by the
      // existing Bolívar export. Reject unsupported glyphs rather than replacing IDs.
      const tokens=run.text.split(/(\n|\s+)/u).filter(Boolean);
      for(let token of tokens){
        if(token.includes('\n')){flush();continue;}
        if(/^\s+$/.test(token))token=' ';
        const measure=text=>run.font.widthOfTextAtSize(text,size);
        let parts=[token];
        if(token!==' '&&measure(token)>width){
          parts=[];let part='';
          for(const character of token){if(part&&measure(part+character)>width){parts.push(part);part='';}part+=character;}if(part)parts.push(part);
        }
        for(const part of parts){
          const length=measure(part);
          if(used+length>width&&pieces.length)flush();
          if(part===' '&&!pieces.length)continue;
          pieces.push({text:part,font:run.font,size,color:run.color,width:length});used+=length;height=Math.max(height,size*1.15);
        }
      }
    }
    flush();return lines;
  }
  function drawText(page,shape,fonts,defaultSize,pageHeight){
    const box=geometry(shape),body=child(shape,'txBody'),props=child(body,'bodyPr');
    const left=pt(number(props,'lIns',91440)),right=pt(number(props,'rIns',91440)),top=pt(number(props,'tIns',45720)),bottom=pt(number(props,'bIns',45720));
    const data=paragraphs(shape,fonts,defaultSize);if(!data.length)return;
    // Original date boxes using spAutoFit may grow until the signatures, never
    // into them. The rest fit within their original dimensions.
    const isDate=data.some(p=>p.runs.some(run=>run.text.startsWith('Dado en ')));
    const availableHeight=isDate?Math.min(48,Math.max(box.height,42)):box.height;
    const width=box.width-left-right,height=availableHeight-top-bottom;
    if(width<=0||height<=0)throw Error('La caja de texto PDF no tiene espacio.');
    let scale=1,lines,total;
    for(let attempt=0;attempt<20;attempt++){
      lines=data.flatMap(paragraph=>wrap(paragraph,width,scale));total=lines.reduce((sum,line)=>sum+line.height,0);
      if(total<=height+.1)break;
      scale*=.94;
    }
    if(total>height+.1||scale<.35)throw Error('El texto es demasiado largo para esta plantilla. Acorta el curso, nombre o ciudad y vuelve a emitir.');
    let y=box.top+top;
    if(props?.getAttribute('anchor')==='ctr')y+=(height-total)/2;
    for(const line of lines){
      let x=box.x+left+(line.align==='ctr'?(width-line.width)/2:line.align==='r'?width-line.width:0);
      const maxSize=Math.max(...line.pieces.map(piece=>piece.size));
      for(const piece of line.pieces){
        page.drawText(piece.text,{x,y:pageHeight-y-maxSize,font:piece.font,size:piece.size,color:rgb(piece.color)});x+=piece.width;
      }
      y+=line.height;
    }
  }
  async function convert(input){
    if(!global.JSZip||!global.PDFLib)throw Error('Actualiza el generador para cargar el exportador PDF.');
    if(!(input instanceof Blob)||input.size<4||input.size>8*1024*1024)throw Error('El archivo de certificados excede el límite de PDF web de 8 MB. Divide la emisión.');
    const zip=await global.JSZip.loadAsync(await input.arrayBuffer());
    const read=async path=>{const file=zip.file(path);if(!file)throw Error('Falta una parte de la plantilla PDF.');return xml(await file.async('string'));};
    const presentation=await read('ppt/presentation.xml'),size=descendants(presentation,PRESENTATION,'sldSz')[0];
    const width=pt(number(size,'cx',NaN)),height=pt(number(size,'cy',NaN));
    if(!(width>0&&height>0&&width<2000&&height<2000))throw Error('El tamaño de la plantilla PDF no es válido.');
    const document=await global.PDFLib.PDFDocument.create(),F=global.PDFLib.StandardFonts;
    const fonts={};for(const [key,name] of Object.entries({regular:F.Helvetica,bold:F.HelveticaBold,italic:F.HelveticaOblique,boldItalic:F.HelveticaBoldOblique,name:F.TimesRomanBold}))fonts[key]=await document.embedFont(name);
    const textDefaults=descendants(presentation,PRESENTATION,'defaultTextStyle')[0];
    const defaultSize=number(child(child(textDefaults,'lvl1pPr'),'defRPr'),'sz',1800)/100;
    const relations=await read('ppt/_rels/presentation.xml.rels'),slideTargets=new Map(descendants(relations,RELATIONSHIPS,'Relationship').map(rel=>[rel.getAttribute('Id'),rel]));
    const slideIds=descendants(presentation,PRESENTATION,'sldId');
    if(!slideIds.length||slideIds.length>1000)throw Error('Divide la emisión PDF en hasta 1000 personas.');
    const imageCache=new Map();
    async function imageFor(relation){
      const path=relation?.getAttribute('Target')||'';
      if(!/^\.\.\/media\/[A-Za-z0-9_.-]+\.(?:png|jpe?g)$/i.test(path)||relation.getAttribute('TargetMode')==='External')throw Error('La imagen de la plantilla PDF no es compatible.');
      if(!imageCache.has(path)){
        const file=zip.file('ppt/'+path.slice(3));if(!file)throw Error('Falta una imagen de la plantilla PDF.');
        const bytes=await file.async('uint8array');if(bytes.length>15*1024*1024)throw Error('La imagen de la plantilla PDF es demasiado grande.');
        imageCache.set(path,/\.png$/i.test(path)?await document.embedPng(bytes):await document.embedJpg(bytes));
      }
      return imageCache.get(path);
    }
    for(const [index,id]of slideIds.entries()){
      const rel=slideTargets.get(id.getAttributeNS(OFFICE,'id')),target=rel?.getAttribute('Target')||'';
      if(!/^slides\/slide\d+\.xml$/.test(target)||rel?.getAttribute('TargetMode')==='External')throw Error('La relación de la plantilla PDF no es válida.');
      const slide=await read('ppt/'+target),rels=await read('ppt/slides/_rels/'+target.split('/').at(-1)+'.rels');
      const images=new Map(descendants(rels,RELATIONSHIPS,'Relationship').filter(rel=>rel.getAttribute('Type')===OFFICE+'/image').map(rel=>[rel.getAttribute('Id'),rel]));
      const page=document.addPage([width,height]);page.drawRectangle({x:0,y:0,width,height,color:global.PDFLib.rgb(1,1,1)});
      const background=descendants(slide,PRESENTATION,'bg')[0],backgroundBlip=descendants(background,DRAWING,'blip')[0];
      if(backgroundBlip){
        const image=await imageFor(images.get(backgroundBlip.getAttributeNS(OFFICE,'embed')));
        page.drawImage(image,{x:0,y:0,width,height});
      }
      const tree=descendants(slide,PRESENTATION,'spTree')[0];if(!tree)throw Error('Falta el diseño de la plantilla PDF.');
      for(const shape of Array.from(tree.children)){
        if(shape.localName==='pic'){
          const blip=descendants(shape,DRAWING,'blip')[0],relation=images.get(blip?.getAttributeNS(OFFICE,'embed'));
          const crop=descendants(shape,DRAWING,'srcRect')[0];if(crop&&Array.from(crop.attributes).some(attr=>Number(attr.value)!==0))throw Error('La plantilla PDF requiere una imagen sin recortes.');
          const image=await imageFor(relation),box=geometry(shape);page.drawImage(image,{x:box.x,y:height-box.top-box.height,width:box.width,height:box.height});
        }else if(shape.localName==='sp'){
          const props=child(shape,'spPr'),fill=child(props,'solidFill');
          if(fill){const box=geometry(shape);page.drawRectangle({x:box.x,y:height-box.top-box.height,width:box.width,height:box.height,color:rgb(hex(props,'FFFFFF'))});}
          if(child(shape,'txBody'))drawText(page,shape,fonts,defaultSize,height);
        }else if(!['nvGrpSpPr','grpSpPr'].includes(shape.localName))throw Error('La plantilla contiene un elemento que el PDF web no admite.');
      }
      if(index%10===9)await new Promise(resolve=>setTimeout(resolve,0));
    }
    document.setTitle('Certificados E&F');document.setCreator('E&F · Generador web');
    return document.save();
  }
  global.EyfPdfEF=Object.freeze({convert});
})(window);
