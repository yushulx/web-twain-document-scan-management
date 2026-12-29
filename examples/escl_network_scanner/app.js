const DWT_VERSION = '19.5.2';
const ESCL_MASK = 0x200;
const HYBRID_MASK = 0x10 | 0x20 | 0x40 | 0x80 | 0x100 | 0x200;

const modeEl = document.getElementById('mode');
const hostEl = document.getElementById('serviceHost');
const licenseEl = document.getElementById('licenseKey');
const tokenEl = document.getElementById('accessToken');
const sourcesEl = document.getElementById('sources');
const esclOnlyEl = document.getElementById('esclOnly');
const feederEl = document.getElementById('useFeeder');
const resEl = document.getElementById('resolution');
const statusEl = document.getElementById('status');
const viewerEl = document.getElementById('viewer');
const discoverBtn = document.getElementById('discoverBtn');
const scanBtn = document.getElementById('scanBtn');

let dwObject = null;
let jsDevices = [];
let restDevices = [];

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.style.color = isError ? '#b42318' : '#306877';
}

function getAuthHeaders(extra = {}) {
  const headers = { ...extra };
  const token = tokenEl.value.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function ensureJsSdk(license) {
  if (dwObject) return Promise.resolve(dwObject);
  return new Promise((resolve, reject) => {
    window.Dynamsoft.DWT.ResourcesPath = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/`;
    window.Dynamsoft.DWT.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
    window.Dynamsoft.DWT.ProductKey = license;
    window.Dynamsoft.DWT.CreateDWTObjectEx(
      { WebTwainId: 'esclScanner' },
      (obj) => {
        dwObject = obj;
        viewerEl.innerHTML = '';
        obj.Viewer.bind(viewerEl);
        obj.Viewer.width = '100%';
        obj.Viewer.height = '440px';
        obj.Viewer.show();
        resolve(obj);
      },
      (err) => reject(new Error(err?.message || String(err)))
    );
  });
}

discoverBtn.addEventListener('click', async () => {
  const mask = esclOnlyEl.checked ? ESCL_MASK : HYBRID_MASK;
  const license = licenseEl.value.trim();
  sourcesEl.innerHTML = '';

  try {
    if (modeEl.value === 'js') {
      if (!license) return setStatus('Enter a DWT product key for JS SDK mode.', true);
      const dwt = await ensureJsSdk(license);
      jsDevices = await dwt.GetDevicesAsync(mask, true);
      jsDevices.forEach((d, idx) => {
        const opt = document.createElement('option');
        opt.textContent = d.displayName;
        opt.value = String(idx);
        sourcesEl.add(opt);
      });
      setStatus(`JS SDK found ${jsDevices.length} scanner(s).`);
    } else {
      const host = hostEl.value.trim().replace(/\/+$/, '');
      const res = await fetch(`${host}/api/device/scanners?type=${mask}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`GET /api/device/scanners failed (${res.status})`);
      restDevices = await res.json();
      restDevices.forEach((d) => {
        const opt = document.createElement('option');
        opt.textContent = d.name;
        opt.value = d.device;
        sourcesEl.add(opt);
      });
      setStatus(`REST API found ${restDevices.length} scanner(s).`);
    }
  } catch (err) {
    setStatus(err.message, true);
  }
});

scanBtn.addEventListener('click', async () => {
  const license = licenseEl.value.trim();
  if (!license) return setStatus('Enter a DWT product key first.', true);
  if (!sourcesEl.value) return setStatus('Discover and select a scanner first.', true);

  const config = {
    IfShowUI: false,
    IfCloseSourceAfterAcquire: true,
    IfFeederEnabled: feederEl.checked,
    Resolution: parseInt(resEl.value, 10),
    PixelType: 2,
  };

  try {
    if (modeEl.value === 'js') {
      const dwt = await ensureJsSdk(license);
      await dwt.SelectDeviceAsync(jsDevices[Number(sourcesEl.value)]);
      await dwt.AcquireImageAsync(config);
      setStatus(`Scan complete. Pages in buffer: ${dwt.HowManyImagesInBuffer}`);
    } else {
      const host = hostEl.value.trim().replace(/\/+$/, '');
      let jobUid = '';
      try {
        const jobRes = await fetch(`${host}/api/device/scanners/jobs`, {
          method: 'POST',
          headers: getAuthHeaders({
            'Content-Type': 'application/json',
            'DWT-PRODUCT-KEY': license,
          }),
          body: JSON.stringify({
            autoRun: true,
            device: sourcesEl.value,
            config,
            scannerFailureTimeout: 30,
          }),
        });
        if (!jobRes.ok) throw new Error(`Create job failed (${jobRes.status})`);
        const job = await jobRes.json();
        jobUid = job.jobuid;

        viewerEl.innerHTML = '';
        let count = 0;
        while (true) {
          const pageRes = await fetch(
            `${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`,
            { headers: getAuthHeaders() }
          );
          if (pageRes.status === 204 || pageRes.status === 404 || pageRes.status === 410) break;
          if (!pageRes.ok) throw new Error(`Fetch page failed (${pageRes.status})`);
          const blob = await pageRes.blob();
          if (!blob.size) break;
          const img = document.createElement('img');
          img.src = URL.createObjectURL(blob);
          img.alt = `Scanned page ${++count}`;
          viewerEl.appendChild(img);
        }
        setStatus(`REST API scan complete. Pages received: ${count}`);
      } finally {
        if (jobUid) {
          await fetch(`${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    setStatus(err.message, true);
  }
});
