// Preview staged UI against read-only local API responses. Never forward writes.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const publicRoot = path.resolve(import.meta.dirname, '../repair-stage-20260912/desktop/public');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.png':'image/png'};
http.createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET') { res.writeHead(405,{'Content-Type':'application/json'}); res.end(JSON.stringify({error:'只读样式预览：不会执行备份、清理、配对或重试。'})); return; }
  try {
    const url = new URL(req.url, 'http://127.0.0.1:47965');
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/vendor/katex/')) {
      const upstream = await fetch('http://127.0.0.1:47821' + url.pathname + url.search);
      res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type') || 'application/json'});
      res.end(Buffer.from(await upstream.arrayBuffer())); return;
    }
    const target = path.resolve(publicRoot,'.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!target.startsWith(publicRoot + path.sep)) { res.writeHead(403); res.end(); return; }
    const body = await fs.readFile(target); res.writeHead(200,{'Content-Type':types[path.extname(target)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(47965,'127.0.0.1',()=>console.log('Read-only storage preview: http://127.0.0.1:47965'));
