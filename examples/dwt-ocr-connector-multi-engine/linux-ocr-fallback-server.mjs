import http from 'node:http';

const PORT = Number(process.env.PORT || 8095);

http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/ocr') {
    let bytes = 0;
    for await (const chunk of req) bytes += chunk.length;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify({
      engine: 'linux-fallback-stub',
      receivedBytes: bytes,
      text: 'Replace this stub with local Tesseract CLI or PaddleOCR worker output.',
    }));
  }
  res.writeHead(404);
  res.end('Not found');
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Linux OCR fallback stub listening on http://127.0.0.1:${PORT}/ocr`);
});
