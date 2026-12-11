// Run Kitchen Book on your computer, link reader included:   node dev-server.js
// Then open http://localhost:8000 (or http://<your-computer-ip>:8000 on your phone).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const importer = require('./api/import.js');
const syncer = require('./api/sync.js');

const PORT = +process.env.PORT || 8000;
const ROOT = __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/plain; charset=utf-8' };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/import') return importer(req, res);
  if (u.pathname === '/api/sync') return syncer(req, res);
  const file = path.normalize(path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)));
  if (!file.startsWith(ROOT + path.sep) || file.includes(`${path.sep}api${path.sep}`)) { res.statusCode = 404; return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(PORT, () => console.log(`Kitchen Book running at http://localhost:${PORT}`));
