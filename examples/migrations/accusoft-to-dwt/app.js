const DWT_VERSION = '19.5.2';
let dwtObject = null;
let devices = [];

const licenseEl = document.getElementById('licenseKey');
const selectEl = document.getElementById('sources');
const dropBlanksEl = document.getElementById('dropBlanks');
const statusEl = document.getElementById('status');

async function initDwt(productKey) {
  window.Dynamsoft.DWT.AutoLoad = false;
  window.Dynamsoft.DWT.ProductKey = productKey;
  window.Dynamsoft.DWT.ResourcesPath = `https://unpkg.com/dwt@${DWT_VERSION}/dist/`;
  window.Dynamsoft.DWT.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
  window.Dynamsoft.DWT.Containers = [{ ContainerId: 'dwt-viewer', Width: '100%', Height: '420px' }];

  return new Promise((resolve, reject) => {
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainReady', () => {
      dwtObject = window.Dynamsoft.DWT.GetWebTwain('dwt-viewer');
      resolve(dwtObject);
    });
    window.Dynamsoft.DWT.RegisterEvent('OnWebTwainError', (err) => reject(err));
    window.Dynamsoft.DWT.Load();
  });
}

document.getElementById('scanBtn').addEventListener('click', async () => {
  try {
    const key = licenseEl.value.trim();
    if (!key) throw new Error('Enter a DWT product key.');
    const dwt = dwtObject || (await initDwt(key));
    if (!devices.length) {
      devices = await dwt.GetDevicesAsync(
        window.Dynamsoft.DWT.EnumDWT_DeviceType.TWAINSCANNER |
          window.Dynamsoft.DWT.EnumDWT_DeviceType.TWAINX64SCANNER |
          window.Dynamsoft.DWT.EnumDWT_DeviceType.WIASCANNER |
          window.Dynamsoft.DWT.EnumDWT_DeviceType.ESCLSCANNER
      );
      selectEl.innerHTML = '';
      devices.forEach((d, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = d.displayName;
        selectEl.add(opt);
      });
    }
    const chosen = devices[Number(selectEl.value || 0)];
    if (!chosen) throw new Error('No scanner detected.');
    await dwt.SelectDeviceAsync(chosen);
    await dwt.AcquireImageAsync({
      IfShowUI: false,
      IfCloseSourceAfterAcquire: true,
      IfFeederEnabled: true,
      IfDuplexEnabled: false,
      Resolution: 200,
      PixelType: window.Dynamsoft.DWT.EnumDWT_PixelType.TWPT_RGB,
    });
    if (dropBlanksEl.checked) {
      for (let i = dwt.HowManyImagesInBuffer - 1; i >= 0; i--) {
        if (await dwt.IsBlankImageAsync(i)) dwt.RemoveImage(i);
      }
    }
    statusEl.textContent = `Ready. Pages in buffer: ${dwt.HowManyImagesInBuffer}`;
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
});
