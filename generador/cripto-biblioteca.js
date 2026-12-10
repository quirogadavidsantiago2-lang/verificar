/* AES-GCM for private cloud archives. Passwords never leave the unlock page. */
(function(global){
  'use strict';
  const CONTEXT=new TextEncoder().encode('E&F biblioteca v1');
  const MAX=32*1024*1024;
  const encode=bytes=>{let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
  const decode=text=>{
    if(typeof text!=='string'||text.length>Math.ceil((MAX+16)*4/3)+16||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))throw new Error('El archivo cifrado no tiene un formato válido.');
    return Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  };
  async function install(baseKey,salt,{currentKey}={}){
    const current=new Uint8Array(salt);
    if(current.length!==16||!baseKey||baseKey.type!=='secret'||baseKey.extractable||baseKey.algorithm.name!=='PBKDF2')throw new Error('No se pudo preparar la biblioteca protegida.');
    const cache=new Map();
    // El acceso ya autenticó el cifrado con esta misma derivación. Reutilizarla
    // evita otras 600000 iteraciones, sin persistir claves ni cambiar el formato.
    if(currentKey!==undefined){
      if(typeof global.CryptoKey!=='function'||!(currentKey instanceof global.CryptoKey)||currentKey.type!=='secret'||currentKey.extractable||currentKey.algorithm.name!=='AES-GCM'||currentKey.algorithm.length!==256||!currentKey.usages.includes('encrypt')||!currentKey.usages.includes('decrypt'))
        throw new Error('No se pudo preparar la biblioteca protegida.');
      cache.set(encode(current),currentKey);
    }
    async function key(saltBytes){
      const id=encode(saltBytes);
      if(!cache.has(id)){
        const value=await crypto.subtle.deriveKey({name:'PBKDF2',salt:saltBytes,iterations:600000,hash:'SHA-256'},baseKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
        if(cache.size>=8)cache.delete(cache.keys().next().value);
        cache.set(id,value);
      }
      return cache.get(id);
    }
    await key(current);
    global.EyfVaultCrypto=Object.freeze({
      async encrypt(input){
        const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
        if(bytes.byteLength>MAX)throw new Error('El archivo supera el límite de 32 MB de la biblioteca.');
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:CONTEXT},await key(current),bytes);
        return {v:1,alg:'AES-GCM',salt:encode(current),iv:encode(iv),data:encode(new Uint8Array(data))};
      },
      async decrypt(envelope){
        if(!envelope||envelope.v!==1||envelope.alg!=='AES-GCM')throw new Error('El archivo no es compatible con esta biblioteca.');
        const saltBytes=decode(envelope.salt),iv=decode(envelope.iv),data=decode(envelope.data);
        if(saltBytes.length!==16||iv.length!==12||data.length<16)throw new Error('El archivo protegido está incompleto.');
        try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:CONTEXT},await key(saltBytes),data));}
        catch{throw new Error('No se pudo abrir el archivo con esta clave o el contenido está dañado.');}
      },
      version:1
    });
    return global.EyfVaultCrypto;
  }
  global.EyfCrypto=Object.freeze({install});
})(window);
