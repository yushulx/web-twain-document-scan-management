/*
 * Dynamic Web TWAIN 19.5.2 bridge for the Legal Archival & Book Scanner Lab.
 * Showcases PDF Rasterizer import (SetReaderOptions), spread splitting (CropAsync),
 * page reordering (SwitchImage), landscape rotation (RotateRight), B&W comparison
 * (ConvertToBW), permanent redaction (EraseAsync), tagging, OCR full-text search
 * and searchable PDF/A-3b export.
 */

export const DWT_VERSION = '19.5.2';
// Replace TRIAL_LICENSE_KEY (or set window.DWT_LICENSE_KEY) with your own license.
// Get a 30-day trial: https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform
export const TRIAL_LICENSE_KEY = 'DLS2eyJoYW5kc2hha2VDb2RlIjoiMjAwMDAxLTE2NDk4Mjk3OTI2MzUiLCJvcmdhbml6YXRpb25JRCI6IjIwMDAwMSIsInNlc3Npb25QYXNzd29yZCI6IndTcGR6Vm05WDJrcEQ5YUoifQ==';

export function resolveLicenseKey() {
    const custom = (typeof window !== 'undefined' && window.DWT_LICENSE_KEY) ? String(window.DWT_LICENSE_KEY).trim() : '';
    return { key: custom || TRIAL_LICENSE_KEY, isHosted: false };
}
export function formatOcrText(res) {
    const lines = [];
    ((res && res.blocks) || []).forEach(b => ((b && b.lines) || []).forEach(l => {
        const w = ((l && l.words) || []).map(x => x.value).join(' ');
        if (w) lines.push(w);
    }));
    return lines.join('\n').trim();
}
const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const cb = (fn) => new Promise((res, rej) => fn(res, (c, m) => rej(new Error(m || String(c)))));

