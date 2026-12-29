/*
 * Dynamic Web TWAIN 19.5.2 SDK adapter with live API trace telemetry.
 *
 * Uses lazy script loading (only on explicit user click to satisfy Chromium's
 * Local Network Access rules) and supports dependency injection so the Node
 * unit test suite can exercise every pipeline method with a mocked DWObject.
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

export function formatOcrText(result) {
    const lines = [];
    ((result && result.blocks) || []).forEach(block => {
        ((block && block.lines) || []).forEach(line => {
            const words = ((line && line.words) || []).map(word => word.value).join(' ');
            if (words) lines.push(words);
        });
    });
    return lines.join('\n').trim();
}

function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function callbackTask(start) {
    return new Promise((resolve, reject) => {
        start(
            (val) => resolve(val),
            (code, message) => reject(new Error(message || String(code)))
        );
    });
}

export class DwtBridge {
    constructor(options = {}) {
        this._injectedDwt = options.dwtGlobal || null;
        this._injectedDbr = options.dbrGlobal || null;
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
        this.barcodeAddonAvailable = false;
        this._barcodeSettingsReady = false;
        this._dbrFallback = typeof options.dbrFallback === 'function' ? options.dbrFallback : null;
        this._useDbrJsFallback = false;
        this._dbrFallbackReason = '';
        this._pdfaActive = false;
        this._activeFilterTag = '';
        this._sdkLoading = null;
        this._seq = 0;
        this.thumbnails = null;
    }

    _getDwt() {
        return this._injectedDwt || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DWT) || null;
    }

    _getDbr() {
        return this._injectedDbr || (typeof window !== 'undefined' && window.Dynamsoft && window.Dynamsoft.DBR) || null;
    }

    _diag(kind, detail) {
        const api = this._diagnostics || (typeof window !== 'undefined' ? window.DwtDiagnostics : null);
        if (api && typeof api.record === 'function') api.record(kind, detail);
    }

    _emit(method, argsSummary, resultSummary, durationMs, level = 'ok') {
        this._onTrace({
            ts: new Date().toISOString().slice(11, 23),
            method,
            argsSummary,
            resultSummary,
            durationMs: Math.round(durationMs),
            level
        });
    }

    async _loadSdk() {
        if (this._getDwt()) return this._getDwt();
        if (this._sdkLoading) return this._sdkLoading;
        this._sdkLoading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            const timer = setTimeout(() => fail(), 45000);
            const fail = () => {
                clearTimeout(timer);
                script.remove();
                this._sdkLoading = null;
                reject(new Error('The Dynamic Web TWAIN SDK could not load from CDN.'));
            };
            script.src = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/dynamsoft.webtwain.min.js`;
            script.onload = () => {
                clearTimeout(timer);
                const dwt = this._getDwt();
                if (!dwt) { fail(); return; }
                resolve(dwt);
            };
            script.onerror = fail;
            document.head.appendChild(script);
        });
        return this._sdkLoading;
    }

    _createInstance(dwt) {
        const { key } = resolveLicenseKey(this._host);
        return new Promise((resolve, reject) => {
            const id = `adfMailroom${++this._seq}`;
            this.instanceId = id;
            let finished = false;
            const timer = setTimeout(() => {
                if (finished) return;
                finished = true;
                if (typeof dwt.DeleteDWTObject === 'function') dwt.DeleteDWTObject(id);
                reject(new Error('Timed out connecting to Dynamic Web TWAIN Service (127.0.0.1:18622/18623).'));
            }, 45000);
            dwt.ResourcesPath = `https://cdn.jsdelivr.net/npm/dwt@${DWT_VERSION}/dist/`;
            dwt.ServiceInstallerLocation = `https://unpkg.com/dwt@${DWT_VERSION}/dist/dist/`;
            dwt.ProductKey = key;
            dwt.AutoLoad = false;
            dwt.Containers = [];
            dwt.UseLocalService = true;
            // Suppress DWT's flashing 8-dot orange execution mask/spinner during batch calls.
            dwt.OnWebTwainPreExecute = () => {};
            dwt.OnWebTwainPostExecute = () => {};
            dwt.CreateDWTObjectEx(
                { WebTwainId: id },
                (instance) => {
                    if (finished) {
                        if (typeof dwt.DeleteDWTObject === 'function') dwt.DeleteDWTObject(id);
                        return;
                    }
                    finished = true;
                    clearTimeout(timer);
                    resolve(instance);
                },
                (err) => {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    reject(err instanceof Error ? err : new Error((err && (err.message || err.string)) || String(err)));
                }
            );
        });
    }

    async connect(viewerEl = null) {
        const t0 = nowMs();
        try {
            const dwt = await this._loadSdk();
            if (!this.object) {
                const instance = await this._createInstance(dwt);
                instance.IfShowProgressBar = false;
                instance.IfShowCancelDialogWhenImageTransfer = false;
                if (viewerEl && instance.Viewer && typeof instance.Viewer.bind === 'function') {
                    const bound = instance.Viewer.bind(viewerEl);
                    if (bound === false) {
                        if (typeof dwt.DeleteDWTObject === 'function') dwt.DeleteDWTObject(this.instanceId);
                        throw new Error('Could not bind DWT Viewer to #dwt-viewer.');
                    }
                    instance.Viewer.width = '100%';
                    instance.Viewer.height = '100%';
                    instance.Viewer.singlePageMode = true;
                    instance.Viewer.zoomOrigin = { x: 'center', y: 'center' };
                    instance.Viewer.cursor = 'pointer';
                    instance.Viewer.show();
                    if (typeof instance.Viewer.createThumbnailViewer === 'function') {
                        this.thumbnails = instance.Viewer.createThumbnailViewer({
                            location: 'left',
                            size: '19%',
                            columns: 1,
                            rows: 4,
                            scrollDirection: 'vertical',
                            pageMargin: 8,
                            background: '#f5f7fa',
                            border: '1px solid #dbe2ea',
                            allowKeyboardControl: true,
                            allowPageDragging: false,
                            selectedPageBorder: '2px solid #fe8e14',
                            selectedPageBackground: '#fff3e5'
                        });
                        this.thumbnails.show();
                        this.thumbnails.on('click', ev => {
                            if (ev && Number.isInteger(ev.index) && ev.index >= 0 && ev.index < instance.HowManyImagesInBuffer) {
                                instance.CurrentImageIndexInBuffer = ev.index;
                                this._onBufferChange();
                            }
                        });
                    }
                    if (typeof instance.Viewer.on === 'function') {
                        instance.Viewer.on('pageRendered', () => this._onBufferChange());
                        instance.Viewer.on('zoomChanged', () => this._onBufferChange());
                        instance.Viewer.on('click', () => setTimeout(() => this._onBufferChange(), 0));
                    }
                }
                this.object = instance;
            }
            this.connected = true;
            this.devices = await this.refreshDevices();
            await this._probeOcr();
            this.barcodeAddonAvailable = Boolean(this.object.Addon && this.object.Addon.BarcodeReader && typeof this.object.Addon.BarcodeReader.decode === 'function');
            this._emit(
                'CreateDWTObjectEx',
                `v${DWT_VERSION}`,
                `Connected · ${this.devices.length} scanner(s) · OCR:${this.ocrReady ? this.ocrEngines.length : 'off'} · BR:${this.barcodeAddonAvailable ? 'ready' : 'missing'}`,
                nowMs() - t0,
                'ok'
            );
            this._diag('connected', { scanners: this.devices.length });
            this._onBufferChange();
            return {
                devices: this.devices,
                ocrEngines: this.ocrEngines,
                ocrReady: this.ocrReady,
                barcodeAddonAvailable: this.barcodeAddonAvailable
            };
        } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            this._emit('CreateDWTObjectEx', `v${DWT_VERSION}`, msg, nowMs() - t0, 'error');
            this._diag('error', { message: msg, scope: 'connect' });
            throw err;
        }
    }

    async refreshDevices() {
        if (!this.object) return [];
        const t0 = nowMs();
        try {
            const list = (await this.object.GetDevicesAsync(undefined, true)) || [];
            this.devices = list;
            this._emit('GetDevicesAsync', 'undefined, true', `${list.length} device(s)`, nowMs() - t0, 'ok');
            return list;
        } catch (err) {
            this.devices = [];
            this._emit('GetDevicesAsync', 'undefined, true', err.message || String(err), nowMs() - t0, 'error');
            throw err;
        }
    }

    async _probeOcr() {
        const t0 = nowMs();
        const ocr = this.object && this.object.Addon && this.object.Addon.OCRConnector;
        if (!ocr || typeof ocr.GetInstalledOCRInfo !== 'function') {
            this.ocrEngines = [];
            this.ocrReady = false;
            this._emit('Addon.OCRConnector.GetInstalledOCRInfo', '', 'Not exposed', nowMs() - t0, 'warn');
            return;
        }
        try {
            const info = await ocr.GetInstalledOCRInfo();
            this.ocrEngines = (info && info.engines) || [];
            this.ocrReady = this.ocrEngines.length > 0;
            this._emit(
                'Addon.OCRConnector.GetInstalledOCRInfo',
                '',
                this.ocrReady ? this.ocrEngines.map(e => e.name).join(', ') : '0 engines',
                nowMs() - t0,
                this.ocrReady ? 'ok' : 'warn'
            );
        } catch (err) {
            this.ocrEngines = [];
            this.ocrReady = false;
            this._emit('Addon.OCRConnector.GetInstalledOCRInfo', '', (err && err.message) || String(err), nowMs() - t0, 'warn');
        }
    }

    _imageIdAt(index) {
        if (this.object && typeof this.object.IndexToImageID === 'function') {
            const id = this.object.IndexToImageID(index);
            return id !== undefined && id !== null && id !== -1 ? id : null;
        }
        return null;
    }

    resolveIndicesFromIds(imageIds) {
        if (!this.object || !Array.isArray(imageIds)) return [];
        const indices = [];
        imageIds.forEach(id => {
            if (id === null || id === undefined) return;
            if (typeof this.object.ImageIDToIndex === 'function') {
                const idx = this.object.ImageIDToIndex(id);
                if (Number.isInteger(idx) && idx >= 0 && idx < this.object.HowManyImagesInBuffer) {
                    indices.push(idx);
                }
            }
        });
        return indices;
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

    async loadBlobPage(fileOrBlob, label = 'sheet.png') {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        await callbackTask((ok, err) => this.object.LoadImageFromBinary(fileOrBlob, ok, err));
        let index = this.object.HowManyImagesInBuffer - 1;
        if (index < 0 && typeof this.object.ClearFilter === 'function') {
            this.object.ClearFilter();
            index = this.object.HowManyImagesInBuffer - 1;
        }
        if (index < 0) {
            throw new Error(`DWT buffer is empty after LoadImageFromBinary (${label}).`);
        }
        const imageId = this._imageIdAt(index);
        this._emit('LoadImageFromBinary', label, `→ buf[${index}] (id=${imageId ?? 'n/a'})`, nowMs() - t0, 'ok');
        this._onBufferChange();
        return { index, imageId };
    }

    async acquireFromScanner(device, options = {}) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!device) throw new Error('Select a scanner device first.');
        const t0 = nowMs();
        const before = this.object.HowManyImagesInBuffer;
        await this.object.SelectDeviceAsync(device);
        const acquireOpts = {
            IfShowUI: Boolean(options.IfShowUI),
            IfCloseSourceAfterAcquire: true,
            IfFeederEnabled: Boolean(options.IfFeederEnabled ?? true),
            IfDuplexEnabled: Boolean(options.IfFeederEnabled ?? true) && Boolean(options.IfDuplexEnabled),
            PixelType: Number(options.PixelType ?? 2),
            Resolution: Number(options.Resolution ?? 200)
        };
        await this.object.AcquireImageAsync(acquireOpts);
        const addedCount = this.object.HowManyImagesInBuffer - before;
        this._emit(
            'AcquireImageAsync',
            `${acquireOpts.Resolution} DPI · ${acquireOpts.IfDuplexEnabled ? 'duplex' : 'simplex'}`,
            `+${addedCount} page(s)`,
            nowMs() - t0,
            addedCount > 0 ? 'ok' : 'warn'
        );
        this._onBufferChange();
        return { startIndex: before, addedCount };
    }

    async isBlank(index) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const blank = Boolean(await this.object.IsBlankImageAsync(index));
        this._emit('IsBlankImageAsync', `index=${index}`, blank ? 'TRUE (blank)' : 'false', nowMs() - t0, 'ok');
        return blank;
    }

    async measureAndDeskew(index, minAngle = 0.2) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const t0 = nowMs();
        const angle = Number(await callbackTask((ok, err) => this.object.GetSkewAngle(index, ok, err))) || 0;
        let rotated = false;
        if (Math.abs(angle) >= minAngle) {
            await callbackTask((ok, err) => this.object.Rotate(index, angle, true, ok, err));
            rotated = true;
        }
        this._emit(
            rotated ? 'GetSkewAngle + Rotate' : 'GetSkewAngle',
            `index=${index}`,
            `${angle.toFixed(2)}°${rotated ? ' (straightened)' : ' (kept)'}`,
            nowMs() - t0,
            'ok'
        );
        this._onBufferChange();
        return { angle, rotated };
    }

    get usingDbrJsFallback() {
        return this._useDbrJsFallback;
    }

    async _exportPagePngBlobSilent(index) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const dwt = this._getDwt();
        return callbackTask((ok, err) => this.object.ConvertToBlob([index], dwt.EnumDWT_ImageType.IT_PNG, ok, err));
    }

    async _decodeViaDbrJs(index, reason = '') {
        const t0 = nowMs();
        try {
            const blob = await this._exportPagePngBlobSilent(index);
            const licenseKey = resolveLicenseKey(this._host).key;
            const results = this._dbrFallback
                ? await this._dbrFallback(blob, { index, licenseKey })
                : await decodeBlobWithDbrJs(blob, licenseKey);
            this._emit(
                'DBR JS CaptureVisionRouter.capture',
                `index=${index} (fallback)`,
                results.length ? results.map(r => r.text).join(', ') : '0 barcodes',
                nowMs() - t0,
                'ok'
            );
            return {
                ok: true,
                results,
                engine: 'dbr-js',
                fallbackReason: reason || this._dbrFallbackReason
            };
        } catch (err) {
            const msg = (err && (err.message || err.string)) || String(err);
            this._emit('DBR JS CaptureVisionRouter.capture', `index=${index} (fallback failed)`, msg, nowMs() - t0, 'warn');
            return { ok: false, error: msg, results: [], engine: 'dbr-js' };
        }
    }

    async decodeBarcodes(index) {
        if (!this.object) return { ok: false, error: 'DWT not connected', results: [] };
        if (this._useDbrJsFallback) {
            return this._decodeViaDbrJs(index);
        }
        const reader = this.object.Addon && this.object.Addon.BarcodeReader;
        if (!reader || typeof reader.decode !== 'function') {
            this._emit('Addon.BarcodeReader.decode', `index=${index}`, `Addon unavailable — switching to DBR JS ${DBR_JS_VERSION} fallback`, 0, 'warn');
            this._useDbrJsFallback = true;
            this._dbrFallbackReason = 'Addon unavailable';
            return this._decodeViaDbrJs(index, 'Addon unavailable');
        }
        const t0 = nowMs();
        try {
            if (!this._barcodeSettingsReady && typeof reader.getRuntimeSettings === 'function') {
                const settings = await reader.getRuntimeSettings('balance');
                const dbr = this._getDbr();
                if (dbr && dbr.EnumBarcodeFormat && dbr.EnumBarcodeFormat.BF_ONED) {
                    settings.barcodeFormatIds = dbr.EnumBarcodeFormat.BF_ONED | (dbr.EnumBarcodeFormat.BF_QR_CODE || 0);
                }
                if (typeof reader.updateRuntimeSettings === 'function') {
                    await reader.updateRuntimeSettings(settings);
                }
                this._barcodeSettingsReady = true;
            }
            const raw = (await reader.decode(index)) || [];
            const results = raw.map(r => ({
                text: String(r.barcodeText || '').trim(),
                format: r.barcodeFormatString || ''
            })).filter(r => r.text);
            const issue = detectDwtBarcodeIssue(raw, results);
            if (issue.issue) {
                this._emit(
                    'Addon.BarcodeReader.decode',
                    `index=${index}`,
                    `${issue.reason} — switching to DBR JS ${DBR_JS_VERSION} fallback`,
                    nowMs() - t0,
                    'warn'
                );
                this._useDbrJsFallback = true;
                this._dbrFallbackReason = issue.reason;
                return this._decodeViaDbrJs(index, issue.reason);
            }
            this._emit(
                'Addon.BarcodeReader.decode',
                `index=${index}`,
                results.length ? results.map(r => r.text).join(', ') : '0 barcodes',
                nowMs() - t0,
                'ok'
            );
            return { ok: true, results, engine: 'dwt' };
        } catch (err) {
            const msg = (err && (err.message || err.string)) || String(err);
            this._emit(
                'Addon.BarcodeReader.decode',
                `index=${index}`,
                `${msg} — switching to DBR JS ${DBR_JS_VERSION} fallback`,
                nowMs() - t0,
                'warn'
            );
            this._useDbrJsFallback = true;
            this._dbrFallbackReason = msg;
            return this._decodeViaDbrJs(index, msg);
        }
    }

    tagPage(index, tag) {
        if (!this.object || !tag) return false;
        const ok = this.object.TagImages([index], tag);
        this._emit('TagImages', `[${index}], "${tag}"`, ok === false ? 'false' : 'ok', 0, ok === false ? 'warn' : 'ok');
        return ok !== false;
    }

    filterByTag(tag) {
        if (!this.object) return { ok: false, count: 0, error: 'DWT not connected' };
        if (!tag) {
            let ok = true;
            const prevTag = this._activeFilterTag;
            this._activeFilterTag = '';
            if (typeof this.object.ClearFilter === 'function') {
                ok = this.object.ClearFilter() !== false;
            }
            if (!ok) this._activeFilterTag = prevTag;
            if (typeof this.object.SetDefaultTag === 'function') {
                this.object.SetDefaultTag('');
            }
            this.refreshViewerLayout();
            const count = this.getBufferCount();
            this._emit('ClearFilter', '', `Showing all ${count} page(s)`, 0, ok ? 'ok' : 'warn');
            this._onBufferChange();
            return { ok, count, error: ok ? '' : (this.object.ErrorString || '') };
        }
        if (typeof this.object.FilterImagesByTag === 'function') {
            const prevTag = this._activeFilterTag;
            this._activeFilterTag = tag;
            const ok = this.object.FilterImagesByTag(tag) !== false;
            if (!ok) {
                this._activeFilterTag = prevTag;
            } else {
                if (typeof this.object.SetDefaultTag === 'function') {
                    this.object.SetDefaultTag('');
                }
                this.refreshViewerLayout();
            }
            const count = this.getBufferCount();
            const err = ok ? '' : (this.object.ErrorString || `No pages tagged "${tag}"`);
            this._emit('FilterImagesByTag', `"${tag}"`, ok ? `${count} page(s)` : err, 0, ok ? 'ok' : 'warn');
            this._onBufferChange();
            return { ok, count, error: err };
        }
        return { ok: false, count: this.getBufferCount(), error: 'FilterImagesByTag unavailable' };
    }

    get activeFilterTag() {
        return this._activeFilterTag;
    }

    getTagCounts() {
        const counts = new Map();
        if (!this.object) return { total: 0, counts };
        const total = this.getBufferCount();
        if (typeof this.object.GetTagListByIndex === 'function') {
            for (let i = 0; i < total; i++) {
                try {
                    const tags = this.object.GetTagListByIndex(i) || [];
                    tags.forEach(t => {
                        if (t) counts.set(t, (counts.get(t) || 0) + 1);
                    });
                } catch { /* ignore per-index read errors */ }
            }
        }
        return { total, counts };
    }

    removePage(index) {
        if (!this.object) return false;
        const ok = this.object.RemoveImage(index);
        this._emit('RemoveImage', `index=${index}`, ok === false ? 'false' : `remaining=${this.object.HowManyImagesInBuffer}`, 0, ok === false ? 'warn' : 'ok');
        this._onBufferChange();
        return ok !== false;
    }

    clearAll() {
        if (!this.object) return;
        this._activeFilterTag = '';
        if (typeof this.object.ClearFilter === 'function') this.object.ClearFilter();
        if (typeof this.object.SetDefaultTag === 'function') this.object.SetDefaultTag('');
        this.object.RemoveAllImages();
        this._emit('RemoveAllImages', '', 'Buffer cleared', 0, 'ok');
        this._onBufferChange();
    }

    async recognizePage(index, engineName, language) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!this.ocrReady) throw new Error('OCR Connector is unavailable on this platform.');
        const t0 = nowMs();
        const opts = { settings: { language: language || 'en' } };
        if (engineName) opts.engine = { name: engineName };
        const result = await this.object.Addon.OCRConnector.Recognize(index, opts);
        const text = formatOcrText(result);
        this._emit(
            'Addon.OCRConnector.Recognize',
            `index=${index}, ${engineName || 'default'}/${language || 'en'}`,
            `${text.length} chars`,
            nowMs() - t0,
            'ok'
        );
        return text;
    }

    async _setupPdfWrite({ pdfa = false, title = 'Claims Packet', author = 'DWT Mailroom Demo' } = {}) {
        const pdf = this.object && this.object.Addon && this.object.Addon.PDF;
        if (!pdf || !pdf.Write || typeof pdf.Write.Setup !== 'function') {
            if (pdfa) throw new Error('This DWT package does not expose Addon.PDF.Write.Setup.');
            return;
        }
        const cfg = { pdfaVersion: pdfa ? 'pdf/a-3b' : '' };
        if (pdfa) {
            cfg.title = title;
            cfg.author = author;
        }
        await pdf.Write.Setup(cfg);
        this._pdfaActive = Boolean(pdfa);
        this._emit('Addon.PDF.Write.Setup', JSON.stringify(cfg), 'configured', 0, 'ok');
    }

    async exportPdfBlob(indices, options = {}) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!indices || !indices.length) throw new Error('No pages selected for PDF export.');
        const dwt = this._getDwt();
        const t0 = nowMs();
        if (options.pdfa || this._pdfaActive) {
            await this._setupPdfWrite({
                pdfa: Boolean(options.pdfa),
                title: options.title || 'Claims Packet',
                author: options.author || 'DWT Mailroom Demo'
            });
        }
        const blob = await callbackTask((ok, err) => this.object.ConvertToBlob(indices, dwt.EnumDWT_ImageType.IT_PDF, ok, err));
        this._emit(
            'ConvertToBlob',
            `[${indices.join(',')}], ${options.pdfa ? 'IT_PDF (PDF/A-3b)' : 'IT_PDF'}`,
            `${Math.round((blob.size || 0) / 1024)} KB`,
            nowMs() - t0,
            'ok'
        );
        return blob;
    }

    async exportTiffBlob(indices) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!indices || !indices.length) throw new Error('No pages selected for TIFF export.');
        const dwt = this._getDwt();
        const t0 = nowMs();
        const blob = await callbackTask((ok, err) => this.object.ConvertToBlob(indices, dwt.EnumDWT_ImageType.IT_TIF, ok, err));
        this._emit('ConvertToBlob', `[${indices.join(',')}], IT_TIF`, `${Math.round((blob.size || 0) / 1024)} KB`, nowMs() - t0, 'ok');
        return blob;
    }

    async exportPngBlob(index) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        const dwt = this._getDwt();
        const t0 = nowMs();
        const blob = await callbackTask((ok, err) => this.object.ConvertToBlob([index], dwt.EnumDWT_ImageType.IT_PNG, ok, err));
        this._emit('ConvertToBlob', `[${index}], IT_PNG`, `${Math.round((blob.size || 0) / 1024)} KB`, nowMs() - t0, 'ok');
        return blob;
    }

    async exportSearchablePdf(indices, fileName) {
        if (!this.object) throw new Error('DWT Service is not connected.');
        if (!this.ocrReady) throw new Error('OCR Connector is unavailable on this platform.');
        const dwt = this._getDwt();
        const t0 = nowMs();
        const fmt = dwt.EnumDWT_OCRConnectorOutputFormat.PDF_WITH_EXTRA_TEXTLAYER;
        await this._setupPdfWrite({ pdfa: true, title: fileName });
        const ocr = this.object.Addon.OCRConnector;
        await ocr.SaveToPath(indices, fmt, fileName);
        this._emit('Addon.OCRConnector.SaveToPath', `[${indices.join(',')}], PDF_WITH_EXTRA_TEXTLAYER, "${fileName}"`, 'saved', nowMs() - t0, 'ok');
    }

    async getPageThumbnailUrl(index) {
        const blob = await this.exportPngBlob(index);
        return URL.createObjectURL(blob);
    }

    refreshViewerLayout() {
        if (this.object && this.object.Viewer && typeof this.object.Viewer.updateView === 'function') {
            this.object.Viewer.updateView();
        }
        if (this.thumbnails && typeof this.thumbnails.updateView === 'function') {
            try { this.thumbnails.updateView(); } catch { /* ignore */ }
        }
    }

    getBufferCount() {
        return this.object ? this.object.HowManyImagesInBuffer : 0;
    }

    getCurrentIndex() {
        return this.object ? this.object.CurrentImageIndexInBuffer : -1;
    }

    setCurrentIndex(index) {
        if (!this.object) return;
        const count = this.object.HowManyImagesInBuffer;
        if (count <= 0) return;
        this.object.CurrentImageIndexInBuffer = Math.max(0, Math.min(count - 1, index));
        this._onBufferChange();
    }

    rotateCurrentRight() {
        if (!this.object || !this.object.HowManyImagesInBuffer) return false;
        const idx = this.object.CurrentImageIndexInBuffer;
        const ok = this.object.RotateRight(idx);
        this._emit('RotateRight', `index=${idx}`, ok === false ? 'false' : 'ok', 0, ok === false ? 'warn' : 'ok');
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
        else if (mode === '150') v.zoom = 1.5;
        else if (mode === '200') v.zoom = 2;
        this._onBufferChange();
    }
}

