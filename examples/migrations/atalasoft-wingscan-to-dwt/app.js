const DWT_VERSION = '19.5.2';
let dwt = null;

function initDwt(productKey) {
  window.Dynamsoft.DWT.AutoLoad = false;
  window.Dynamsoft.DWT.ProductKey = productKey;
  window.Dynamsoft.DWT.ResourcesPath = `https://unpkg.com/dwt@${DWT_VERSION}/dist/`;
  window.Dynamsoft.DWT.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
  window.Dynamsoft.DWT.Containers = [{ ContainerId: 'dwt-viewer', Width: '100%', Height: '420px' }];

  return new Promise((resolve, reject) => {
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainReady', () => {
      dwt = window.Dynamsoft.DWT.GetWebTwain('dwt-viewer');
      resolve(dwt);
    });
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainError', (err) => reject(err));
    window.Dynamsoft.DWT.Load();
  });
}

document.getElementById('scanUploadBtn').addEventListener('click', async () => {
  const statusEl = document.getElementById('status');
  try {
    const key = document.getElementById('licenseKey').value.trim();
    const uploadUrl = document.getElementById('uploadUrl').value.trim();
    if (!key) throw new Error('Enter a DWT product key.');

    const instance = dwt || (await initDwt(key));
    const devices = await instance.GetDevicesAsync();
    if (!devices.length) throw new Error('No scanners found.');

    await instance.SelectDeviceAsync(devices[0]);
    await instance.AcquireImageAsync({
      IfShowUI: false,
      IfCloseSourceAfterAcquire: true,
      IfFeederEnabled: true,
      IfDuplexEnabled: true,
      Resolution: 200,
    });

    const indices = Array.from({ length: instance.HowManyImagesInBuffer }, (_, i) => i);
    const pdfBlob = await new Promise((resolve, reject) => {
      instance.ConvertToBlob(indices, window.Dynamsoft.DWT.EnumDWT_ImageType.IT_PDF, resolve, (_c, m) => reject(new Error(m)));
    });

    const form = new FormData();
    form.append('file', pdfBlob, 'wingscan-migrated-batch.pdf');
    const res = await fetch(uploadUrl, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    const result = await res.json();
    statusEl.textContent = `Uploaded ${result.bytes} bytes -> ${result.storedName}`;
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
});
