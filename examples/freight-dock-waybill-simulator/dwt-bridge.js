/*
 * Dynamic Web TWAIN 19.5.2 bridge for Freight Dock Waybill Scanner Bay.
 */

import { DBR_JS_VERSION, detectDwtBarcodeIssue, decodeBlobWithDbrJs } from './dbr-fallback.js';

export const DWT_VERSION = '19.5.2';
// Replace TRIAL_LICENSE_KEY (or set window.DWT_LICENSE_KEY) with your own license.
// Get a 30-day trial: https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform
export const TRIAL_LICENSE_KEY = 'DLS2eyJoYW5kc2hha2VDb2RlIjoiMjAwMDAxLTE2NDk4Mjk3OTI2MzUiLCJvcmdhbml6YXRpb25JRCI6IjIwMDAwMSIsInNlc3Npb25QYXNzd29yZCI6IndTcGR6Vm05WDJrcEQ5YUoifQ==';

export function resolveLicenseKey() {
    const custom = (typeof window !== 'undefined' && window.DWT_LICENSE_KEY) ? String(window.DWT_LICENSE_KEY).trim() : '';
    return { key: custom || TRIAL_LICENSE_KEY, isHosted: false };
}
const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const cb = (fn) => new Promise((res, rej) => fn(res, (c, m) => rej(new Error(m || String(c)))));
const fmtOcr = (res) => { const out = []; ((res && res.blocks) || []).forEach(b => ((b && b.lines) || []).forEach(l => { const w = ((l && l.words) || []).map(x => x.value).join(' '); if (w) out.push(w); })); return out.join('\n').trim(); };