export function generateCodeSnippet(cfg = {}) {
    const pixelEnum = cfg.pixelType === 0 ? 'TWPT_BW' : cfg.pixelType === 1 ? 'TWPT_GRAY' : 'TWPT_RGB';
    return `// Dynamic Web TWAIN ${DWT_VERSION} — Claims Mailroom ADF Sorting Pipeline
// Prerequisites: npm install dwt  (copy node_modules/dwt/dist/. -> public/dwt-resources/)
//                + Dynamic Web TWAIN Service installed on the desktop workstation.

Dynamsoft.DWT.AutoLoad = false;
Dynamsoft.DWT.ProductKey = window.DYNAMSOFT_LICENSE_KEY;
Dynamsoft.DWT.ResourcesPath = './dwt-resources';

let DWObject;
Dynamsoft.DWT.CreateDWTObjectEx({ WebTwainId: 'claimsMailroom' }, async (instance) => {
  DWObject = instance;
  const devices = await DWObject.GetDevicesAsync(undefined, true);
  if (!devices.length) throw new Error('No scanners found.');
  await DWObject.SelectDeviceAsync(devices[0]);

  await DWObject.AcquireImageAsync({
    IfShowUI: false,
    IfCloseSourceAfterAcquire: true,
    IfFeederEnabled: true,
    IfDuplexEnabled: ${Boolean(cfg.duplex)},
    Resolution: ${Number(cfg.resolution || 200)},
    PixelType: Dynamsoft.DWT.EnumDWT_PixelType.${pixelEnum}
  });

  const reader = DWObject.Addon.BarcodeReader;
  const settings = await reader.getRuntimeSettings('balance');
  settings.barcodeFormatIds = Dynamsoft.DBR.EnumBarcodeFormat.BF_ONED | Dynamsoft.DBR.EnumBarcodeFormat.BF_QR_CODE;
  await reader.updateRuntimeSettings(settings);

  const cases = new Map();
  let activeCase = 'UNCLASSIFIED';

  for (let i = DWObject.HowManyImagesInBuffer - 1; i >= 0; i--) {
${cfg.removeBlank ? `    if (await DWObject.IsBlankImageAsync(i)) {
      DWObject.RemoveImage(i); // drop blank duplex back last-to-first
      continue;
    }\n` : ''}  }

  for (let i = 0; i < DWObject.HowManyImagesInBuffer; i++) {
${cfg.deskew ? `    const angle = await new Promise((ok, err) => DWObject.GetSkewAngle(i, ok, (c, m) => err(new Error(m))));
    if (Math.abs(angle) >= 0.2) {
      await new Promise((ok, err) => DWObject.Rotate(i, angle, true, ok, (c, m) => err(new Error(m))));
    }\n` : ''}${cfg.barcodeSplit ? `    const codes = await reader.decode(i);
    const sep = (codes || []).find(r => r.barcodeText.startsWith('SEP:'));
    if (sep) {
      activeCase = sep.barcodeText.split(':')[1] || 'UNCLASSIFIED';
      DWObject.TagImages([i], 'SEPARATOR');
      ${cfg.excludeSeparators ? 'continue;' : ''}
    }
    DWObject.TagImages([i], activeCase);
    if (!cases.has(activeCase)) cases.set(activeCase, []);
    cases.get(activeCase).push(i);\n` : `    DWObject.TagImages([i], activeCase);`}
  }

  // Export one archival PDF/A-3b per claim case
  await DWObject.Addon.PDF.Write.Setup({ pdfaVersion: 'pdf/a-3b', author: 'Mailroom ADF' });
  for (const [caseId, indices] of cases.entries()) {
    const blob = await new Promise((ok, err) =>
      DWObject.ConvertToBlob(indices, Dynamsoft.DWT.EnumDWT_ImageType.IT_PDF, ok, (c, m) => err(new Error(m)))
    );
    console.log(\`Exported \${caseId}.pdf (\${blob.size} bytes)\`);
  }${cfg.autoOcr ? `

  // Optional local searchable PDF (Windows / macOS)
  const fmt = Dynamsoft.DWT.EnumDWT_OCRConnectorOutputFormat.PDF_WITH_EXTRA_TEXTLAYER;
  await DWObject.Addon.OCRConnector.SaveToPath(DWObject.SelectAllImages(), fmt, 'searchable-claims.pdf');` : ''}
}, (err) => console.error(err));`;
}
