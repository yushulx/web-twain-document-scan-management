// Smoke test against an eSCL scanner or mock-escl.mjs server.
// Usage: node escl-smoke.mjs http://127.0.0.1:8088
const baseUrl = (process.argv[2] || 'http://127.0.0.1:8088').replace(/\/+$/, '');

const caps = await fetch(`${baseUrl}/eSCL/ScannerCapabilities`);
if (!caps.ok) throw new Error(`Capabilities failed: ${caps.status}`);
const xml = await caps.text();
if (!xml.includes('ScannerCapabilities')) throw new Error('Invalid eSCL capabilities XML');

const jobRes = await fetch(`${baseUrl}/eSCL/ScanJobs`, {
  method: 'POST',
  headers: { 'Content-Type': 'text/xml' },
  body: '<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm"><pwg:InputSource>Platen</pwg:InputSource><scan:XResolution>200</scan:XResolution><scan:YResolution>200</scan:YResolution><scan:ColorMode>RGB24</scan:ColorMode></scan:ScanSettings>',
});
if (jobRes.status !== 201) throw new Error(`Create job expected 201, got ${jobRes.status}`);

const location = jobRes.headers.get('location') || '';
const jobUrl = /^https?:\/\//i.test(location) ? location : `${baseUrl}${location}`;
try {
  const pageRes = await fetch(`${jobUrl}/NextDocument`);
  if (!pageRes.ok) throw new Error(`NextDocument failed: ${pageRes.status}`);
  const buf = Buffer.from(await pageRes.arrayBuffer());
  const isPng = buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (!isPng) throw new Error('Expected PNG signature from eSCL NextDocument');
  console.log(`PASS: eSCL smoke test (${buf.length} bytes PNG)`);
} finally {
  await fetch(jobUrl, { method: 'DELETE' }).catch(() => {});
}
