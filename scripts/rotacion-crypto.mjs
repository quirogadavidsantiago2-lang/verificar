// Módulo portátil de rotación. Nunca registra ni persiste contraseñas o texto descifrado.
const ITER=600000, aad=new TextEncoder().encode('E&F biblioteca v1');
const sameBytes=(a,b)=>{a=new Uint8Array(a);b=new Uint8Array(b);return a.length===b.length&&a.every((v,i)=>v===b[i]);};
export const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export const bytes64=s=>{if(typeof s!=='string'||s.length>100*1024*1024||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error('Cifrado no válido.');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
export const passwordOK=p=>typeof p==='string'&&p.length>=14&&!/^\d+$/.test(p)&&!/^(.)\1+$/.test(p);
async function base(password){return crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);}
async function key(material,salt){return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITER,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export function generatorPayload(input){
  let value=input;
  if(typeof input==='string'){
    const match=/<script id="d" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/.exec(input);
    if(match)return match[1];
    try{value=JSON.parse(input);}catch{throw Error('La copia de origen no tiene un formato compatible.');}
  }
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==5||value.v!==1||value.alg!=='AES-GCM'||value.kdf!=='PBKDF2-SHA256'||value.iterations!==ITER||typeof value.payload!=='string')throw Error('La copia de origen no tiene un formato compatible.');
  return value.payload;
}
export async function rotateEncrypted(generatorSource,entries,oldPassword,newPassword){
  if(!passwordOK(newPassword)||oldPassword===newPassword)throw Error('Usa una frase nueva de al menos 14 caracteres, preferiblemente 4 o 5 palabras aleatorias.');
  const generator=generatorPayload(generatorSource);
  if(!Array.isArray(entries))throw Error('La copia de origen no tiene un formato compatible.');
  const oldBase=await base(oldPassword),newBase=await base(newPassword),salt=crypto.getRandomValues(new Uint8Array(16)),newKey=await key(newBase,salt),cache=new Map();
  async function oldKey(s){const id=b64(s);if(!cache.has(id))cache.set(id,await key(oldBase,s));return cache.get(id);}
  const source=bytes64(generator);if(source.length<44)throw Error('El generador cifrado está incompleto.');
  let compressed;
  try{compressed=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:source.slice(16,28)},await oldKey(source.slice(0,16)),source.slice(28)));}
  catch{throw Error('La clave anterior no abre el generador o la copia está dañada.');}
  // Verifica gzip y HTML sin exponerlo al servidor ni escribirlo a disco.
  const html=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  if(!/<html[\s>]/i.test(html))throw Error('El generador descifrado no es HTML válido.');
  const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},newKey,compressed));
  if(!sameBytes(await crypto.subtle.decrypt({name:'AES-GCM',iv},newKey,cipher),compressed))throw Error('No se pudo confirmar el nuevo generador.');
  const payload=new Uint8Array(salt.length+iv.length+cipher.length);payload.set(salt);payload.set(iv,16);payload.set(cipher,28);
  const files=[];
  for(const entry of entries){
    if(!entry||!/^biblioteca\/(entradas|archivos)\/[A-Z0-9]{4}\.eyf$/.test(entry.path))throw Error('Ruta de biblioteca no autorizada.');
    const e=entry.envelope;if(!e||e.v!==1||e.alg!=='AES-GCM')throw Error('Sobre no compatible.');
    const s=bytes64(e.salt),v=bytes64(e.iv),d=bytes64(e.data);if(s.length!==16||v.length!==12||d.length<16)throw Error('Sobre incompleto.');
    let plain;try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:v,additionalData:aad},await oldKey(s),d);}catch{throw Error('Una copia no se pudo abrir con la clave anterior. No se migró ningún archivo.');}
    const nextIv=crypto.getRandomValues(new Uint8Array(12));
    const next={v:1,alg:'AES-GCM',salt:b64(salt),iv:b64(nextIv),data:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nextIv,additionalData:aad},newKey,plain)))};
    const roundtrip=await crypto.subtle.decrypt({name:'AES-GCM',iv:nextIv,additionalData:aad},newKey,bytes64(next.data));
    if(!sameBytes(roundtrip,plain))throw Error('No se pudo confirmar la rotación.');
    files.push({path:entry.path,envelope:next});
  }
  return {version:1,generator:{v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:ITER,payload:b64(payload)},files};
}
