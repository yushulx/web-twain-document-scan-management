// Zero-dependency Dynamic Web TWAIN 19.5.2 REST API client for Node 20+.
// Usage: DWT_LICENSE=YOUR_KEY DWT_TOKEN=OPTIONAL_TOKEN node dwt-rest-scan.mjs http://127.0.0.1:18622
import fs from 'node:fs/promises';

const host = (process.argv[2] || 'http://127.0.0.1:18622').replace(/\/+$/, '');
const licenseKey = process.env.DWT_LICENSE || '';
const accessToken = process.env.DWT_TOKEN || '';

const authHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

const versionRes = await fetch(`${host}/api/server/version`, { headers: authHeaders });
if (!versionRes.ok) {
  throw new Error(`GET /api/server/version failed (${versionRes.status})`);
}
console.log('Service version:', await versionRes.json());

// TWAIN (0x10) | WIA (0x20) | TWAINx64 (0x40) | ICA (0x80) | SANE (0x100) | eSCL (0x200)
const devicesRes = await fetch(`${host}/api/device/scanners?type=1008`, { headers: authHeaders });
if (!devicesRes.ok) {
  throw new Error(`GET /api/device/scanners failed (${devicesRes.status})`);
}
const devices = await devicesRes.json();
if (!devices.length) {
  console.log('No scanners reported by the service.');
  process.exit(0);
}
console.log(`Found ${devices.length} scanner(s); selecting: ${devices[0].name}`);

if (!licenseKey) {
  console.log('Set DWT_LICENSE to create a scan job.');
  process.exit(0);
}

let jobUid = '';
try {
  const jobRes = await fetch(`${host}/api/device/scanners/jobs`, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
      'DWT-PRODUCT-KEY': licenseKey,
    },
    body: JSON.stringify({
      autoRun: true,
      device: devices[0].device,
      scannerFailureTimeout: 30,
      config: { IfShowUI: false, PixelType: 2, Resolution: 200, IfFeederEnabled: false },
    }),
  });
  if (!jobRes.ok) {
    throw new Error(`POST /api/device/scanners/jobs failed (${jobRes.status}): ${await jobRes.text()}`);
  }
  const job = await jobRes.json();
  jobUid = job.jobuid;

  let page = 1;
  while (true) {
    const nextRes = await fetch(
      `${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`,
      { headers: authHeaders }
    );
    if (nextRes.status === 204 || nextRes.status === 404 || nextRes.status === 410) break;
    if (!nextRes.ok) throw new Error(`GET next-page failed (${nextRes.status})`);
    const bytes = Buffer.from(await nextRes.arrayBuffer());
    if (!bytes.length) break;
    const filename = `dwt-rest-page-${page++}.jpg`;
    await fs.writeFile(filename, bytes);
    console.log(`Saved ${filename} (${bytes.length} bytes)`);
  }
} finally {
  if (jobUid) {
    await fetch(`${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
      method: 'DELETE',
      headers: authHeaders,
    }).catch(() => {});
  }
}
