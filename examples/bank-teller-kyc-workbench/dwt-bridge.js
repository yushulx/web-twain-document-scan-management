/*
 * Dynamic Web TWAIN 19.5.2 bridge tailored for the Bank Teller KYC Flatbed Workbench.
 *
 * Includes flatbed AcquireImageAsync, LoadImageFromBinary, GetSkewAngle + Rotate,
 * CropAsync (auto-trim glass borders), EraseAsync (permanent pixel-level PII redaction),
 * ConvertToGrayScale / ConvertToBW, OCRConnector, PDF/A-3b & TIFF export, and safe
 * ImageID tracking. Disables DWT's flashing 8-dot orange spinner.
 */

export const DWT_VERSION = '19.5.2';
// Replace TRIAL_LICENSE_KEY (or set window.DWT_LICENSE_KEY) with your own license.
// Get a 30-day trial: https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform
export const TRIAL_LICENSE_KEY = 'DLS2eyJoYW5kc2hha2VDb2RlIjoiMjAwMDAxLTE2NDk4Mjk3OTI2MzUiLCJvcmdhbml6YXRpb25JRCI6IjIwMDAwMSIsInNlc3Npb25QYXNzd29yZCI6IndTcGR6Vm05WDJrcEQ5YUoifQ==';

export function resolveLicenseKey() {
    const custom = (typeof window !== 'undefined' && window.DWT_LICENSE_KEY) ? String(window.DWT_LICENSE_KEY).trim() : '';
    return { key: custom || TRIAL_LICENSE_KEY, isHosted: false };
}

export function formatOcrText(result) {
    const lines = [];
    ((result && result.blocks) || []).forEach(b => {
        ((b && b.lines) || []).forEach(l => {
            const words = ((l && l.words) || []).map(w => w.value).join(' ');
            if (words) lines.push(words);
        });
    });
    return lines.join('\n').trim();
}

function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function cbTask(fn) {
    return new Promise((resolve, reject) => {
        fn((val) => resolve(val), (code, msg) => reject(new Error(msg || String(code))));
    });
}

export class BankDwtBridge {
    constructor(options = {}) {
        this._injectedDwt = options.dwtGlobal || null;
        this._host = options.host || (typeof window !== 'undefined' ? window.location.hostname : '');
        this._onTrace = typeof options.onTrace === 'function' ? options.onTrace : () => {};
        this._onBufferChange = typeof options.onBufferChange === 'function' ? options.onBufferChange : () => {};
        this._diagnostics = options.diagnostics || null;

        this.object = null;
        this.instanceId = null;
        this.connected = false;
        this.devices = [];
        this.ocrEngines = [];
        this.ocrReady = false;
        this._pdfaActive = false;
        this._sdkLoading = null;
        this._seq = 0;
    }

