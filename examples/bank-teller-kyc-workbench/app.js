/*
 * Main controller for the 3D Bank Teller Flatbed & KYC Workbench.
 */

import { DOC_ITEMS, renderFlatbedScan, extractKycFields } from './document-factory.js';
import { BankFlatbedScene } from './scene.js';
import { BankDwtBridge, generateCodeSnippet } from './dwt-bridge.js';

const $ = (id) => document.getElementById(id);

const ui = {
    serviceChip: $('service-chip'), serviceChipLabel: $('service-chip-label'),
    scannerMetaChip: $('scanner-meta-chip'), camBtns: Array.from(document.querySelectorAll('[data-cam]')),
    snapshotBtn: $('snapshot-btn'), toast: $('toast'), webglLostOverlay: $('webgl-lost-overlay'), webglRestoreBtn: $('webgl-restore-btn'),
    connectBtn: $('connect-btn'), connectBtnLabel: $('connect-btn-label'), sideConnectBtn: $('side-connect-btn'),
    scanPlatenBtn: $('scan-platen-btn'), scanDeviceBtn: $('scan-device-btn'), benchBtn: $('bench-btn'), resetBtn: $('reset-btn'),
    scCoreSub: $('sc-core-sub'), scCorePill: $('sc-core-pill'), scPages: $('sc-pages'), scSkew: $('sc-skew'),
    scErased: $('sc-erased'), scSize: $('sc-size'), scAddonsPill: $('sc-addons-pill'), scId: $('sc-id'), scAmount: $('sc-amount'), scEnv: $('sc-env'),
    tabs: Array.from(document.querySelectorAll('[data-tab]')),
    tabPanels: { viewer: $('tab-viewer'), redact: $('tab-redact'), trace: $('tab-trace') },
    tabBufCount: $('tab-buf-count'), tabTraceCount: $('tab-trace-count'),
    vPrev: $('v-prev'), vPos: $('v-pos'), vNext: $('v-next'),
    vDeskew: $('v-deskew'), vCrop: $('v-crop'), vRotate: $('v-rotate'), vDelete: $('v-delete'),
    vZoomOut: $('v-zoom-out'), vZoomLevel: $('v-zoom-level'), vZoomIn: $('v-zoom-in'), vZoomFit: $('v-zoom-fit'), vZoom100: $('v-zoom-100'),
    vInspect: $('v-inspect'), vOcr: $('v-ocr'), vEncrypt: $('v-encrypt'), vExportPdfa: $('v-export-pdfa'), vExportTiff: $('v-export-tiff'),
    viewerFeedback: $('viewer-feedback'), dwtViewerHost: $('dwt-viewer'), dwtViewerPreview: $('dwt-viewer-preview'), previewGallery: $('preview-gallery'),
    ocrPanel: $('ocr-panel'), ocrPanelTitle: $('ocr-panel-title'), ocrCopyBtn: $('ocr-copy-btn'), ocrCloseBtn: $('ocr-close-btn'), ocrOutput: $('ocr-output'),
    redactCanvas: $('redact-canvas'), redactPresets: $('redact-presets'), applyEraseBtn: $('apply-erase-btn'), clearRectBtn: $('clear-rect-btn'),
    barRgb: $('bar-rgb'), barGray: $('bar-gray'), barBw: $('bar-bw'), lblRgb: $('lbl-rgb'), lblGray: $('lbl-gray'), lblBw: $('lbl-bw'), tabBenchBtn: $('tab-bench-btn'),
    traceBody: $('trace-body'), clearTraceBtn: $('clear-trace-btn'), generatedCode: $('generated-code'), copyCodeBtn: $('copy-code-btn'),
    status: $('status'), serviceDot: $('service-dot'), serviceStatusText: $('service-status-text'),
    scannerSelect: $('scanner-select'), ocrEngine: $('ocr-engine'), ocrLanguage: $('ocr-language'),
    docSelect: $('doc-select'), angleSlider: $('angle-slider'), angleVal: $('angle-val'),
    oxSlider: $('ox-slider'), oxVal: $('ox-val'), oySlider: $('oy-slider'), oyVal: $('oy-val'), optLidOpen: $('opt-lid-open'),
    dpiSelect: $('dpi-select'), colorSelect: $('color-select'),
    optDeskew: $('opt-deskew'), optAutocrop: $('opt-autocrop'), optOcr: $('opt-ocr'),
    lightbox: $('lightbox'), lbTitle: $('lb-title'), lbMeta: $('lb-meta'),
    lbZoomOut: $('lb-zoom-out'), lbZoomLevel: $('lb-zoom-level'), lbZoomIn: $('lb-zoom-in'),
    lbZoomFit: $('lb-zoom-fit'), lbZoom100: $('lb-zoom-100'), lbZoom200: $('lb-zoom-200'),
    lbDownload: $('lb-download'), lbClose: $('lb-close'), lbStage: $('lb-stage'), lbImg: $('lb-img')
};

