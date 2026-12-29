const DWT_VERSION = '19.5.2';
let dwt = null;

function isLinuxClient() {
  const ua = navigator.userAgent || '';
  return /Linux/i.test(ua) && !/Android/i.test(ua);
}

async function ensureDwt() {
  if (dwt) return dwt;
  const key = document.getElementById('licenseKey').value.trim();
  if (!key) throw new Error('Enter a DWT product key first.');
  window.Dynamsoft.DWT.AutoLoad = false;
  window.Dynamsoft.DWT.ProductKey = key;
  window.Dynamsoft.DWT.ResourcesPath = `https://unpkg.com/dwt@${DWT_VERSION}/dist/`;
  window.Dynamsoft.DWT.Containers = [{ ContainerId: 'dwt-viewer', Width: '100%', Height: '400px' }];

  return new Promise((resolve, reject) => {
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainReady', () => {
      dwt = window.Dynamsoft.DWT.GetWebTwain('dwt-viewer');
      resolve(dwt);
    });
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainError', reject);
    window.Dynamsoft.DWT.Load();
  });
}

async function runMultiEngineOcr(instance, index, linuxEndpoint) {
  const connector = instance.Addon?.OCRConnector;
  if (!isLinuxClient() && connector) {
    if (typeof connector.DetectText === 'function') return connector.DetectText(index);
    if (typeof connector.Recognize === 'function') return connector.Recognize(index);
  }
  const blob = await new Promise((resolve, reject) => {
    instance.ConvertToBlob([index], window.Dynamsoft.DWT.EnumDWT_ImageType.IT_PNG, resolve, (_c, m) => reject(new Error(m)));
  });
  const form = new FormData();
  form.append('file', blob, 'page.png');
  const res = await fetch(linuxEndpoint, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Linux OCR fallback failed (${res.status})`);
  return res.json();
}

document.getElementById('scanOcrBtn').addEventListener('click', async () => {
  const out = document.getElementById('output');
  try {
    const instance = await ensureDwt();
    await instance.SelectSourceAsync();
    await instance.AcquireImageAsync({ IfShowUI: false, IfCloseSourceAfterAcquire: true, Resolution: 200 });
    const linuxUrl = document.getElementById('linuxUrl').value.trim();
    const result = await runMultiEngineOcr(instance, instance.CurrentImageIndexInBuffer, linuxUrl);
    out.textContent = JSON.stringify(result, null, 2);
  } catch (err) {
    out.textContent = err.message || String(err);
  }
});