export class LegalDwtBridge {
    constructor(opts = {}) {
        this._injectedDwt = opts.dwtGlobal || null;
        this._host = opts.host || (typeof window !== 'undefined' ? window.location.hostname : '');
        this._onTrace = typeof opts.onTrace === 'function' ? opts.onTrace : () => {};
        this._onBufferChange = typeof opts.onBufferChange === 'function' ? opts.onBufferChange : () => {};
        this.object = null;
        this.connected = false;
        this.devices = [];
        this.ocrEngines = [];
        this.ocrReady = false;
        this._seq = 0;
        this._sdkLoading = null;
    }
    _getDwt() { return this._injectedDwt || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DWT) || null; }
    _emit(method, args, result, ms, level = 'ok') { this._onTrace({ ts: new Date().toISOString().slice(11, 23), method, argsSummary: args, resultSummary: result, durationMs: Math.round(ms), level }); }

    async _loadSdk() {
        if (this._getDwt()) return this._getDwt();
        if (this._sdkLoading) return this._sdkLoading;
        this._sdkLoading = new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/dynamsoft.webtwain.min.js`;
            s.onload = () => this._getDwt() ? res(this._getDwt()) : rej(new Error('DWT missing'));
            s.onerror = () => { this._sdkLoading = null; rej(new Error('Failed to load DWT SDK')); };
            document.head.appendChild(s);
        });
        return this._sdkLoading;
    }

    async connect(viewerEl = null) {
        const t0 = nowMs();
        const dwt = await this._loadSdk();
        if (!this.object) {
            const id = `legalArchive${++this._seq}`;
            dwt.ResourcesPath = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/`;
            dwt.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
            dwt.ProductKey = resolveLicenseKey(this._host).key;
            dwt.AutoLoad = false; dwt.Containers = []; dwt.UseLocalService = true;
            dwt.OnWebTwainPreExecute = () => {};
            dwt.OnWebTwainPostExecute = () => {};
            this.object = await new Promise((res, rej) => dwt.CreateDWTObjectEx({ WebTwainId: id }, res, e => rej(new Error(e.message || e.string || String(e)))));
            this.object.IfShowProgressBar = false;
            this.object.IfShowCancelDialogWhenImageTransfer = false;
            if (viewerEl && this.object.Viewer && typeof this.object.Viewer.bind === 'function') {
                this.object.Viewer.bind(viewerEl);
                this.object.Viewer.width = '100%'; this.object.Viewer.height = '100%';
                this.object.Viewer.singlePageMode = true; this.object.Viewer.show();
                if (typeof this.object.Viewer.createThumbnailViewer === 'function') {
                    this.thumbnails = this.object.Viewer.createThumbnailViewer({ location: 'left', size: '19%', columns: 1, rows: 4, selectedPageBorder: '2px solid #fe8e14', selectedPageBackground: '#fff3e5' });
                    this.thumbnails.show();
                    this.thumbnails.on('click', ev => { if (ev && Number.isInteger(ev.index)) { this.object.CurrentImageIndexInBuffer = ev.index; this._onBufferChange(); } });
                }
                if (typeof this.object.Viewer.on === 'function') {
                    this.object.Viewer.on('pageRendered', () => this._onBufferChange());
                    this.object.Viewer.on('zoomChanged', () => this._onBufferChange());
                }
            }
        }
        this.connected = true;
        this.devices = (await this.object.GetDevicesAsync(undefined, true)) || [];
        try {
            const info = await this.object.Addon.OCRConnector.GetInstalledOCRInfo();
            this.ocrEngines = (info && info.engines) || [];
            this.ocrReady = this.ocrEngines.length > 0;
        } catch { this.ocrEngines = []; this.ocrReady = false; }
        this._emit('CreateDWTObjectEx', `v${DWT_VERSION}`, `Connected · ${this.devices.length} scanner(s) · OCR:${this.ocrReady ? 'ready' : 'off'}`, nowMs() - t0);
        this._onBufferChange();
        return { devices: this.devices, ocrEngines: this.ocrEngines, ocrReady: this.ocrReady };
    }

    async loadBinary(file, label, isPdf = false) {
        const dwt = this._getDwt();
        const t0 = nowMs();
        if (isPdf && this.object.Addon && this.object.Addon.PDF) {
            this.object.Addon.PDF.SetReaderOptions({ convertMode: dwt.EnumDWT_ConvertMode.CM_RENDERALL, renderOptions: { resolution: 200, renderAnnotations: true } });
            this._emit('Addon.PDF.SetReaderOptions', 'CM_RENDERALL · 200 DPI', 'PDF rasterizer ready', 0);
        }
        const before = this.object.HowManyImagesInBuffer;
        await cb((ok, err) => this.object.LoadImageFromBinary(file, ok, err));
        const added = this.object.HowManyImagesInBuffer - before;
        this._emit('LoadImageFromBinary', label, `+${added} page(s)`, nowMs() - t0);
        this._onBufferChange();
        return { startIndex: before, added };
    }

    async splitSpread(index) {
        const t0 = nowMs();
        const w = this.object.GetImageWidth(index);
        const h = this.object.GetImageHeight(index);
        const blob = await cb((ok, err) => this.object.ConvertToBlob([index], this._getDwt().EnumDWT_ImageType.IT_PNG, ok, err));
        // Duplicate the spread right after index so left stays at index and right sits at index+1
        await cb((ok, err) => this.object.LoadImageFromBinary(blob, ok, err));
        const rightIdx = this.object.HowManyImagesInBuffer - 1;
        const mid = Math.round(w / 2);
        await this.object.CropAsync(index, 0, 0, mid, h);
        await this.object.CropAsync(rightIdx, mid, 0, w, h);
        if (rightIdx > index + 1) this.object.MoveImage(rightIdx, index + 1);
        this._emit('CropAsync × 2 (Spread Split)', `buf[${index}] ${w}×${h}`, `Left [0..${mid}] + Right [${mid}..${w}]`, nowMs() - t0);
        this._onBufferChange();
    }

    rotateRight(index) {
        const ok = this.object.RotateRight(index);
        this._emit('RotateRight', `index=${index}`, ok === false ? 'false' : '90° CW', 0);
        this._onBufferChange();
    }

    switchPages(i1, i2) {
        if (i1 < 0 || i2 < 0 || i1 >= this.object.HowManyImagesInBuffer || i2 >= this.object.HowManyImagesInBuffer) return false;
        const ok = this.object.SwitchImage(i1, i2);
        this.object.CurrentImageIndexInBuffer = i2;
        this._emit('SwitchImage', `${i1}, ${i2}`, ok === false ? 'false' : 'reordered', 0);
        this._onBufferChange();
        return ok !== false;
    }

    async convertToBW(index) {
        const t0 = nowMs();
        await cb((ok, err) => this.object.ConvertToBW(index, ok, err));
        this._emit('ConvertToBW', `index=${index}`, '1-bit (red seal test)', nowMs() - t0, 'warn');
        this._onBufferChange();
    }

    tagPage(index, tag) {
        this.object.TagImages([index], tag);
        this._emit('TagImages', `[${index}], "${tag}"`, 'ok', 0);
    }

    get activeFilterTag() { return this._activeFilterTag || ''; }
    filterByTag(tag) {
        if (!this.object) return { ok: false, count: 0, error: 'DWT not connected' };
        const prev = this._activeFilterTag || '';
        if (!tag) {
            this._activeFilterTag = '';
            const ok = typeof this.object.ClearFilter === 'function' ? this.object.ClearFilter() !== false : true;
            if (!ok) this._activeFilterTag = prev;
            if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
            this.refreshViewerLayout();
            this._emit('ClearFilter', '', `Showing all ${this.getBufferCount()} page(s)`, 0, ok ? 'ok' : 'warn');
            this._onBufferChange();
            return { ok, count: this.getBufferCount(), error: ok ? '' : (this.object.ErrorString || '') };
        }
        this._activeFilterTag = tag;
        const ok = typeof this.object.FilterImagesByTag === 'function' ? this.object.FilterImagesByTag(tag) !== false : false;
        if (!ok) {
            this._activeFilterTag = prev;
        } else {
            if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
            this.refreshViewerLayout();
        }
        const count = this.getBufferCount();
        const err = ok ? '' : (this.object.ErrorString || `No pages tagged "${tag}"`);
        this._emit('FilterImagesByTag', `"${tag}"`, ok ? `${count} page(s)` : err, 0, ok ? 'ok' : 'warn');
        this._onBufferChange();
        return { ok, count, error: err };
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

    async recognizePage(index, engineName, language) {
        const t0 = nowMs();
        const res = await this.object.Addon.OCRConnector.Recognize(index, { engine: engineName ? { name: engineName } : undefined, settings: { language: language || 'en' } });
        const text = formatOcrText(res);
        this._emit('Addon.OCRConnector.Recognize', `index=${index}`, `${text.length} chars`, nowMs() - t0);
        return text;
    }

    async exportPdfA(indices, title = 'Legal Archive') {
        const t0 = nowMs();
        await this.object.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', title, author: 'Legal Archival Lab' });
        const blob = await cb((ok, err) => this.object.ConvertToBlob(indices, this._getDwt().EnumDWT_ImageType.IT_PDF, ok, err));
        this._emit('ConvertToBlob (PDF/A-3b)', `[${indices.join(',')}]`, `${Math.round(blob.size / 1024)} KB`, nowMs() - t0);
        return blob;
    }

    async exportSearchablePdf(indices, fileName) {
        const t0 = nowMs();
        await this.object.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', title: fileName });
        await this.object.Addon.OCRConnector.SaveToPath(indices, this._getDwt().EnumDWT_OCRConnectorOutputFormat.PDF_WITH_EXTRA_TEXTLAYER, fileName);
        this._emit('Addon.OCRConnector.SaveToPath', `PDF_WITH_EXTRA_TEXTLAYER, "${fileName}"`, 'saved', nowMs() - t0);
    }

    async exportPng(index) {
        return cb((ok, err) => this.object.ConvertToBlob([index], this._getDwt().EnumDWT_ImageType.IT_PNG, ok, err));
    }

    clearAll() {
        if (!this.object) return;
        this._activeFilterTag = '';
        if (typeof this.object.ClearFilter === 'function') this.object.ClearFilter();
        if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
        this.object.RemoveAllImages();
        this._onBufferChange();
    }

    getBufferCount() { return this.object ? this.object.HowManyImagesInBuffer : 0; }
    getCurrentIndex() { return this.object ? this.object.CurrentImageIndexInBuffer : -1; }
    setCurrentIndex(i) { if (this.object && this.object.HowManyImagesInBuffer) { this.object.CurrentImageIndexInBuffer = Math.max(0, Math.min(this.object.HowManyImagesInBuffer - 1, i)); this._onBufferChange(); } }
    getZoomPercent() { return (this.object && this.object.Viewer && this.object.HowManyImagesInBuffer) ? Math.round((this.object.Viewer.zoom || 1) * 100) : null; }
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
        try { this.thumbnails?.updateView?.(); } catch { /* ignore */ }
    }
}