const state = {
    traces: [],
    lastScan: null,
    lastImageId: null,
    redactedCount: 0,
    selRect: null, // normalized [x0, y0, x1, y1]
    dragStart: null,
    busy: false,
    sizes: { rgb: 0, gray: 0, bw: 0 },
    lb: { open: false, zoom: 1, panX: 0, panY: 0, dragging: false, sx: 0, sy: 0, url: null, tempUrl: null },
    toastTimer: null
};

function readSettings() {
    return {
        itemId: ui.docSelect.value,
        angleDeg: Number(ui.angleSlider.value),
        offsetX: Number(ui.oxSlider.value),
        offsetY: Number(ui.oySlider.value),
        lidOpen: ui.optLidOpen.checked,
        resolution: Number(ui.dpiSelect.value) || 200,
        pixelType: Number(ui.colorSelect.value),
        deskew: ui.optDeskew.checked,
        autoCrop: ui.optAutocrop.checked,
        autoOcr: ui.optOcr.checked
    };
}

function setStatus(msg, err = false) { ui.status.textContent = msg; ui.status.dataset.error = String(Boolean(err)); }
function showToast(msg, tone = 'info') { ui.toast.textContent = msg; ui.toast.dataset.tone = tone; ui.toast.hidden = false; clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => { ui.toast.hidden = true; }, tone === 'error' ? 4600 : 3200); }
function setViewerFeedback(msg, tone = 'info') { if (!ui.viewerFeedback) return; if (!msg) { ui.viewerFeedback.hidden = true; ui.viewerFeedback.textContent = ''; return; } ui.viewerFeedback.textContent = msg; ui.viewerFeedback.dataset.tone = tone; ui.viewerFeedback.hidden = false; }
async function runAction(btn, { busyText, doneText, errorText = 'Failed' }, fn) {
    if (!btn || btn.dataset.busy === 'true') return;
    const orig = btn.innerHTML; btn.dataset.busy = 'true'; btn.disabled = true; btn.classList.remove('is-done', 'is-error'); btn.classList.add('is-busy');
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${busyText}</span>`;
    try {
        await fn();
        btn.classList.remove('is-busy'); btn.classList.add('is-done'); btn.innerHTML = `<span aria-hidden="true">✓</span><span>${doneText}</span>`;
        setTimeout(() => { btn.classList.remove('is-done'); btn.innerHTML = orig; delete btn.dataset.busy; syncControls(); }, 1600);
    } catch (err) {
        btn.classList.remove('is-busy'); btn.classList.add('is-error'); btn.innerHTML = `<span aria-hidden="true">✕</span><span>${errorText}</span>`;
        setTimeout(() => { btn.classList.remove('is-error'); btn.innerHTML = orig; delete btn.dataset.busy; syncControls(); }, 2000);
        throw err;
    }
}
function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

let scene = null;
function initScene(replaceCanvas = false) {
    if (scene) { try { scene.dispose(); } catch { /* ignore */ } scene = null; }
    let canvas = $('scene-canvas');
    if (replaceCanvas && canvas && canvas.parentNode) {
        const fresh = document.createElement('canvas'); fresh.id = canvas.id; fresh.className = canvas.className;
        const lbl = canvas.getAttribute('aria-label'); if (lbl) fresh.setAttribute('aria-label', lbl);
        canvas.replaceWith(fresh); canvas = fresh;
    }
    try {
        scene = new BankFlatbedScene(canvas, {
            onContextLost() { ui.webglLostOverlay.hidden = false; setStatus('3D graphics context was reset. Your DWT pages are safe — click Restore 3D View.', true); },
            onContextRestored() { ui.webglLostOverlay.hidden = true; showToast('3D viewport restored', 'ok'); }
        });
        ui.webglLostOverlay.hidden = true;
    } catch (err) { console.error('[Bank KYC] 3D init error:', err); ui.webglLostOverlay.hidden = false; }
}
initScene();
window.addEventListener('resize', () => scene && scene.resize());

const bridge = new BankDwtBridge({
    onTrace(entry) { state.traces.unshift(entry); if (state.traces.length > 200) state.traces.pop(); renderTrace(); },
    onBufferChange() { syncControls(); }
});

function emitPreview(method, args, result) {
    state.traces.unshift({ ts: new Date().toISOString().slice(11, 23), method: `[PREVIEW] ${method}`, argsSummary: args, resultSummary: result, durationMs: 0, level: 'preview' });
    renderTrace();
}

function renderTrace() {
    ui.tabTraceCount.textContent = String(state.traces.length);
    ui.traceBody.replaceChildren();
    if (!state.traces.length) { ui.traceBody.innerHTML = '<tr><td colspan="5" class="empty-cell">Waiting for first scan…</td></tr>'; return; }
    state.traces.slice(0, 100).forEach(t => {
        const tr = document.createElement('tr'); tr.dataset.level = t.level || 'ok';
        [t.ts, t.method, t.argsSummary, t.resultSummary, t.durationMs || '—'].forEach(v => { const td = document.createElement('td'); td.textContent = String(v); tr.append(td); });
        ui.traceBody.append(tr);
    });
}

function syncControls() {
    const count = bridge.getBufferCount();
    const idx = bridge.getCurrentIndex();
    ui.tabBufCount.textContent = bridge.connected ? String(count) : (state.lastScan ? '1' : '0');
    ui.vPos.textContent = count ? `${idx + 1} / ${count}` : '0 / 0';
    const z = bridge.getZoomPercent();
    ui.vZoomLevel.textContent = z !== null ? `${z}%` : '—';
    const dis = !bridge.connected || !count || state.busy;
    const setDis = (b, v) => { if (b && b.dataset.busy !== 'true') b.disabled = v; };
    setDis(ui.vPrev, dis || idx <= 0);
    setDis(ui.vNext, dis || idx >= count - 1);
    [ui.vDeskew, ui.vCrop, ui.vRotate, ui.vDelete, ui.vZoomOut, ui.vZoomIn, ui.vZoomFit, ui.vZoom100, ui.vExportPdfa, ui.vExportTiff, ui.vEncrypt, ui.benchBtn, ui.tabBenchBtn].forEach(b => setDis(b, dis));
    setDis(ui.vOcr, dis || !bridge.ocrReady);
    setDis(ui.vInspect, bridge.connected ? !count : !state.lastScan);
    ui.applyEraseBtn.disabled = !state.selRect || (!state.lastScan && !count) || state.busy;
    ui.scPages.textContent = bridge.connected ? String(count) : (state.lastScan ? '1' : '0');
    ui.scErased.textContent = String(state.redactedCount);
}

function updateSettingsUI() {
    const s = readSettings();
    ui.angleVal.textContent = `${s.angleDeg.toFixed(1)}°`;
    ui.oxVal.textContent = `${s.offsetX} px`;
    ui.oyVal.textContent = `${s.offsetY} px`;
    const colLabel = s.pixelType === 2 ? 'RGB' : s.pixelType === 1 ? 'GRAY' : 'B&W';
    ui.scannerMetaChip.textContent = `FLATBED · ${s.resolution} DPI · ${colLabel}`;
    ui.generatedCode.textContent = generateCodeSnippet(s);
    if (scene) scene.setLidOpen(s.lidOpen);
    refreshLivePlaten();
}

let platenTimer = null;
function refreshLivePlaten() {
    clearTimeout(platenTimer);
    platenTimer = setTimeout(async () => {
        const s = readSettings();
        const r = await renderFlatbedScan(s);
        if (scene) scene.setPlatenCanvas(r.canvas);
    }, 60);
}

function renderRedactCanvas() {
    const c = ui.redactCanvas;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, c.width, c.height);
    if (state.lastScan && state.lastScan.canvas) {
        ctx.drawImage(state.lastScan.canvas, 0, 0, c.width, c.height);
    } else {
        ctx.fillStyle = '#475569';
        ctx.font = '600 22px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Scan a flatbed document first', c.width / 2, c.height / 2);
    }
    if (state.selRect) {
        const [x0, y0, x1, y1] = state.selRect;
        const rx = x0 * c.width, ry = y0 * c.height, rw = (x1 - x0) * c.width, rh = (y1 - y0) * c.height;
        ctx.save();
        ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 6]);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
    }
}

function renderRedactPresets(itemId) {
    ui.redactPresets.replaceChildren();
    const item = DOC_ITEMS[itemId];
    if (!item || !item.redactionPresets) return;
    Object.values(item.redactionPresets).forEach(p => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aml-mini-btn';
        btn.textContent = `Select: ${p.label}`;
        btn.addEventListener('click', () => {
            state.selRect = p.normRect.slice();
            renderRedactCanvas();
            syncControls();
        });
        ui.redactPresets.append(btn);
    });
}

function updateSizeBars(sizes) {
    state.sizes = sizes;
    const max = Math.max(1, sizes.rgb, sizes.gray, sizes.bw);
    ui.barRgb.style.width = `${sizes.rgb ? Math.max(4, (sizes.rgb / max) * 100) : 0}%`;
    ui.barGray.style.width = `${sizes.gray ? Math.max(4, (sizes.gray / max) * 100) : 0}%`;
    ui.barBw.style.width = `${sizes.bw ? Math.max(4, (sizes.bw / max) * 100) : 0}%`;
    ui.lblRgb.textContent = sizes.rgb ? `${(sizes.rgb / 1024).toFixed(1)} KB` : '—';
    ui.lblGray.textContent = sizes.gray ? `${(sizes.gray / 1024).toFixed(1)} KB` : '—';
    ui.lblBw.textContent = sizes.bw ? `${(sizes.bw / 1024).toFixed(1)} KB` : '—';
    if (scene) scene.updateMonitor({ sizes });
}

function switchTab(name) {
    ui.tabs.forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('is-active', on); t.setAttribute('aria-selected', String(on)); });
    Object.entries(ui.tabPanels).forEach(([k, p]) => { p.hidden = k !== name; });
    if (name === 'viewer' && bridge.connected) requestAnimationFrame(() => bridge.refreshViewerLayout());
    if (name === 'redact') renderRedactCanvas();
}

async function handleConnect() {
    ui.connectBtn.disabled = ui.sideConnectBtn.disabled = true;
    try {
        switchTab('viewer');
        ui.dwtViewerPreview.hidden = true;
        ui.dwtViewerHost.hidden = false;
        const info = await bridge.connect(ui.dwtViewerHost);
        ui.serviceChip.classList.add('is-live');
        ui.serviceChipLabel.textContent = 'DWT 19.5.2 LIVE';
        ui.serviceDot.classList.add('is-live');
        ui.connectBtnLabel.textContent = 'DWT Connected';
        ui.scCoreSub.textContent = 'Live Dynamic Web TWAIN 19.5.2 execution';
        ui.scCorePill.textContent = 'live dwt'; ui.scCorePill.dataset.tone = 'live';
        ui.scAddonsPill.textContent = info.ocrReady ? 'ocr ready' : 'no ocr'; ui.scAddonsPill.dataset.tone = 'live';
        ui.serviceStatusText.textContent = `Connected. ${info.devices.length} scanner(s) · OCR ${info.ocrReady ? 'ready' : 'unavailable'}.`;
        ui.scannerSelect.replaceChildren();
        info.devices.forEach((d, i) => ui.scannerSelect.add(new Option(d.displayName || d.name || `Scanner ${i + 1}`, String(i))));
        ui.scannerSelect.disabled = ui.scanDeviceBtn.disabled = info.devices.length === 0;
        ui.ocrEngine.replaceChildren();
        if (info.ocrReady) {
            info.ocrEngines.forEach(e => ui.ocrEngine.add(new Option(e.name, e.name)));
            fillOcrLangs(info.ocrEngines[0].name);
            ui.ocrEngine.disabled = ui.ocrLanguage.disabled = false;
        }
        if (scene) scene.updateMonitor({ connected: true, ticker: 'DWT 19.5.2 connected — ready for real flatbed scans & Erase().' });
        showToast('Connected to Dynamic Web TWAIN 19.5.2');
        syncControls();
    } catch (err) {
        ui.dwtViewerHost.hidden = true;
        ui.dwtViewerPreview.hidden = false;
        setStatus(`Connection failed: ${(err && err.message) || err}`, true);
    } finally { ui.connectBtn.disabled = ui.sideConnectBtn.disabled = false; }
}

function fillOcrLangs(name) {
    ui.ocrLanguage.replaceChildren();
    const eng = bridge.ocrEngines.find(e => e.name === name);
    ((eng && eng.languages) || []).forEach(l => ui.ocrLanguage.add(new Option(l, l)));
}

async function scanPlaten() {
    if (state.busy) return;
    state.busy = true;
    state.selRect = null;
    syncControls();
    const s = readSettings();
    setStatus('Sweeping CCD light bar across A4 glass platen…');
    try {
        const rendered = await renderFlatbedScan(s);
        if (scene) {
            scene.setPlatenCanvas(rendered.canvas);
            await scene.animateScanSweep();
        }
        state.lastScan = rendered;
        state.redactedCount = 0;

        if (bridge.connected) {
            bridge.clearAll();
            const { index, imageId } = await bridge.loadBlobPage(rendered.file, rendered.file.name);
            state.lastImageId = imageId;
            let deskewed = false;
            if (s.deskew) {
                const res = await bridge.measureAndDeskew(index, 0.2);
                deskewed = res.rotated;
                ui.scSkew.textContent = `${res.angle.toFixed(1)}°`;
            }
            let cropped = false;
            if (s.autoCrop) {
                const idx = bridge.resolveLiveIndex(imageId, index);
                if (idx >= 0) {
                    const pad = 0.06;
                    await bridge.cropRect(idx, rendered.width * pad, rendered.height * pad, rendered.width * (1 - pad), rendered.height * (1 - pad));
                    cropped = true;
                }
            }
            if (s.autoOcr && bridge.ocrReady) {
                const idx = bridge.resolveLiveIndex(imageId, index);
                if (idx >= 0) {
                    const txt = await bridge.recognizePage(idx, ui.ocrEngine.value, ui.ocrLanguage.value);
                    const f = extractKycFields(txt);
                    ui.scId.textContent = f.idNo || f.account || '—';
                    ui.scAmount.textContent = f.amount || '—';
                }
            }
            // Refresh lastScan canvas from live post-DWT buffer so redaction canvas matches exact DWT coordinates!
            const liveBlob = await bridge.exportBlob([bridge.resolveLiveIndex(imageId, index)], 'png');
            const liveUrl = URL.createObjectURL(liveBlob);
            await loadUrlIntoLastScan(liveUrl);
            ui.scSize.textContent = `${Math.round(liveBlob.size / 1024)} KB`;
            if (scene) scene.updateMonitor({ docTitle: rendered.item.label, thumbCanvas: state.lastScan.canvas, deskewed, cropped, redactedCount: 0, encrypted: false, ticker: `DWT 19.5.2 captured ${rendered.item.label} (${rendered.width}×${rendered.height}).` });
            setStatus(`Captured ${rendered.item.label} into real DWT 19.5.2 buffer. Try the "PII Redaction & Bit-Depth" tab or click Enlarge.`);
        } else {
            emitPreview('LoadImageFromBinary', rendered.file.name, 'preview only');
            ui.scSkew.textContent = `${s.angleDeg.toFixed(1)}°`;
            ui.scId.textContent = rendered.item.expectedFields.idNo || rendered.item.expectedFields.account || '—';
            ui.scAmount.textContent = rendered.item.expectedFields.amount || '—';
            ui.scSize.textContent = `${Math.round(rendered.blob.size / 1024)} KB`;
            renderPreviewGallery();
            if (scene) scene.updateMonitor({ docTitle: rendered.item.label, thumbCanvas: rendered.canvas, deskewed: s.deskew, cropped: s.autoCrop, redactedCount: 0, ticker: 'Preview scan ready — connect DWT Service for real Erase() & PDF/A.' });
            setStatus('Preview scan complete. Click Enlarge to inspect or Connect DWT Service to run real SDK operations.');
        }
        renderRedactPresets(s.itemId);
        renderRedactCanvas();
    } catch (err) {
        setStatus(`Flatbed scan failed: ${(err && err.message) || err}`, true);
    } finally { state.busy = false; syncControls(); }
}

function loadUrlIntoLastScan(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            state.lastScan = { ...state.lastScan, canvas: c, previewUrl: url, width: c.width, height: c.height };
            resolve();
        };
        img.onerror = () => resolve();
        img.src = url;
    });
}

function renderPreviewGallery() {
    if (bridge.connected || !state.lastScan) return;
    ui.previewGallery.replaceChildren();
    const card = document.createElement('div'); card.className = 'preview-card'; card.style.maxWidth = '280px';
    const img = document.createElement('img'); img.src = state.lastScan.previewUrl; img.alt = state.lastScan.item.label;
    const meta = document.createElement('div'); meta.className = 'preview-card-meta';
    meta.innerHTML = `<strong>${state.lastScan.item.label}</strong><div>${state.lastScan.width}×${state.lastScan.height} px · Click to enlarge</div>`;
    card.append(img, meta);
    card.addEventListener('click', () => openLightbox(state.lastScan.previewUrl, state.lastScan.item.label));
    ui.previewGallery.append(card);
}

async function applyPermanentErase() {
    if (!state.selRect || !state.lastScan) return;
    const [x0, y0, x1, y1] = state.selRect;
    const px = [x0 * state.lastScan.width, y0 * state.lastScan.height, x1 * state.lastScan.width, y1 * state.lastScan.height];
    try {
        if (bridge.connected && bridge.getBufferCount() > 0) {
            const idx = bridge.getCurrentIndex();
            await bridge.eraseRect(idx, px[0], px[1], px[2], px[3], 'PII');
            const blob = await bridge.exportBlob([idx], 'png');
            await loadUrlIntoLastScan(URL.createObjectURL(blob));
            showToast('PII pixels permanently erased via DWT EraseAsync()');
        } else {
            const ctx = state.lastScan.canvas.getContext('2d');
            ctx.fillStyle = '#000000';
            ctx.fillRect(px[0], px[1], px[2] - px[0], px[3] - px[1]);
            state.lastScan.previewUrl = state.lastScan.canvas.toDataURL('image/png');
            emitPreview('EraseAsync', `[${px.map(Math.round).join(',')}]`, 'Preview black box (connect DWT for real pixel erase)');
            renderPreviewGallery();
            showToast('Preview redaction applied — connect DWT for real EraseAsync()');
        }
        state.redactedCount += 1;
        state.selRect = null;
        renderRedactCanvas();
        if (scene) {
            scene.triggerDataPulse(0xef4444);
            scene.updateMonitor({ thumbCanvas: state.lastScan.canvas, redactedCount: state.redactedCount, ticker: `Permanent pixel redaction applied (${state.redactedCount} zone(s) erased).` });
        }
        syncControls();
    } catch (err) { setStatus(`Erase failed: ${(err && err.message) || err}`, true); }
}

async function runBitDepthBenchmark() {
    if (!bridge.connected || !state.lastScan) return;
    state.busy = true; syncControls();
    setStatus('Running real DWT RGB → Grayscale → B&W file-size benchmark…');
    try {
        const s = readSettings();
        const rgbScan = await renderFlatbedScan({ ...s, pixelType: 2 });
        bridge.clearAll();
        await bridge.loadBlobPage(rgbScan.file, 'bench-rgb.png');
        const rgbPdf = await bridge.exportBlob([0], 'tiff');
        await bridge.convertToGrayScale(0);
        const grayPdf = await bridge.exportBlob([0], 'tiff');
        await bridge.convertToBW(0);
        const bwPdf = await bridge.exportBlob([0], 'tiff');
        updateSizeBars({ rgb: rgbPdf.size, gray: grayPdf.size, bw: bwPdf.size });
        setStatus(`Benchmark complete (real DWT TIFF blobs): RGB ${(rgbPdf.size / 1024).toFixed(1)} KB · Gray ${(grayPdf.size / 1024).toFixed(1)} KB · B&W ${(bwPdf.size / 1024).toFixed(1)} KB.`);
        switchTab('redact');
    } catch (err) { setStatus(`Benchmark failed: ${(err && err.message) || err}`, true); }
    finally { state.busy = false; syncControls(); }
}

async function sealAesEnvelope() {
    if (!bridge.connected || !bridge.getBufferCount()) return;
    try {
        const pdf = await bridge.exportBlob([bridge.getCurrentIndex()], 'pdfa', 'Encrypted KYC Doc');
        const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, await pdf.arrayBuffer());
        const digest = await crypto.subtle.digest('SHA-256', cipher);
        const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
        const env = { algorithm: 'AES-256-GCM', ivBase64: btoa(String.fromCharCode(...iv)), ciphertextBytes: cipher.byteLength, sha256: hex, createdAt: new Date().toISOString() };
        downloadBlob(new Blob([JSON.stringify(env, null, 2)], { type: 'application/json' }), 'kyc-encrypted-envelope.json');
        ui.scEnv.textContent = 'AES Sealed';
        if (scene) { scene.triggerDataPulse(0x38bdf8); scene.updateMonitor({ encrypted: true, ticker: `AES-256-GCM envelope sealed (${Math.round(cipher.byteLength / 1024)} KB, SHA-256 logged).` }); }
        showToast('AES-256-GCM envelope downloaded');
    } catch (err) { setStatus(`Encryption failed: ${(err && err.message) || err}`, true); }
}

/* Lightbox */
function renderLb() {
    const nw = ui.lbImg.naturalWidth || 850, nh = ui.lbImg.naturalHeight || 1100, z = state.lb.zoom;
    ui.lbImg.style.width = `${Math.round(nw * z)}px`;
    ui.lbImg.style.height = `${Math.round(nh * z)}px`;
    ui.lbImg.style.transform = `translate(${Math.round(state.lb.panX)}px, ${Math.round(state.lb.panY)}px)`;
    ui.lbZoomLevel.textContent = `${Math.round(z * 100)}%`;
}
function fitLb() {
    const nw = ui.lbImg.naturalWidth || 850, nh = ui.lbImg.naturalHeight || 1100;
    state.lb.zoom = Math.max(0.25, Math.min(1.5, Math.min((ui.lbStage.clientWidth - 40) / nw, (ui.lbStage.clientHeight - 40) / nh)));
    state.lb.panX = state.lb.panY = 0;
    renderLb();
}
function openLightbox(url, title) {
    state.lb.open = true; state.lb.url = url;
    ui.lbTitle.textContent = title || 'KYC Scan';
    ui.lightbox.hidden = false; document.body.classList.add('lb-open');
    ui.lbImg.onload = () => { ui.lbMeta.textContent = `${ui.lbImg.naturalWidth}×${ui.lbImg.naturalHeight} px`; fitLb(); };
    ui.lbImg.src = url;
}
function closeLightbox() {
    if (!state.lb.open) return;
    state.lb.open = false; ui.lightbox.hidden = true; document.body.classList.remove('lb-open');
    if (state.lb.tempUrl) { URL.revokeObjectURL(state.lb.tempUrl); state.lb.tempUrl = null; }
}

/* Events */
ui.connectBtn.addEventListener('click', handleConnect);
ui.sideConnectBtn.addEventListener('click', handleConnect);
ui.scanPlatenBtn.addEventListener('click', scanPlaten);
ui.scanDeviceBtn.addEventListener('click', async () => {
    const dev = bridge.devices[Number(ui.scannerSelect.value)];
    if (!dev || !bridge.connected) return;
    try { await bridge.acquireFlatbed(dev, { Resolution: Number(ui.dpiSelect.value), PixelType: Number(ui.colorSelect.value) }); syncControls(); }
    catch (err) { setStatus(`Device scan failed: ${(err && err.message) || err}`, true); }
});
ui.benchBtn.addEventListener('click', runBitDepthBenchmark);
ui.tabBenchBtn.addEventListener('click', runBitDepthBenchmark);
ui.resetBtn.addEventListener('click', () => {
    if (bridge.connected) bridge.clearAll();
    state.lastScan = null; state.selRect = null; state.redactedCount = 0;
    updateSizeBars({ rgb: 0, gray: 0, bw: 0 });
    ui.previewGallery.innerHTML = '<p class="empty-msg">Click <strong>Scan Flatbed Platen</strong> to capture a document.</p>';
    renderRedactCanvas(); syncControls();
});
ui.camBtns.forEach(b => b.addEventListener('click', () => { ui.camBtns.forEach(x => x.classList.toggle('is-active', x === b)); scene && scene.setCameraPreset(b.dataset.cam); }));
ui.snapshotBtn.addEventListener('click', () => { if (!scene) return; const a = document.createElement('a'); a.href = scene.captureViewportPng(); a.download = 'bank-teller-kyc.png'; a.click(); });
ui.tabs.forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));

ui.vPrev.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() - 1));
ui.vNext.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() + 1));
ui.webglRestoreBtn.addEventListener('click', () => { initScene(true); updateSettingsUI(); if (state.lastScan && scene) scene.updateMonitor({ docTitle: state.lastScan.item.label, thumbCanvas: state.lastScan.canvas, redactedCount: state.redactedCount, connected: bridge.connected }); showToast('3D viewport restored', 'ok'); });
ui.ocrCopyBtn.addEventListener('click', async () => { try { await navigator.clipboard.writeText(ui.ocrOutput.textContent || ''); showToast('OCR text copied', 'ok'); } catch { showToast('Select text manually to copy'); } });
ui.ocrCloseBtn.addEventListener('click', () => { ui.ocrPanel.hidden = true; });
ui.vDeskew.addEventListener('click', () => runAction(ui.vDeskew, { busyText: 'Deskewing…', doneText: 'Deskewed' }, async () => { const res = await bridge.measureAndDeskew(bridge.getCurrentIndex(), 0.2); ui.scSkew.textContent = `${res.angle.toFixed(1)}°`; setViewerFeedback(`Skew angle ${res.angle.toFixed(2)}°${res.rotated ? ' corrected.' : ' — already straight.'}`, 'ok'); showToast('Deskew complete', 'ok'); }).catch(e => { setViewerFeedback(`Deskew failed: ${e.message || e}`, 'error'); showToast(`Deskew failed: ${e.message || e}`, 'error'); }));
ui.vCrop.addEventListener('click', () => runAction(ui.vCrop, { busyText: 'Trimming…', doneText: 'Trimmed' }, async () => {
    const idx = bridge.getCurrentIndex(); const info = bridge.getImageInfo(idx) || { width: 850, height: 1100 };
    await bridge.cropRect(idx, info.width * 0.06, info.height * 0.06, info.width * 0.94, info.height * 0.94);
    const b = await bridge.exportBlob([idx], 'png'); await loadUrlIntoLastScan(URL.createObjectURL(b)); renderRedactCanvas();
    setViewerFeedback('Glass border trimmed via CropAsync().', 'ok'); showToast('Border trimmed', 'ok');
}).catch(e => { setViewerFeedback(`Crop failed: ${e.message || e}`, 'error'); showToast(`Crop failed: ${e.message || e}`, 'error'); }));
ui.vRotate.addEventListener('click', () => bridge.rotateCurrentRight());
ui.vDelete.addEventListener('click', () => bridge.removePage(bridge.getCurrentIndex()));
ui.vZoomOut.addEventListener('click', () => bridge.zoom('out'));
ui.vZoomIn.addEventListener('click', () => bridge.zoom('in'));
ui.vZoomFit.addEventListener('click', () => bridge.zoom('fit'));
ui.vZoom100.addEventListener('click', () => bridge.zoom('100'));
ui.vOcr.addEventListener('click', () => {
    const idx = bridge.getCurrentIndex();
    runAction(ui.vOcr, { busyText: 'Running OCR…', doneText: 'OCR Ready', errorText: 'OCR Failed' }, async () => {
        setViewerFeedback(`Running local OCRConnector on Page ${idx + 1}…`, 'busy');
        const t = await bridge.recognizePage(idx, ui.ocrEngine.value, ui.ocrLanguage.value);
        const n = (t || '').length;
        ui.ocrPanelTitle.textContent = `OCR Result — Page ${idx + 1} (${n} chars)`;
        ui.ocrOutput.textContent = t || '(No text found)';
        ui.ocrPanel.hidden = false; ui.ocrPanel.classList.remove('is-flash'); void ui.ocrPanel.offsetWidth; ui.ocrPanel.classList.add('is-flash');
        ui.ocrPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const msg = n ? `OCR extracted ${n} char(s) from Page ${idx + 1} — see panel below.` : `OCR finished: no text detected.`;
        setViewerFeedback(msg, 'ok'); setStatus(msg); showToast(msg, 'ok');
    }).catch(e => { const m = `OCR failed: ${e.message || e}`; setViewerFeedback(m, 'error'); setStatus(m, true); showToast(m, 'error'); });
});
ui.vEncrypt.addEventListener('click', () => runAction(ui.vEncrypt, { busyText: 'Sealing…', doneText: 'Sealed' }, async () => { await sealAesEnvelope(); setViewerFeedback('AES-256-GCM envelope downloaded locally.', 'ok'); }).catch(e => { setViewerFeedback(`Seal failed: ${e.message || e}`, 'error'); showToast(`Seal failed: ${e.message || e}`, 'error'); }));
ui.vExportPdfa.addEventListener('click', () => runAction(ui.vExportPdfa, { busyText: 'Building…', doneText: 'Downloaded' }, async () => { const b = await bridge.exportBlob([bridge.getCurrentIndex()], 'pdfa'); downloadBlob(b, 'kyc-document-pdfa3b.pdf'); const m = `Downloaded kyc-document-pdfa3b.pdf (${Math.round(b.size / 1024)} KB).`; setViewerFeedback(m, 'ok'); showToast(m, 'ok'); }).catch(e => { const m = `PDF/A failed: ${e.message || e}`; setViewerFeedback(m, 'error'); showToast(m, 'error'); }));
ui.vExportTiff.addEventListener('click', () => runAction(ui.vExportTiff, { busyText: 'Building…', doneText: 'Downloaded' }, async () => { const b = await bridge.exportBlob([bridge.getCurrentIndex()], 'tiff'); downloadBlob(b, 'kyc-document.tif'); const m = `Downloaded kyc-document.tif (${Math.round(b.size / 1024)} KB).`; setViewerFeedback(m, 'ok'); showToast(m, 'ok'); }).catch(e => { const m = `TIFF failed: ${e.message || e}`; setViewerFeedback(m, 'error'); showToast(m, 'error'); }));
ui.vInspect.addEventListener('click', async () => {
    if (bridge.connected && bridge.getBufferCount()) {
        const b = await bridge.exportBlob([bridge.getCurrentIndex()], 'png');
        state.lb.tempUrl = URL.createObjectURL(b);
        openLightbox(state.lb.tempUrl, `DWT Buffer — Page ${bridge.getCurrentIndex() + 1}`);
    } else if (state.lastScan) openLightbox(state.lastScan.previewUrl, state.lastScan.item.label);
});

// Interactive drag-to-redact rectangle on #redact-canvas
ui.redactCanvas.addEventListener('pointerdown', (ev) => {
    const r = ui.redactCanvas.getBoundingClientRect();
    state.dragStart = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
});
ui.redactCanvas.addEventListener('pointermove', (ev) => {
    if (!state.dragStart) return;
    const r = ui.redactCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    const y = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
    state.selRect = [Math.min(state.dragStart[0], x), Math.min(state.dragStart[1], y), Math.max(state.dragStart[0], x), Math.max(state.dragStart[1], y)];
    renderRedactCanvas();
});
window.addEventListener('pointerup', () => { if (state.dragStart) { state.dragStart = null; syncControls(); } });
ui.applyEraseBtn.addEventListener('click', applyPermanentErase);
ui.clearRectBtn.addEventListener('click', () => { state.selRect = null; renderRedactCanvas(); syncControls(); });

ui.lbClose.addEventListener('click', closeLightbox);
ui.lbZoomOut.addEventListener('click', () => { state.lb.zoom = Math.max(0.25, state.lb.zoom / 1.25); renderLb(); });
ui.lbZoomIn.addEventListener('click', () => { state.lb.zoom = Math.min(4, state.lb.zoom * 1.25); renderLb(); });
ui.lbZoomFit.addEventListener('click', fitLb);
ui.lbZoom100.addEventListener('click', () => { state.lb.zoom = 1; state.lb.panX = state.lb.panY = 0; renderLb(); });
ui.lbZoom200.addEventListener('click', () => { state.lb.zoom = 2; state.lb.panX = state.lb.panY = 0; renderLb(); });
ui.lbDownload.addEventListener('click', () => { if (!state.lb.url) return; const a = document.createElement('a'); a.href = state.lb.url; a.download = 'kyc-inspect.png'; a.click(); });
ui.lbStage.addEventListener('wheel', (ev) => { if (!state.lb.open) return; ev.preventDefault(); state.lb.zoom = Math.max(0.25, Math.min(4, state.lb.zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15))); renderLb(); }, { passive: false });
window.addEventListener('keydown', (ev) => { if (state.lb.open && ev.key === 'Escape') closeLightbox(); });

ui.docSelect.addEventListener('change', () => {
    const item = DOC_ITEMS[ui.docSelect.value];
    if (item) { ui.angleSlider.value = item.defaultAngle; ui.oxSlider.value = item.defaultX; ui.oySlider.value = item.defaultY; renderRedactPresets(item.id); }
    updateSettingsUI();
});
[ui.angleSlider, ui.oxSlider, ui.oySlider, ui.optLidOpen, ui.dpiSelect, ui.colorSelect, ui.optDeskew, ui.optAutocrop, ui.optOcr].forEach(el => {
    el.addEventListener('input', updateSettingsUI); el.addEventListener('change', updateSettingsUI);
});
ui.ocrEngine.addEventListener('change', () => fillOcrLangs(ui.ocrEngine.value));
ui.clearTraceBtn.addEventListener('click', () => { state.traces = []; renderTrace(); });
ui.copyCodeBtn.addEventListener('click', () => navigator.clipboard?.writeText(ui.generatedCode.textContent || ''));

renderRedactPresets('id-pair');
updateSettingsUI();
renderRedactCanvas();
syncControls();
