import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3080);
const DWT_HOST = (process.env.DWT_HOST || 'http://127.0.0.1:18622').replace(/\/+$/, '');
const DWT_TOKEN = process.env.DWT_TOKEN || '';
const DWT_LICENSE = process.env.DWT_LICENSE || '';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self' wss://127.0.0.1:18623 wss://127.0.0.1:18626",
  "frame-ancestors 'none'",
].join('; ');

function authHeaders(extra = {}) {
  return DWT_TOKEN ? { ...extra, Authorization: `Bearer ${DWT_TOKEN}` } : { ...extra };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/scanners') {
      const upstream = await fetch(`${DWT_HOST}/api/device/scanners?type=1008`, { headers: authHeaders() });
      const data = await upstream.text();
      res.writeHead(upstream.status, { 'Content-Type': 'application/json', 'Content-Security-Policy': CSP });
      return res.end(data);
    }
    if (req.method === 'POST' && url.pathname === '/api/scan') {
      if (!DWT_LICENSE) return sendJson(res, 500, { error: 'Set DWT_LICENSE in server environment.' });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      let jobUid = '';
      try {
        const jobRes = await fetch(`${DWT_HOST}/api/device/scanners/jobs`, {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json', 'DWT-PRODUCT-KEY': DWT_LICENSE }),
          body: JSON.stringify({
            autoRun: true,
            device: body.device,
            scannerFailureTimeout: 30,
            config: { IfShowUI: false, Resolution: 200, PixelType: 2 },
          }),
        });
        if (!jobRes.ok) return sendJson(res, jobRes.status, { error: await jobRes.text() });
        jobUid = (await jobRes.json()).jobuid;
        const pages = [];
        while (true) {
          const pRes = await fetch(
            `${DWT_HOST}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`,
            { headers: authHeaders() }
          );
          if (pRes.status === 204 || pRes.status === 404 || pRes.status === 410) break;
          if (!pRes.ok) throw new Error(`next-page failed (${pRes.status})`);
          const buf = Buffer.from(await pRes.arrayBuffer());
          if (!buf.length) break;
          pages.push(buf.toString('base64'));
        }
        return sendJson(res, 200, { count: pages.length, pagesBase64: pages });
      } finally {
        if (jobUid) {
          await fetch(`${DWT_HOST}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
            method: 'DELETE',
            headers: authHeaders(),
          }).catch(() => {});
        }
      }
    }
    const filePath =
      url.pathname === '/'
        ? path.join(__dirname, 'public', 'index.html')
        : path.join(__dirname, 'public', url.pathname.replace(/^\/+/, ''));
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(path.resolve(__dirname, 'public'))) return sendJson(res, 403, { error: 'Forbidden' });
    const data = await fs.readFile(resolved);
    const mime = resolved.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'Content-Type': mime, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch (err) {
    sendJson(res, 502, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Hardened DWT proxy listening on http://127.0.0.1:${PORT}`);
});
