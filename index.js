const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DB = path.join(__dirname, 'links.json');
const links = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : {};
const save = () => fs.writeFile(DB, JSON.stringify(links, null, 2), () => {});

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

const readBody = (req) => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', (c) => { data += c; if (data.length > 1e4) req.destroy(); });
  req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { reject(); } });
});

const validUrl = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');

  if (req.method === 'GET' && pathname === '/')
    return send(res, 200, fs.readFileSync(path.join(__dirname, 'public.html')), 'text/html');

  if (req.method === 'GET' && pathname === '/api/health')
    return send(res, 200, { status: 'ok', uptime: process.uptime() });

  if (req.method === 'GET' && pathname === '/api/links')
    return send(res, 200, Object.entries(links).map(([code, l]) => ({ code, ...l }))
      .sort((a, b) => b.created - a.created));

  if (req.method === 'POST' && pathname === '/api/links') {
    let body;
    try { body = await readBody(req); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
    const { url, alias } = body;
    if (!validUrl(url)) return send(res, 400, { error: 'Enter a valid http(s) URL' });
    if (alias && !/^[\w-]{2,32}$/.test(alias)) return send(res, 400, { error: 'Alias: 2-32 letters, digits, - or _' });
    const code = alias || crypto.randomBytes(4).toString('base64url').slice(0, 6);
    if (links[code] || code === 'api') return send(res, 409, { error: 'Alias already taken' });
    links[code] = { url, clicks: 0, created: Date.now() };
    save();
    return send(res, 201, { code, ...links[code] });
  }

  const del = pathname.match(/^\/api\/links\/([\w-]+)$/);
  if (req.method === 'DELETE' && del) {
    if (!links[del[1]]) return send(res, 404, { error: 'Not found' });
    delete links[del[1]];
    save();
    return send(res, 204, '', 'text/plain');
  }

  const code = pathname.slice(1);
  if (req.method === 'GET' && links[code]) {
    links[code].clicks++;
    save();
    res.writeHead(302, { Location: links[code].url });
    return res.end();
  }

  send(res, 404, 'Not found', 'text/plain');
});

server.listen(PORT, () => console.log(`Shortener running at http://localhost:${PORT}`));
