// Una única política para el artefacto de Pages y el servidor local de pruebas.
export const VERIFIER_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const MINIMUM_CSP="object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
export const GENERATOR_REPORT_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com https://grupo-eyf.pages.dev https://quirogadavidsantiago2-lang.github.io; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const common=Object.freeze({
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(self), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy':'same-origin',
  'X-Frame-Options':'DENY',
  'Cache-Control':'no-cache',
  'Content-Security-Policy':MINIMUM_CSP
});
const verifierPaths=new Set(['/','/index.html','/privacidad.html']);
export function headersForPath(pathname,{status=200}={}){
  const headers={...common};
  if(verifierPaths.has(pathname))headers['Content-Security-Policy']=VERIFIER_CSP;
  if(pathname==='/generador'||pathname.startsWith('/generador/'))headers['Content-Security-Policy-Report-Only']=GENERATOR_REPORT_CSP;
  if(status===200&&/^\/assets\/(?:[^/]+\/)*[^/]+\.[a-f0-9]{12}\.(?:js|css)$/.test(pathname))headers['Cache-Control']='public, max-age=31536000, immutable';
  return headers;
}
function block(path,headers,detach=[]){return path+'\n'+detach.map(name=>'  ! '+name+'\n').join('')+Object.entries(headers).map(([name,value])=>'  '+name+': '+value+'\n').join('');}
export function pagesHeaders(hashedAssets=[]){
  const lines=[block('/*',common)];
  for(const path of verifierPaths)lines.push(block(path,{'Content-Security-Policy':VERIFIER_CSP},['Content-Security-Policy']));
  for(const path of ['/generador','/generador/*'])lines.push(block(path,{'Content-Security-Policy-Report-Only':GENERATOR_REPORT_CSP}));
  for(const path of [...new Set(hashedAssets)].sort()){
    if(!/^assets\/(?:[^/]+\/)*[^/]+\.[a-f0-9]{12}\.(?:js|css)$/.test(path))throw Error('Ruta de caché inmutable no válida.');
    lines.push(block('/'+path,{'Cache-Control':'public, max-age=31536000, immutable'},['Cache-Control']));
  }
  return lines.join('\n');
}
