/* Certificados v2: una clave aleatoria por persona, transportada solo en el fragmento del QR. */
(function(global){
  'use strict';
  const ID=/^[A-Z0-9]{4}$/, MAX_PLAIN=65536, MAX_CIPHER=MAX_PLAIN+16;
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
  function iso(value){
    if(typeof value!=='string')return false;
    const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
    if(!m)return false;
    const year=+m[1],month=+m[2],day=+m[3],days=[31,year%4===0&&(year%100!==0||year%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
    return year>=1&&month>=1&&month<=12&&day>=1&&day<=days[month-1]&&+m[4]<24&&+m[5]<60&&+(m[6]||0)<60&&(m[8]==='Z'||(+m[8].slice(1,3)<24&&+m[8].slice(4,6)<60))&&Number.isFinite(Date.parse(value));
  }
  function encode(bytes){let value='';for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192));return global.btoa(value);}
  function base64(value,length,max){
    if(typeof value!=='string'||!value||value.length>Math.ceil(max/3)*4||value.length%4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))return false;
    try{const decoded=global.atob(value);return decoded.length<=max&&(length===null?decoded.length>=16:decoded.length===length)&&global.btoa(decoded)===value;}catch{return false;}
  }
  function validatePublic(payload,index){
    const errors=[];
    if(!exact(payload,['v','lote','creado','registros'])||payload.v!==2||!ID.test(payload.lote||'')||!iso(payload.creado)||!object(payload.registros))errors.push('El lote cifrado v2 tiene un formato inválido.');
    if(!exact(index,['v','lote','registros'])||index.v!==2||!ID.test(index.lote||'')||!object(index.registros))errors.push('El índice público v2 tiene un formato inválido.');
    if(errors.length)return errors;
    const keys=Object.keys(payload.registros),other=Object.keys(index.registros);
    if(payload.lote!==index.lote||!keys.length||keys.length>10000||keys.length!==other.length||keys.some(id=>!ID.test(id)||!Object.hasOwn(index.registros,id)))errors.push('Los códigos del lote cifrado y su índice no coinciden.');
    let rgi=0;const rgis=new Set();
    for(const id of keys){
      const value=payload.registros[id],row=index.registros[id];
      if(!exact(value,['iv','data'])||!base64(value.iv,12,12)||!base64(value.data,null,MAX_CIPHER))errors.push('Un registro cifrado v2 no tiene un sobre válido.');
      if(!object(row)||Object.keys(row).some(key=>key!=='r')||Object.keys(row).length>1||Object.hasOwn(row,'r')&&(typeof row.r!=='string'||!/^Rgi\.[1-9]\d*$/.test(row.r)))errors.push('El índice público solo admite un Rgi opcional.');
      if(object(row)&&Object.hasOwn(row,'r')){rgi++;if(rgis.has(row.r))errors.push('El índice contiene un Rgi repetido.');rgis.add(row.r);}
    }
    if(rgi&&rgi!==keys.length)errors.push('El índice debe tener Rgi en todos los registros o en ninguno.');
    return [...new Set(errors)];
  }
  function base(value){
    const url=new global.URL(value);
    if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw new Error('La URL del verificador debe ser segura.');
    if(url.username||url.password||url.search||url.hash||!url.pathname.endsWith('/'))throw new Error('La URL base del verificador no es válida.');
    return url;
  }
  async function seal(batch,baseURL){
    const rules=global.EyfDataRules;
    if(!rules||typeof rules.validarLoteNuevo!=='function')throw new Error('Faltan las reglas de validación de certificados.');
    const errors=rules.validarLoteNuevo(batch);
    if(errors.length)throw new Error('Revisa la fecha, horas, nombre, documento y numeración antes de cifrar.');
    if(!global.crypto||!global.crypto.subtle)throw new Error('El navegador no permite crear certificados protegidos.');
    const url=base(baseURL),ids=Object.keys(batch.registros);
    if(ids.length>10000)throw new Error('Divide la emisión en lotes de hasta 10000 personas.');
    const payload={v:2,lote:batch.lote,creado:batch.creado,registros:{}},index={v:2,lote:batch.lote,registros:{}},urls={};
    const encoder=new TextEncoder();
    for(const id of ids){
      const row=batch.registros[id],plain=encoder.encode(JSON.stringify(row));
      if(plain.byteLength>MAX_PLAIN)throw new Error('Los datos de un certificado superan el tamaño permitido.');
      const raw=global.crypto.getRandomValues(new Uint8Array(32)),iv=global.crypto.getRandomValues(new Uint8Array(12)),code=batch.lote+'-'+id;
      try{
        const key=await global.crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
        const data=await global.crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('E&F certificado v2|'+code)},key,plain);
        payload.registros[id]={iv:encode(iv),data:encode(new Uint8Array(data))};
        index.registros[id]=Object.hasOwn(row,'r')?{r:row.r}:{};
        const target=new global.URL(url.href);target.searchParams.set('c',code);target.hash='k='+encode(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');urls[id]=target.href;
      }finally{raw.fill(0);plain.fill(0);}
    }
    if(validatePublic(payload,index).length)throw new Error('No se pudo preparar un lote cifrado válido.');
    return {payload,index,urls};
  }
  global.EyfRecordsV2=Object.freeze({seal,validatePublic,MAX_PLAIN,MAX_CIPHER});
})(globalThis);
