const DWT_VERSION = '19.5.2';
let dwt = null;

const statusEl = document.getElementById('status');

async function ensureDwt() {
  if (dwt) return dwt;
  const key = document.getElementById('licenseKey').value.trim();
  if (!key) throw new Error('Enter a DWT product key first.');
  window.Dynamsoft.DWT.AutoLoad = false;
  window.Dynamsoft.DWT.ProductKey = key;
  window.Dynamsoft.DWT.ResourcesPath = `https://unpkg.com/dwt@${DWT_VERSION}/dist/`;
  window.Dynamsoft.DWT.Containers = [{ ContainerId: 'dwt-viewer', Width: '100%', Height: '460px' }];

  return new Promise((resolve, reject) => {
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainReady', () => {
      dwt = window.Dynamsoft.DWT.GetWebTwain('dwt-viewer');
      resolve(dwt);
    });
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainError', reject);
    window.Dynamsoft.DWT.Load();
  });
}

document.getElementById('scanBtn').addEventListener('click', async () => {
  try {
    const instance = await ensureDwt();
    await instance.SelectSourceAsync();
    await instance.AcquireImageAsync({ IfShowUI: false, IfCloseSourceAfterAcquire: true, Resolution: 200 });
    statusEl.textContent = `Pages in buffer: ${instance.HowManyImagesInBuffer}`;
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
});

document.getElementById('redactBtn').addEventListener('click', async () => {
  try {
    const instance = await ensureDwt();
    if (!instance.HowManyImagesInBuffer) throw new Error('Scan or load a page first.');
    const idx = instance.CurrentImageIndexInBuffer;
    const w = instance.GetImageWidth(idx);
    const h = instance.GetImageHeight(idx);
    await instance.EraseAsync(idx, Math.round(w * 0.55), Math.round(h * 0.08), Math.round(w * 0.94), Math.round(h * 0.22));
    statusEl.textContent = `Permanently erased header PII region on page ${idx + 1}.`;
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
});

document.getElementById('exportBtn').addEventListener('click', async () => {
  try {
    const instance = await ensureDwt();
    if (!instance.HowManyImagesInBuffer) throw new Error('No pages to export.');
    if (instance.Addon?.PDF?.Write?.Setup) {
      instance.Addon.PDF.Write.Setup({
        version: 'pdf/a-3b',
        title: 'Redacted Archival Document',
        author: 'Enterprise Capture Workstation',
        subject: 'PDF/A-3b Visual Layer (pair ZUGFeRD XML server-side)',
      });
    }
    const indices = Array.from({ length: instance.HowManyImagesInBuffer }, (_, i) => i);
    const blob = await new Promise((resolve, reject) => {
      instance.ConvertToBlob(indices, window.Dynamsoft.DWT.EnumDWT_ImageType.IT_PDF, resolve, (_c, m) => reject(new Error(m)));
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'redacted-pdfa-3b.pdf';
    a.click();
    URL.revokeObjectURL(url);
    statusEl.textContent = `Exported ${blob.size} bytes (PDF/A-3b visual layer).`;
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
});
