import fs from 'node:fs/promises';

const host = (process.argv[2] || 'http://127.0.0.1:18622').replace(/\/+$/, '');
const productKey = process.env.DWT_LICENSE || '';
const token = process.env.DWT_TOKEN || '';
const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

const devicesRes = await fetch(`${host}/api/device/scanners?type=1008`, { headers: authHeaders });
if (!devicesRes.ok) throw new Error(`Scanner listing failed (${devicesRes.status})`);
const devices = await devicesRes.json();
if (!devices.length) process.exit(0);
if (!productKey) {
  console.log(`Found ${devices.length} scanner(s). Set DWT_LICENSE to scan.`);
  process.exit(0);
}

let jobUid = '';
try {
  const jobRes = await fetch(`${host}/api/device/scanners/jobs`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json', 'DWT-PRODUCT-KEY': productKey },
    body: JSON.stringify({
      autoRun: true,
      device: devices[0].device,
      config: { IfShowUI: false, Resolution: 200, PixelType: 2 },
      scannerFailureTimeout: 30,
    }),
  });
  if (!jobRes.ok) throw new Error(`Job creation failed (${jobRes.status})`);
  jobUid = (await jobRes.json()).jobuid;

  let page = 1;
  while (true) {
    const nextRes = await fetch(
      `${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`,
      { headers: authHeaders }
    );
    if (nextRes.status === 204 || nextRes.status === 404 || nextRes.status === 410) break;
    if (!nextRes.ok) throw new Error(`next-page failed (${nextRes.status})`);
    const bytes = Buffer.from(await nextRes.arrayBuffer());
    if (!bytes.length) break;
    await fs.writeFile(`accusoft-migrated-page-${page++}.jpg`, bytes);
  }
} finally {
  if (jobUid) {
    await fetch(`${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
      method: 'DELETE',
      headers: authHeaders,
    }).catch(() => {});
  }
}