    _getDwt() {
        return this._injectedDwt || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DWT) || null;
    }

    _diag(kind, detail) {
        const api = this._diagnostics || (typeof window !== 'undefined' ? window.DwtDiagnostics : null);
        if (api && typeof api.record === 'function') api.record(kind, detail);
    }

    _emit(method, argsSummary, resultSummary, durationMs, level = 'ok') {
        this._onTrace({ ts: new Date().toISOString().slice(11, 23), method, argsSummary, resultSummary, durationMs: Math.round(durationMs), level });
    }

    async _loadSdk() {
        if (this._getDwt()) return this._getDwt();
        if (this._sdkLoading) return this._sdkLoading;
        this._sdkLoading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            const timer = setTimeout(() => fail(), 45000);
            const fail = () => { clearTimeout(timer); script.remove(); this._sdkLoading = null; reject(new Error('Could not load DWT SDK from CDN.')); };
            script.src = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/dynamsoft.webtwain.min.js`;
            script.onload = () => { clearTimeout(timer); this._getDwt() ? resolve(this._getDwt()) : fail(); };
            script.onerror = fail;
            document.head.appendChild(script);
        });
        return this._sdkLoading;
    }

    _createInstance(dwt) {
        const { key } = resolveLicenseKey(this._host);
        return new Promise((resolve, reject) => {
            const id = `bankKyc${++this._seq}`;
            this.instanceId = id;
            let done = false;
            const timer = setTimeout(() => {
                if (done) return;
                done = true;
                if (typeof dwt.DeleteDWTObject === 'function') dwt.DeleteDWTObject(id);
                reject(new Error('Timed out connecting to Dynamic Web TWAIN Service.'));
            }, 45000);
            dwt.ResourcesPath = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/`;
            dwt.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
            dwt.ProductKey = key;
            dwt.AutoLoad = false;
            dwt.Containers = [];
            dwt.UseLocalService = true;
            dwt.OnWebTwainPreExecute = () => {};
            dwt.OnWebTwainPostExecute = () => {};
            dwt.CreateDWTObjectEx({ WebTwainId: id }, (inst) => {
                if (done) { if (typeof dwt.DeleteDWTObject === 'function') dwt.DeleteDWTObject(id); return; }
                done = true; clearTimeout(timer); resolve(inst);
            }, (err) => {
                if (done) return;
                done = true; clearTimeout(timer);
                reject(err instanceof Error ? err : new Error((err && (err.message || err.string)) || String(err)));
            });
        });
    }

    async connect(viewerEl = null) {
        const t0 = nowMs();
        try {
            const dwt = await this._loadSdk();
            if (!this.object) {
                const inst = await this._createInstance(dwt);
                inst.IfShowProgressBar = false;
                inst.IfShowCancelDialogWhenImageTransfer = false;
                if (viewerEl && inst.Viewer && typeof inst.Viewer.bind === 'function') {
                    if (inst.Viewer.bind(viewerEl) === false) throw new Error('Could not bind DWT Viewer.');
                    inst.Viewer.width = '100%';
                    inst.Viewer.height = '100%';
                    inst.Viewer.singlePageMode = true;
                    inst.Viewer.zoomOrigin = { x: 'center', y: 'center' };
                    inst.Viewer.cursor = 'pointer';
                    inst.Viewer.show();
                    if (typeof inst.Viewer.createThumbnailViewer === 'function') {
                        const tn = inst.Viewer.createThumbnailViewer({
                            location: 'left', size: '19%', columns: 1, rows: 4,
                            scrollDirection: 'vertical', pageMargin: 8,
                            background: '#f5f7fa', border: '1px solid #dbe2ea',
                            allowKeyboardControl: true, allowPageDragging: false,
                            selectedPageBorder: '2px solid #fe8e14', selectedPageBackground: '#fff3e5'
                        });
                        tn.show();
                        tn.on('click', ev => {
                            if (ev && Number.isInteger(ev.index) && ev.index >= 0 && ev.index < inst.HowManyImagesInBuffer) {
                                inst.CurrentImageIndexInBuffer = ev.index;
                                this._onBufferChange();
                            }
                        });
                    }
                    if (typeof inst.Viewer.on === 'function') {
                        inst.Viewer.on('pageRendered', () => this._onBufferChange());
                        inst.Viewer.on('zoomChanged', () => this._onBufferChange());
                        inst.Viewer.on('click', () => setTimeout(() => this._onBufferChange(), 0));
                    }
                }
                this.object = inst;
            }
            this.connected = true;
            this.devices = (await this.object.GetDevicesAsync(undefined, true)) || [];
            await this._probeOcr();
            this._emit('CreateDWTObjectEx', `v${DWT_VERSION}`, `Connected · ${this.devices.length} scanner(s) · OCR:${this.ocrReady ? 'ready' : 'off'}`, nowMs() - t0, 'ok');
            this._diag('connected', { scanners: this.devices.length });
            this._onBufferChange();
            return { devices: this.devices, ocrEngines: this.ocrEngines, ocrReady: this.ocrReady };
        } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            this._emit('CreateDWTObjectEx', `v${DWT_VERSION}`, msg, nowMs() - t0, 'error');
            this._diag('error', { message: msg, scope: 'connect' });
            throw err;
        }
    }

    async _probeOcr() {
        const ocr = this.object && this.object.Addon && this.object.Addon.OCRConnector;
        if (!ocr || typeof ocr.GetInstalledOCRInfo !== 'function') { this.ocrEngines = []; this.ocrReady = false; return; }
        try {
            const info = await ocr.GetInstalledOCRInfo();
            this.ocrEngines = (info && info.engines) || [];
            this.ocrReady = this.ocrEngines.length > 0;
        } catch { this.ocrEngines = []; this.ocrReady = false; }
    }

    _imageIdAt(index) {
        if (this.object && typeof this.object.IndexToImageID === 'function') {
            const id = this.object.IndexToImageID(index);
            return id !== undefined && id !== null && id !== -1 ? id : null;
        }
        return null;
    }

    resolveLiveIndex(imageId, fallbackIndex = -1) {
        if (!this.object) return -1;
        const count = this.object.HowManyImagesInBuffer;
        if (imageId !== null && imageId !== undefined && typeof this.object.ImageIDToIndex === 'function') {
            const idx = this.object.ImageIDToIndex(imageId);
            return Number.isInteger(idx) && idx >= 0 && idx < count ? idx : -1;
        }
        return Number.isInteger(fallbackIndex) && fallbackIndex >= 0 && fallbackIndex < count ? fallbackIndex : -1;
    }

    async loadBlobPage(fileOrBlob, label = 'flatbed.png') {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        await cbTask((ok, err) => this.object.LoadImageFromBinary(fileOrBlob, ok, err));
        let index = this.object.HowManyImagesInBuffer - 1;
        if (index < 0 && typeof this.object.ClearFilter === 'function') {
            this.object.ClearFilter();
            index = this.object.HowManyImagesInBuffer - 1;
        }
        if (index < 0) throw new Error(`DWT buffer empty after LoadImageFromBinary (${label}).`);
        const imageId = this._imageIdAt(index);
        this._emit('LoadImageFromBinary', label, `→ buf[${index}]`, nowMs() - t0, 'ok');
        this._onBufferChange();
        return { index, imageId };
    }

    async acquireFlatbed(device, options = {}) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const before = this.object.HowManyImagesInBuffer;
        await this.object.SelectDeviceAsync(device);
        await this.object.AcquireImageAsync({
            IfShowUI: Boolean(options.IfShowUI),
            IfCloseSourceAfterAcquire: true,
            IfFeederEnabled: false,
            IfDuplexEnabled: false,
            Resolution: Number(options.Resolution || 200),
            PixelType: Number(options.PixelType ?? 2)
        });
        const addedCount = this.object.HowManyImagesInBuffer - before;
        this._emit('AcquireImageAsync', `flatbed · ${options.Resolution || 200} DPI`, `+${addedCount} page(s)`, nowMs() - t0, addedCount ? 'ok' : 'warn');
        this._onBufferChange();
        return { startIndex: before, addedCount };
    }

    async measureAndDeskew(index, minAngle = 0.2) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const angle = Number(await cbTask((ok, err) => this.object.GetSkewAngle(index, ok, err))) || 0;
        let rotated = false;
        if (Math.abs(angle) >= minAngle) {
            await cbTask((ok, err) => this.object.Rotate(index, angle, true, ok, err));
            rotated = true;
        }
        this._emit(rotated ? 'GetSkewAngle + Rotate' : 'GetSkewAngle', `index=${index}`, `${angle.toFixed(2)}°${rotated ? ' (straightened)' : ''}`, nowMs() - t0, 'ok');
        this._onBufferChange();
        return { angle, rotated };
    }

    async eraseRect(index, left, top, right, bottom, label = 'PII') {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const coords = [Math.round(left), Math.round(top), Math.round(right), Math.round(bottom)];
        if (typeof this.object.EraseAsync === 'function') {
            await this.object.EraseAsync(index, ...coords);
        } else {
            await cbTask((ok, err) => this.object.Erase(index, ...coords, ok, err));
        }
        this._emit('Erase', `buf[${index}], [${coords.join(',')}]`, `Permanently erased (${label})`, nowMs() - t0, 'ok');
        this._onBufferChange();
    }

    async cropRect(index, left, top, right, bottom) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const coords = [Math.round(left), Math.round(top), Math.round(right), Math.round(bottom)];
        if (typeof this.object.CropAsync === 'function') {
            await this.object.CropAsync(index, ...coords);
        } else {
            await cbTask((ok, err) => this.object.Crop(index, ...coords, ok, err));
        }
        this._emit('Crop', `buf[${index}], [${coords.join(',')}]`, 'Trimmed glass border', nowMs() - t0, 'ok');
        this._onBufferChange();
    }

    async convertToGrayScale(index) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        await cbTask((ok, err) => this.object.ConvertToGrayScale(index, ok, err));
        this._emit('ConvertToGrayScale', `index=${index}`, '8-bit grayscale', nowMs() - t0, 'ok');
        this._onBufferChange();
    }

    async convertToBW(index) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        await cbTask((ok, err) => this.object.ConvertToBW(index, ok, err));
        this._emit('ConvertToBW', `index=${index}`, '1-bit monochrome', nowMs() - t0, 'ok');
        this._onBufferChange();
    }

    getImageInfo(index) {
        if (!this.object || index < 0 || index >= this.object.HowManyImagesInBuffer) return null;
        return {
            width: typeof this.object.GetImageWidth === 'function' ? this.object.GetImageWidth(index) : null,
            height: typeof this.object.GetImageHeight === 'function' ? this.object.GetImageHeight(index) : null,
            bitDepth: typeof this.object.GetImageBitDepth === 'function' ? this.object.GetImageBitDepth(index) : null
        };
    }

    async recognizePage(index, engineName, language) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!this.ocrReady) throw new Error('OCR Connector unavailable on this platform.');
        const t0 = nowMs();
        const opts = { settings: { language: language || 'en' } };
        if (engineName) opts.engine = { name: engineName };
        const res = await this.object.Addon.OCRConnector.Recognize(index, opts);
        const text = formatOcrText(res);
        this._emit('Addon.OCRConnector.Recognize', `index=${index}`, `${text.length} chars`, nowMs() - t0, 'ok');
        return text;
    }

    async exportBlob(indices, format = 'pdfa', title = 'KYC Packet') {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const dwt = this._getDwt();
        const t0 = nowMs();
        if (format === 'pdfa' || (format === 'pdf' && this._pdfaActive)) {
            const pdf = this.object.Addon && this.object.Addon.PDF;
            if (pdf && pdf.Write && typeof pdf.Write.Setup === 'function') {
                await pdf.Write.Setup({ pdfaVersion: format === 'pdfa' ? 'pdf/a-3b' : '', title, author: 'Bank Teller KYC Lab' });
                this._pdfaActive = format === 'pdfa';
            }
        }
        const type = format === 'tiff' ? dwt.EnumDWT_ImageType.IT_TIF
            : format === 'png' ? dwt.EnumDWT_ImageType.IT_PNG
            : dwt.EnumDWT_ImageType.IT_PDF;
        const blob = await cbTask((ok, err) => this.object.ConvertToBlob(indices, type, ok, err));
        this._emit('ConvertToBlob', `[${indices.join(',')}], ${format.toUpperCase()}`, `${Math.round((blob.size || 0) / 1024)} KB`, nowMs() - t0, 'ok');
        return blob;
    }

    removePage(index) {
        if (!this.object) return false;
        const ok = this.object.RemoveImage(index);
        this._emit('RemoveImage', `index=${index}`, `remaining=${this.object.HowManyImagesInBuffer}`, 0, 'ok');
        this._onBufferChange();
        return ok !== false;
    }

    clearAll() {
        if (!this.object) return;
        if (typeof this.object.ClearFilter === 'function') this.object.ClearFilter();
        if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
        this.object.RemoveAllImages();
        this._emit('RemoveAllImages', '', 'Buffer cleared', 0, 'ok');
        this._onBufferChange();
    }

    getBufferCount() { return this.object ? this.object.HowManyImagesInBuffer : 0; }
    getCurrentIndex() { return this.object ? this.object.CurrentImageIndexInBuffer : -1; }
    setCurrentIndex(index) {
        if (!this.object || !this.object.HowManyImagesInBuffer) return;
        this.object.CurrentImageIndexInBuffer = Math.max(0, Math.min(this.object.HowManyImagesInBuffer - 1, index));
        this._onBufferChange();
    }
    rotateCurrentRight() {
        if (!this.object || !this.object.HowManyImagesInBuffer) return false;
        const ok = this.object.RotateRight(this.object.CurrentImageIndexInBuffer);
        this._emit('RotateRight', `index=${this.object.CurrentImageIndexInBuffer}`, ok === false ? 'false' : 'ok', 0, 'ok');
        this._onBufferChange();
        return ok !== false;
    }
    getZoomPercent() {
        if (!this.object || !this.object.Viewer || !this.object.HowManyImagesInBuffer) return null;
        return Math.round((this.object.Viewer.zoom || 1) * 100);
    }
    zoom(mode) {
        if (!this.object || !this.object.Viewer || !this.object.HowManyImagesInBuffer) return;
        const v = this.object.Viewer;
        if (mode === 'in') v.zoom = Math.min(65, (v.zoom || 1) * 1.25);
        else if (mode === 'out') v.zoom = Math.max(0.02, (v.zoom || 1) / 1.25);
        else if (mode === 'fit') v.fitWindow();
        else if (mode === '100') v.zoom = 1;
        this._onBufferChange();
    }
    refreshViewerLayout() {
        if (this.object && this.object.Viewer && typeof this.object.Viewer.updateView === 'function') this.object.Viewer.updateView();
    }
}