export function generateCodeSnippet() {
    return `// Dynamic Web TWAIN ${DWT_VERSION} — Legal Dossier Spread Split & Searchable PDF/A-3b
Dynamsoft.DWT.AutoLoad = false;
Dynamsoft.DWT.ProductKey = window.DYNAMSOFT_LICENSE_KEY;
Dynamsoft.DWT.OnWebTwainPreExecute = () => {};
Dynamsoft.DWT.OnWebTwainPostExecute = () => {};

// 1. Re-import legacy scanned PDF for cleanup & re-archival
DWObject.Addon.PDF.SetReaderOptions({
  convertMode: Dynamsoft.DWT.EnumDWT_ConvertMode.CM_RENDERALL,
  renderOptions: { resolution: 200, renderAnnotations: true }
});
await new Promise((ok, err) => DWObject.LoadImageFromBinary(pdfFile, ok, (c, m) => err(new Error(m))));

// 2. Split two-page bound book spread down the gutter
const w = DWObject.GetImageWidth(0), h = DWObject.GetImageHeight(0), mid = Math.round(w / 2);
await DWObject.CropAsync(0, 0, 0, mid, h);

// 3. Reorder pages, tag exhibits & save searchable PDF/A-3b
DWObject.TagImages([0], 'EXH-A');
await DWObject.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', title: 'Case 2026-CV-04182' });
const fmt = Dynamsoft.DWT.EnumDWT_OCRConnectorOutputFormat.PDF_WITH_EXTRA_TEXTLAYER;
await DWObject.Addon.OCRConnector.SaveToPath(DWObject.SelectAllImages(), fmt, 'case-searchable.pdf');`;
}
