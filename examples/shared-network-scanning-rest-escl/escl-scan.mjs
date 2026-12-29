// Zero-dependency eSCL (AirScan / Mopria) client for Node 20+.
// Usage: node escl-scan.mjs http://127.0.0.1:8088 ./scanned-page.png
import fs from 'node:fs/promises';

const baseUrl = (process.argv[2] || 'http://127.0.0.1:8088').replace(/\/+$/, '');
const outPath = process.argv[3] || './escl-scan-page-1.png';

const capRes = await fetch(`${baseUrl}/eSCL/ScannerCapabilities`);
if (!capRes.ok) {
  throw new Error(`GET /eSCL/ScannerCapabilities failed (${capRes.status})`);
}
const capabilitiesXml = await capRes.text();
console.log(`Connected to eSCL scanner (${capabilitiesXml.length} bytes capabilities XML).`);

const scanXml = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03"
                   xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.0</pwg:Version>
  <pwg:InputSource>Platen</pwg:InputSource>
  <scan:DocumentFormatExt>image/png</scan:DocumentFormatExt>
  <scan:XResolution>200</scan:XResolution>
  <scan:YResolution>200</scan:YResolution>
  <scan:ColorMode>RGB24</scan:ColorMode>
</scan:ScanSettings>`;

const jobRes = await fetch(`${baseUrl}/eSCL/ScanJobs`, {
  method: 'POST',
  headers: { 'Content-Type': 'text/xml' },
  body: scanXml,
});
if (jobRes.status !== 201) {
  throw new Error(`POST /eSCL/ScanJobs failed (${jobRes.status})`);
}

const location = jobRes.headers.get('location');
if (!location) {
  throw new Error('eSCL scanner did not return a Location header for the scan job.');
}
const jobUrl = /^https?:\/\//i.test(location) ? location : `${baseUrl}${location}`;

try {
  const pageRes = await fetch(`${jobUrl}/NextDocument`);
  if (!pageRes.ok) {
    throw new Error(`GET NextDocument failed (${pageRes.status})`);
  }
  const bytes = Buffer.from(await pageRes.arrayBuffer());
  await fs.writeFile(outPath, bytes);
  console.log(`Saved ${bytes.length} bytes -> ${outPath}`);
} finally {
  await fetch(jobUrl, { method: 'DELETE' }).catch(() => {});
}
