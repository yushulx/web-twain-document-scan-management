import { useEffect, useRef, useState } from 'react';
import Dynamsoft, { type DwtDevice, type DwtInstance } from 'dwt';

const CONTAINER_ID = 'dwtcontrolContainer';

interface DwtScannerProps {
  productKey: string;
}

export default function DwtScanner({ productKey }: DwtScannerProps) {
  const dwObjectRef = useRef<DwtInstance | null>(null);
  const [devices, setDevices] = useState<DwtDevice[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [status, setStatus] = useState<string>('Initializing Dynamic Web TWAIN...');
  const [busy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;

    Dynamsoft.DWT.AutoLoad = false;
    Dynamsoft.DWT.ProductKey = productKey;
    Dynamsoft.DWT.ResourcesPath = `${import.meta.env.BASE_URL}dwt-resources`;
    Dynamsoft.DWT.Containers = [
      { ContainerId: CONTAINER_ID, Width: '100%', Height: '560px' },
    ];

    const onReady = async () => {
      if (cancelled) return;
      const dwt = Dynamsoft.DWT.GetWebTwain(CONTAINER_ID);
      if (!dwt) return;
      dwObjectRef.current = dwt;

      try {
        const list = await dwt.GetDevicesAsync();
        if (cancelled) return;
        setDevices(list);
        setSelectedIndex(0);
        setStatus(list.length ? `Found ${list.length} scanner(s).` : 'Service ready. No scanners found.');
      } catch (err) {
        if (!cancelled) {
          setStatus(`Device discovery failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    };

    const onError = (_errCode: number, errString: string) => {
      if (!cancelled) setStatus(`DWT error: ${errString}`);
    };

    Dynamsoft.DWT.RegisterEvent('OnWebTwainReady', onReady);
    Dynamsoft.DWT.RegisterEvent('OnWebTwainError', onError);
    Dynamsoft.DWT.Load();

    return () => {
      cancelled = true;
      dwObjectRef.current = null;
      Dynamsoft.DWT.UnregisterEvent('OnWebTwainReady', onReady);
      Dynamsoft.DWT.UnregisterEvent('OnWebTwainError', onError);
      Dynamsoft.DWT.Unload();
    };
  }, [productKey]);

  async function handleScan() {
    const dwt = dwObjectRef.current;
    const device = devices[selectedIndex];
    if (!dwt || !device) return;

    setBusy(true);
    try {
      await dwt.SelectDeviceAsync(device);
      await dwt.AcquireImageAsync({
        IfShowUI: false,
        IfCloseSourceAfterAcquire: true,
        Resolution: 200,
        PixelType: Dynamsoft.DWT.EnumDWT_PixelType.TWPT_RGB,
      });
      setStatus(`Total pages in buffer: ${dwt.HowManyImagesInBuffer}`);
    } catch (err) {
      setStatus(`Scan failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  function handleLoadLocal() {
    const dwt = dwObjectRef.current;
    if (!dwt) return;
    dwt.IfShowFileDialog = true;
    dwt.Addon.PDF.SetReaderOptions({
      convertMode: Dynamsoft.DWT.EnumDWT_ConvertMode.CM_RENDERALL,
      renderOptions: { renderDPI: 200 },
    });
    dwt.LoadImageEx(
      '',
      Dynamsoft.DWT.EnumDWT_ImageType.IT_ALL,
      () => setStatus(`Total pages in buffer: ${dwt.HowManyImagesInBuffer}`),
      (_code, message) => setStatus(`Load failed: ${message}`)
    );
  }

  return (
    <section style={{ maxWidth: 960, margin: '0 auto', padding: 16 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <select
          aria-label="Select scanner"
          value={selectedIndex}
          onChange={(e) => setSelectedIndex(Number(e.target.value))}
          disabled={busy || devices.length === 0}
        >
          {devices.length === 0 ? (
            <option value={0}>No scanners detected</option>
          ) : (
            devices.map((device, index) => (
              <option key={device.displayName} value={index}>
                {device.displayName}
              </option>
            ))
          )}
        </select>
        <button type="button" onClick={handleScan} disabled={busy || devices.length === 0}>
          Scan
        </button>
        <button type="button" onClick={handleLoadLocal} disabled={busy || !dwObjectRef.current}>
          Load image / PDF
        </button>
      </div>
      <p role="status" aria-live="polite">{status}</p>
      <div id={CONTAINER_ID} />
    </section>
  );
}
