import { createServer } from 'node:http';
import { readFile,lstat,realpath } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { headersForPath } from '../scripts/headers-pages.mjs';
const root = resolve(process.env.PUBLIC_DIR || resolve(import.meta.dirname, '..'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8', '.md':'text/plain; charset=utf-8' };
const allowed = pathname => /^\/(?:index\.html|404\.html|robots\.txt|privacidad\.html|(?:assets|vendor|generador|data|config)\/[^\\\0]+)$/.test(pathname)
  && !pathname.split('/').some(part=>part.startsWith('.')||/^IA_DE_CERTIFICADOS/i.test(part))
  && !/\.(?:eyf|env|pem|key|p12|pfx|pptx|xlsx|docx|pdf|zip|patch)$/i.test(pathname);
const server=createServer(async (req, res) => {
  let pathname='/';
  const send=(status,body,extra={})=>{res.writeHead(status,{...headersForPath(pathname,{status}),'Content-Type':'text/plain; charset=utf-8',...extra});res.end(req.method==='HEAD'?undefined:body);};
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if(req.method!=='GET'&&req.method!=='HEAD'){send(405,'Method not allowed',{Allow:'GET, HEAD'});return;}
    const normalized=pathname.endsWith('/')?pathname+'index.html':pathname;
    if(!allowed(normalized)){send(404,'Not found');return;}
    const file = resolve(root, '.' + normalized);
    if (!file.startsWith(root + sep)||!types[extname(file)]) { send(404,'Not found'); return; }
    let current=root;for(const part of normalized.slice(1).split('/')){current=resolve(current,part);if((await lstat(current)).isSymbolicLink()){send(404,'Not found');return;}}
    if(!(await realpath(file)).startsWith((await realpath(root))+sep)){send(404,'Not found');return;}
    const body = await readFile(file);
    send(200,body,{'Content-Type':types[extname(file)]});
  } catch { send(404,'Not found'); }
});
server.listen(Number(process.env.PORT || 4173), '127.0.0.1',()=>{if(process.env.PORT==='0')process.stdout.write('EYF_SERVER_URL=http://127.0.0.1:'+server.address().port+'\n');});
