import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { extname, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPrivateEvent } from './draw.mjs';
import { createEntryApi } from './entry-api.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || 4177);
const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg' };
const letterRows=await readFile(join(root,'.santa-local','letter-codes.json'),'utf8').then(JSON.parse).catch(()=>[]);
const api=createEntryApi(await loadPrivateEvent(),new Map(letterRows.map(({code,award})=>[code,award])));
const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if(path.startsWith('/api/')){await api(req,res,path);return;}
    if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405).end();return;}
    if (path === '/') path = '/index.html';
    const file = join(root, path);
    const rel = relative(root, file);
    if (isAbsolute(rel) || rel.split(/[\\/]/).some(s=>s.startsWith('.')) || !(rel==='index.html'||rel==='styles.css'||['assets','src','vendor'].some(dir=>rel.startsWith(dir+sep)))) { res.writeHead(404).end(); return; }
    const info = await stat(file);
    if (!info.isFile()) {res.writeHead(404).end();return;}
    let start=0,end=info.size-1,status=200;
    const headers={'Content-Type':mime[extname(file)] || 'application/octet-stream','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'};
    if(req.headers.range){
      const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if(range && (range[1]||range[2])){
        start=range[1]?Number(range[1]):Math.max(0,info.size-Number(range[2]));
        end=range[1]&&range[2]?Math.min(end,Number(range[2])):end;
      }else start=info.size;
      if(!Number.isSafeInteger(start)||start<0||start>end){res.writeHead(416,{'Content-Range':'bytes */'+info.size}).end();return;}
      status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+info.size;
    }
    headers['Content-Length']=end-start+1;res.writeHead(status,headers);
    if (req.method==='HEAD') res.end(); else createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});
server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
