// Serves the repo on 127.0.0.1 the way Vercel does (same file types and short addresses as vercel.json).
// Usage: node lib/server.mjs [folder] [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '..');
const port = Number(process.argv[3] || 8123);
const TYPE = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const SHORT = { '/': '/index.html', '/dashboard': '/mahallem.html' };
for (const p of ['mahallem', 'abibot', 'login', 'profile', 'legal', 'premium']) SHORT[`/${p}`] = `/${p}.html`;
const isPublished = (p) => /^\/[^/]+\.(html|js|css|json|png|ico|woff2)$/.test(p) || /^\/icons\/[^/]+$/.test(p);

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  p = SHORT[p] || p;
  if (/^\/gorus(\/|$)/.test(p)) { // Vercel function api/gorus.js, not part of the offline tests
    res.writeHead(200, { 'content-type': TYPE['.html'] });
    return res.end('<title>gorus</title>');
  }
  const file = path.join(root, p);
  if (isPublished(p) && fs.existsSync(file)) {
    res.writeHead(200, { 'content-type': TYPE[path.extname(file)] || 'application/octet-stream' });
    return fs.createReadStream(file).pipe(res);
  }
  res.writeHead(404, { 'content-type': TYPE['.html'] });
  return fs.createReadStream(path.join(root, '404.html')).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