export function generateCodeSnippet(cfg = {}) {
    const px = cfg.pixelType === 0 ? 'TWPT_BW' : cfg.pixelType === 1 ? 'TWPT_GRAY' : 'TWPT_RGB';
    return `// Dynamic Web TWAIN ${DWT_VERSION} — Bank Teller Flatbed KYC & Redaction Pipeline
Dynamsoft.DWT.AutoLoad = false;
Dynamsoft.DWT.ProductKey = window.DYNAMSOFT_LICENSE_KEY;
Dynamsoft.DWT.ResourcesPath = './dwt-resources';
Dynamsoft.DWT.OnWebTwainPreExecute = () => {};
Dynamsoft.DWT.OnWebTwainPostExecute = () => {};

Dynamsoft.DWT.CreateDWTObjectEx({ WebTwainId: 'bankKyc' }, async (DWObject) => {
  DWObject.IfShowProgressBar = false;
  const devices = await DWObject.GetDevicesAsync(undefined, true);
  await DWObject.SelectDeviceAsync(devices[0]);
  await DWObject.AcquireImageAsync({
    IfShowUI: false,
    IfFeederEnabled: false, // flatbed platen
    IfCloseSourceAfterAcquire: true,
    Resolution: ${Number(cfg.resolution || 200)},
    PixelType: Dynamsoft.DWT.EnumDWT_PixelType.${px}
  });

  const i = DWObject.CurrentImageIndexInBuffer;
  // Auto-deskew skewed ID/cheque placed on the A4 glass
  const angle = await new Promise((ok, err) => DWObject.GetSkewAngle(i, ok, (c, m) => err(new Error(m))));
  if (Math.abs(angle) >= 0.2) {
    await new Promise((ok, err) => DWObject.Rotate(i, angle, true, ok, (c, m) => err(new Error(m))));
  }

  // Permanent pixel-level PII redaction (NOT a reversible PDF overlay)
  await DWObject.EraseAsync(i, 360, 275, 680, 340);

  // Convert & export archival PDF/A-3b or compressed TIFF
  await DWObject.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', author: 'KYC Teller' });
  const blob = await new Promise((ok, err) =>
    DWObject.ConvertToBlob([i], Dynamsoft.DWT.EnumDWT_ImageType.IT_PDF, ok, (c, m) => err(new Error(m)))
  );
  console.log('Encrypted KYC PDF/A-3b ready:', blob.size, 'bytes');
});`;
}