export class FreightDwtBridge {
    constructor(opts = {}) {
        this._injectedDwt = opts.dwtGlobal || null; this._injectedDbr = opts.dbrGlobal || null;
        this._host = opts.host || (typeof window !== 'undefined' ? window.location.hostname : '');
        this._onTrace = typeof opts.onTrace === 'function' ? opts.onTrace : () => {};
        this._onBufferChange = typeof opts.onBufferChange === 'function' ? opts.onBufferChange : () => {};
        this.object = null; this.connected = false; this.devices = []; this.ocrEngines = []; this.ocrReady = false;
        this._brReady = false; this._dbrFallback = typeof opts.dbrFallback === 'function' ? opts.dbrFallback : null; this._useDbrJsFallback = false; this._dbrFallbackReason = ''; this._seq = 0; this._sdkLoading = null; this._activeFilterTag = ''; this.thumbnails = null;
    }
    _getDwt() { return this._injectedDwt || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DWT) || null; }
    _getDbr() { return this._injectedDbr || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DBR) || null; }
    _emit(m, a, r, ms, lvl = 'ok') { this._onTrace({ ts: new Date().toISOString().slice(11, 23), method: m, argsSummary: a, resultSummary: r, durationMs: Math.round(ms), level: lvl }); }
    async _loadSdk() {
        if (this._getDwt()) return this._getDwt();
        if (this._sdkLoading) return this._sdkLoading;
        this._sdkLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/dynamsoft.webtwain.min.js`; s.onload = () => this._getDwt() ? res(this._getDwt()) : rej(new Error('DWT missing')); s.onerror = () => { this._sdkLoading = null; rej(new Error('DWT load failed')); }; document.head.appendChild(s); });
        return this._sdkLoading;
    }
    async connect(viewerEl = null) {
        const t0 = nowMs(); const dwt = await this._loadSdk();
        if (!this.object) {
            dwt.ResourcesPath = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/`;
            dwt.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
            dwt.ProductKey = resolveLicenseKey(this._host).key;
            dwt.AutoLoad = false; dwt.Containers = []; dwt.UseLocalService = true;
            dwt.OnWebTwainPreExecute = () => {}; dwt.OnWebTwainPostExecute = () => {};
            this.object = await new Promise((res, rej) => dwt.CreateDWTObjectEx({ WebTwainId: `freight${++this._seq}` }, res, e => rej(new Error(e.message || String(e)))));
            this.object.IfShowProgressBar = false; this.object.IfShowCancelDialogWhenImageTransfer = false;
            if (viewerEl && this.object.Viewer?.bind) {
                this.object.Viewer.bind(viewerEl); this.object.Viewer.width = '100%'; this.object.Viewer.height = '100%'; this.object.Viewer.singlePageMode = true; this.object.Viewer.show();
                this.thumbnails = this.object.Viewer.createThumbnailViewer?.({ location: 'left', size: '19%', columns: 1, rows: 4, selectedPageBorder: '2px solid #f59e0b', selectedPageBackground: '#fffbeb' }) || null;
                this.thumbnails?.show(); this.thumbnails?.on('click', ev => { if (ev && Number.isInteger(ev.index)) { this.object.CurrentImageIndexInBuffer = ev.index; this._onBufferChange(); } });
                this.object.Viewer.on?.('pageRendered', () => this._onBufferChange());
                this.object.Viewer.on?.('zoomChanged', () => this._onBufferChange());
            }
        }
        this.connected = true;
        this.devices = (await this.object.GetDevicesAsync(undefined, true)) || [];
        try { const info = await this.object.Addon.OCRConnector.GetInstalledOCRInfo(); this.ocrEngines = info?.engines || []; this.ocrReady = this.ocrEngines.length > 0; } catch { this.ocrEngines = []; this.ocrReady = false; }
        this._emit('CreateDWTObjectEx', `v${DWT_VERSION}`, `Connected · ${this.devices.length} scanner(s)`, nowMs() - t0);
        this._onBufferChange();
        return { devices: this.devices, ocrEngines: this.ocrEngines, ocrReady: this.ocrReady };
    }
    _imageIdAt(idx) { return typeof this.object?.IndexToImageID === 'function' ? this.object.IndexToImageID(idx) : null; }
    resolveLiveIndex(id, fb = -1) {
        if (!this.object) return -1; const c = this.object.HowManyImagesInBuffer;
        if (id !== null && id !== undefined && typeof this.object.ImageIDToIndex === 'function') { const i = this.object.ImageIDToIndex(id); return i >= 0 && i < c ? i : -1; }
        return fb >= 0 && fb < c ? fb : -1;
    }
    async loadBlobPage(file, label) { const t0 = nowMs(); await cb((ok, err) => this.object.LoadImageFromBinary(file, ok, err)); const idx = this.object.HowManyImagesInBuffer - 1; this._emit('LoadImageFromBinary', label, `→ buf[${idx}]`, nowMs() - t0); this._onBufferChange(); return { index: idx, imageId: this._imageIdAt(idx) }; }
    async isBlank(idx) { const b = Boolean(await this.object.IsBlankImageAsync(idx)); this._emit('IsBlankImageAsync', `index=${idx}`, String(b), 0); return b; }
    async deskew(idx) { const a = Number(await cb((ok, err) => this.object.GetSkewAngle(idx, ok, err))) || 0; if (Math.abs(a) >= 0.2) await cb((ok, err) => this.object.Rotate(idx, a, true, ok, err)); this._emit('GetSkewAngle + Rotate', `index=${idx}`, `${a.toFixed(1)}°`, 0); return a; }
    async trimSprocketHoles(idx) {
        const w = this.object.GetImageWidth(idx), h = this.object.GetImageHeight(idx);
        const mx = Math.round(w * 0.068);
        await this.object.CropAsync(idx, mx, 0, w - mx, h);
        this._emit('CropAsync (Trim Sprockets)', `buf[${idx}]`, `Removed ${mx}px L/R tractor margins`, 0);
        this._onBufferChange();
    }
    get usingDbrJsFallback() { return this._useDbrJsFallback; }
    async _exportPagePngBlobSilent(idx) { return cb((ok, err) => this.object.ConvertToBlob([idx], this._getDwt().EnumDWT_ImageType.IT_PNG, ok, err)); }
    async _decodeViaDbrJs(idx, reason = '') {
        const t0 = nowMs();
        try {
            const blob = await this._exportPagePngBlobSilent(idx);
            const licenseKey = resolveLicenseKey(this._host).key;
            const results = this._dbrFallback ? await this._dbrFallback(blob, { index: idx, licenseKey }) : await decodeBlobWithDbrJs(blob, licenseKey);
            this._emit('DBR JS CaptureVisionRouter.capture', `index=${idx} (fallback)`, results.map(x => x.text).join(', ') || '0', nowMs() - t0);
            return { ok: true, results, engine: 'dbr-js', fallbackReason: reason || this._dbrFallbackReason };
        } catch (e) {
            const msg = String(e.message || e);
            this._emit('DBR JS CaptureVisionRouter.capture', `index=${idx} (fallback failed)`, msg, nowMs() - t0, 'warn');
            return { ok: false, error: msg, results: [], engine: 'dbr-js' };
        }
    }
    async decodeBarcodes(idx) {
        if (!this.object) return { ok: false, results: [] };
        if (this._useDbrJsFallback) return this._decodeViaDbrJs(idx);
        const reader = this.object?.Addon?.BarcodeReader;
        if (!reader || typeof reader.decode !== 'function') {
            this._emit('Addon.BarcodeReader.decode', `index=${idx}`, `Addon unavailable — switching to DBR JS ${DBR_JS_VERSION} fallback`, 0, 'warn');
            this._useDbrJsFallback = true; this._dbrFallbackReason = 'Addon unavailable';
            return this._decodeViaDbrJs(idx, 'Addon unavailable');
        }
        try {
            if (!this._brReady && reader.getRuntimeSettings) {
                const s = await reader.getRuntimeSettings('balance'); const dbr = this._getDbr();
                if (dbr?.EnumBarcodeFormat?.BF_ONED) s.barcodeFormatIds = dbr.EnumBarcodeFormat.BF_ONED;
                if (reader.updateRuntimeSettings) await reader.updateRuntimeSettings(s);
                this._brReady = true;
            }
            const raw = (await reader.decode(idx)) || [];
            const results = raw.map(r => ({ text: String(r.barcodeText || '').trim(), format: r.barcodeFormatString || '' })).filter(x => x.text);
            const issue = detectDwtBarcodeIssue(raw, results);
            if (issue.issue) {
                this._emit('Addon.BarcodeReader.decode', `index=${idx}`, `${issue.reason} — switching to DBR JS ${DBR_JS_VERSION} fallback`, 0, 'warn');
                this._useDbrJsFallback = true; this._dbrFallbackReason = issue.reason;
                return this._decodeViaDbrJs(idx, issue.reason);
            }
            this._emit('Addon.BarcodeReader.decode', `index=${idx}`, results.map(x => x.text).join(', ') || '0', 0);
            return { ok: true, results, engine: 'dwt' };
        } catch (e) {
            const msg = String(e.message || e);
            this._emit('Addon.BarcodeReader.decode', `index=${idx}`, `${msg} — switching to DBR JS ${DBR_JS_VERSION} fallback`, 0, 'warn');
            this._useDbrJsFallback = true; this._dbrFallbackReason = msg;
            return this._decodeViaDbrJs(idx, msg);
        }
    }
    tagPage(idx, tag) { this.object.TagImages([idx], tag); this._emit('TagImages', `[${idx}], "${tag}"`, 'ok', 0); }
    get activeFilterTag() { return this._activeFilterTag; }
    filterByTag(tag) {
        if (!this.object) return { ok: false, count: 0, error: 'DWT not connected' };
        const prev = this._activeFilterTag;
        if (!tag) {
            this._activeFilterTag = '';
            const ok = typeof this.object.ClearFilter === 'function' ? this.object.ClearFilter() !== false : true;
            if (!ok) this._activeFilterTag = prev;
            if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
            this.refreshViewerLayout();
            this._onBufferChange();
            return { ok, count: this.getBufferCount(), error: ok ? '' : (this.object.ErrorString || '') };
        }
        this._activeFilterTag = tag;
        const ok = typeof this.object.FilterImagesByTag === 'function' ? this.object.FilterImagesByTag(tag) !== false : false;
        if (!ok) this._activeFilterTag = prev;
        else {
            if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
            this.refreshViewerLayout();
        }
        this._onBufferChange();
        return { ok, count: this.getBufferCount(), error: ok ? '' : (this.object.ErrorString || `No pages tagged "${tag}"`) };
    }
    getTagCounts() {
        const counts = new Map();
        if (!this.object) return { total: 0, counts };
        const total = this.getBufferCount();
        if (typeof this.object.GetTagListByIndex === 'function') {
            for (let i = 0; i < total; i++) {
                try { (this.object.GetTagListByIndex(i) || []).forEach(t => { if (t) counts.set(t, (counts.get(t) || 0) + 1); }); } catch { /* ignore */ }
            }
        }
        return { total, counts };
    }
    removePage(idx) { this.object.RemoveImage(idx); this._onBufferChange(); }
    clearAll() { if (!this.object) return; this._activeFilterTag = ''; this.object.ClearFilter?.(); this.object.SetDefaultTag?.(''); this.object.RemoveAllImages(); this._onBufferChange(); }
    async recognize(idx, eng, lang) { if (!this.ocrReady) return ''; const r = await this.object.Addon.OCRConnector.Recognize(idx, { engine: eng ? { name: eng } : undefined, settings: { language: lang || 'en' } }); const t = fmtOcr(r); this._emit('OCRConnector.Recognize', `index=${idx}`, `${t.length} chars`, 0); return t; }
    async exportPdfA(indices, title) { await this.object.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', title, author: 'Dock WMS' }); const b = await cb((ok, err) => this.object.ConvertToBlob(indices, this._getDwt().EnumDWT_ImageType.IT_PDF, ok, err)); this._emit('ConvertToBlob (PDF/A)', `[${indices.join(',')}]`, `${Math.round(b.size / 1024)} KB`, 0); return b; }
    async exportPng(idx) { return cb((ok, err) => this.object.ConvertToBlob([idx], this._getDwt().EnumDWT_ImageType.IT_PNG, ok, err)); }
    getBufferCount() { return this.object ? this.object.HowManyImagesInBuffer : 0; }
    getCurrentIndex() { return this.object ? this.object.CurrentImageIndexInBuffer : -1; }
    setCurrentIndex(i) { if (this.object?.HowManyImagesInBuffer) { this.object.CurrentImageIndexInBuffer = Math.max(0, Math.min(this.object.HowManyImagesInBuffer - 1, i)); this._onBufferChange(); } }
    getZoomPercent() { return (this.object?.Viewer && this.object.HowManyImagesInBuffer) ? Math.round((this.object.Viewer.zoom || 1) * 100) : null; }
    zoom(m) { if (!this.object?.Viewer || !this.object.HowManyImagesInBuffer) return; const v = this.object.Viewer; if (m === 'in') v.zoom = Math.min(65, (v.zoom || 1) * 1.25); else if (m === 'out') v.zoom = Math.max(0.02, (v.zoom || 1) / 1.25); else if (m === 'fit') v.fitWindow(); this._onBufferChange(); }
    refreshViewerLayout() {
        this.object?.Viewer?.updateView?.();
        try { this.thumbnails?.updateView?.(); } catch { /* ignore */ }
    }
}

export function generateCodeSnippet() {
    return `// Dynamic Web TWAIN ${DWT_VERSION} — Freight Dock Waybill & WMS Multipart Push
Dynamsoft.DWT.OnWebTwainPreExecute = () => {};
Dynamsoft.DWT.OnWebTwainPostExecute = () => {};

// 1. Trim tractor-feed sprocket margins with CropAsync
const w = DWObject.GetImageWidth(i), h = DWObject.GetImageHeight(i), m = Math.round(w * 0.068);
await DWObject.CropAsync(i, m, 0, w - m, h);

// 2. Decode GS1-128 / Code 128 tracking & PATCH separators
const codes = await DWObject.Addon.BarcodeReader.decode(i);

// 3. Build multipart/form-data per shipment (metadata JSON + PDF/A-3b)
const blob = await new Promise((ok, err) =>
  DWObject.ConvertToBlob(shipmentIndices, Dynamsoft.DWT.EnumDWT_ImageType.IT_PDF, ok, (c, msg) => err(new Error(msg)))
);
const form = new FormData();
form.append('metadata', JSON.stringify({ bol: 'BOL-78412', pieces: 24, weight: '1420 kg' }));
form.append('document', blob, 'BOL-78412.pdf');`;
}
