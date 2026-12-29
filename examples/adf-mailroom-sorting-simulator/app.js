/*
 * Main controller for the 3D ADF Mailroom & Claims Sorting Lab.
 *
 * Orchestrates the Three.js ADF scene, procedural barcode-bearing document
 * generation, Preview Mode fallback when DWT Service is not connected, and the
 * live Dynamic Web TWAIN 19.5.2 execution pipeline (both LoadImageFromBinary
 * from the 3D virtual hopper and AcquireImageAsync from physical/virtual scanners).
 */

import {
    PRESETS,
    getCaseDefinition,
    createStackFromPreset,
    createExtraClaimCase,
    renderSheetSide,
    extractClaimFields
} from './document-factory.js';
import { AdfMailroomScene } from './adf-scene.js';
import { DwtBridge, generateCodeSnippet } from './dwt-bridge.js';

const $ = (id) => document.getElementById(id);

const ui = {
    app: $('app'),
    viewport: $('viewport'),
    sceneCanvas: $('scene-canvas'),
    serviceChip: $('service-chip'),
    serviceChipLabel: $('service-chip-label'),
    scannerMetaChip: $('scanner-meta-chip'),
    progressChip: $('progress-chip'),
    camBtns: Array.from(document.querySelectorAll('[data-cam]')),
    snapshotBtn: $('snapshot-btn'),
    fullscreenBtn: $('fullscreen-btn'),
    cisFront: $('cis-front-canvas'),
    cisBack: $('cis-back-canvas'),
    cisFrontCard: $('cis-front-card'),
    cisBackCard: $('cis-back-card'),
    toast: $('toast'),
    webglLostOverlay: $('webgl-lost-overlay'),
    webglRestoreBtn: $('webgl-restore-btn'),
    jamOverlay: $('jam-overlay'),
    jamSheetNo: $('jam-sheet-no'),
    jamClearBtn: $('jam-clear-btn'),

    connectBtn: $('connect-btn'),
    connectBtnLabel: $('connect-btn-label'),
    sideConnectBtn: $('side-connect-btn'),
    feedBtn: $('feed-btn'),
    feedBtnLabel: $('feed-btn-label'),
    scanDeviceBtn: $('scan-device-btn'),
    pauseBtn: $('pause-btn'),
    resetBtn: $('reset-btn'),

    scCoreSub: $('sc-core-sub'),
    scCorePill: $('sc-core-pill'),
    scPages: $('sc-pages'),
    scBlanks: $('sc-blanks'),
    scSkew: $('sc-skew'),
    scLatency: $('sc-latency'),
    scAddonsSub: $('sc-addons-sub'),
    scAddonsPill: $('sc-addons-pill'),
    scCases: $('sc-cases'),
    scBarcodes: $('sc-barcodes'),
    scOcrFields: $('sc-ocr-fields'),
    scArchive: $('sc-archive'),

    tabs: Array.from(document.querySelectorAll('[data-tab]')),
    tabPanels: {
        viewer: $('tab-viewer'),
        cases: $('tab-cases'),
        trace: $('tab-trace')
    },
    tabBufferCount: $('tab-buffer-count'),
    tabCasesCount: $('tab-cases-count'),
    tabTraceCount: $('tab-trace-count'),

    tagBar: $('tag-bar'),
    vPrev: $('v-prev'),
    vPos: $('v-pos'),
    vNext: $('v-next'),
    vRotate: $('v-rotate'),
    vDelete: $('v-delete'),
    vZoomOut: $('v-zoom-out'),
    vZoomLevel: $('v-zoom-level'),
    vZoomFit: $('v-zoom-fit'),
    vZoom100: $('v-zoom-100'),
    vZoomIn: $('v-zoom-in'),
    vInspect: $('v-inspect'),
    vOcr: $('v-ocr'),
    vExportPdfa: $('v-export-pdfa'),
    vExportTiff: $('v-export-tiff'),
    vExportPng: $('v-export-png'),
    viewerFeedback: $('viewer-feedback'),
    dwtViewerHost: $('dwt-viewer'),
    dwtViewerPreview: $('dwt-viewer-preview'),
    previewGallery: $('preview-gallery'),
    ocrPanel: $('ocr-panel'),
    ocrPanelTitle: $('ocr-panel-title'),
    ocrCopyBtn: $('ocr-copy-btn'),
    ocrCloseBtn: $('ocr-close-btn'),
    ocrOutput: $('ocr-output'),

    lightbox: $('lightbox'),
    lbTitle: $('lb-title'),
    lbMeta: $('lb-meta'),
    lbPrev: $('lb-prev'),
    lbNext: $('lb-next'),
    lbZoomOut: $('lb-zoom-out'),
    lbZoomLevel: $('lb-zoom-level'),
    lbZoomIn: $('lb-zoom-in'),
    lbZoomFit: $('lb-zoom-fit'),
    lbZoom100: $('lb-zoom-100'),
    lbZoom200: $('lb-zoom-200'),
    lbDownload: $('lb-download'),
    lbClose: $('lb-close'),
    lbStage: $('lb-stage'),
    lbImg: $('lb-img'),
    lbLoading: $('lb-loading'),

    casesContainer: $('cases-container'),
    traceBody: $('trace-body'),
    traceFilterLive: $('trace-filter-live'),
    exportSessionBtn: $('export-session-btn'),
    clearTraceBtn: $('clear-trace-btn'),
    generatedCode: $('generated-code'),
    copyCodeBtn: $('copy-code-btn'),

    status: $('status'),
    serviceDot: $('service-dot'),
    serviceStatusText: $('service-status-text'),
    scannerSelect: $('scanner-select'),
    ocrEngine: $('ocr-engine'),
    ocrLanguage: $('ocr-language'),

    presetSelect: $('preset-select'),
    presetDesc: $('preset-desc'),
    stackCountPill: $('stack-count-pill'),
    stackList: $('stack-list'),
    addCaseBtn: $('add-case-btn'),
    resetStackBtn: $('reset-stack-btn'),

    dpiSelect: $('dpi-select'),
    colorSelect: $('color-select'),
    ppmSlider: $('ppm-slider'),
    ppmVal: $('ppm-val'),
    skewSlider: $('skew-slider'),
    skewVal: $('skew-val'),
    bleedSlider: $('bleed-slider'),
    bleedVal: $('bleed-val'),
    fadeSlider: $('fade-slider'),
    fadeVal: $('fade-val'),
    optDuplex: $('opt-duplex'),
    optDeskew: $('opt-deskew'),
    optBlank: $('opt-blank'),
    optBarcode: $('opt-barcode'),
    optExcludeSep: $('opt-exclude-sep'),
    optOcr: $('opt-ocr'),
    optJam: $('opt-jam'),
    optUpside: $('opt-upside')
};

const state = {
    presetId: 'mixed-claims',
    extraCaseSeq: 0,
    stack: [],
    activeSheetIdx: -1,
    running: false,
    paused: false,
    jammed: false,
    activeTag: '',
    objectUrls: [],
    previewRecords: [],
    cases: new Map(),
    traces: [],
    metrics: {
        captured: 0,
        kept: 0,
        trueBlanks: 0,
        blanksDropped: 0,
        skewDeltas: [],
        latenciesMs: [],
        barcodesRead: 0,
        ocrFieldsFound: 0
    },
    lastCisFrontUrl: null,
    lastCisFrontTitle: 'Front CIS Scan',
    lastCisFrontCanvas: null,
    lastCisBackUrl: null,
    lastCisBackTitle: 'Back CIS Scan',
    lastCisBackCanvas: null,
    liveTagCounts: new Map(),
    liveTotalCount: 0,
    dbrFallbackNotified: false,
    lightbox: {
        open: false,
        items: [],
        index: 0,
        zoom: 1,
        panX: 0,
        panY: 0,
        dragging: false,
        startX: 0,
        startY: 0,
        tempUrl: null,
        currentUrl: null,
        loadSeq: 0
    },
    toastTimer: null
};

function readSettings() {
    return {
        resolution: Number(ui.dpiSelect.value) || 200,
        pixelType: Number(ui.colorSelect.value),
        ppm: Number(ui.ppmSlider.value) || 60,
        skewJitterDeg: Number(ui.skewSlider.value),
        bleedThroughPct: Number(ui.bleedSlider.value),
        thermalFadePct: Number(ui.fadeSlider.value),
        duplex: ui.optDuplex.checked,
        deskew: ui.optDeskew.checked,
        removeBlank: ui.optBlank.checked,
        barcodeSplit: ui.optBarcode.checked,
        excludeSeparators: ui.optExcludeSep.checked,
        autoOcr: ui.optOcr.checked,
        simulateJam: ui.optJam.checked,
        upsideDownReceipt: ui.optUpside.checked
    };
}

function setStatus(message, isError = false) {
    ui.status.textContent = message;
    ui.status.dataset.error = String(Boolean(isError));
}

function showToast(message, tone = 'info') {
    ui.toast.textContent = message;
    ui.toast.dataset.tone = tone;
    ui.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { ui.toast.hidden = true; }, tone === 'error' ? 4800 : 3400);
}

function setViewerFeedback(message, tone = 'info') {
    if (!ui.viewerFeedback) return;
    if (!message) {
        ui.viewerFeedback.hidden = true;
        ui.viewerFeedback.textContent = '';
        return;
    }
    ui.viewerFeedback.textContent = message;
    ui.viewerFeedback.dataset.tone = tone;
    ui.viewerFeedback.hidden = false;
}

async function runActionWithFeedback(btn, { busyText, doneText, errorText = 'Failed' }, fn) {
    if (!btn || btn.dataset.busy === 'true') return;
    const origHtml = btn.innerHTML;
    const wasDisabled = btn.disabled;
    btn.dataset.busy = 'true';
    btn.disabled = true;
    btn.classList.remove('is-done', 'is-error');
    btn.classList.add('is-busy');
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${busyText}</span>`;
    try {
        await fn();
        btn.classList.remove('is-busy');
        btn.classList.add('is-done');
        btn.innerHTML = `<span aria-hidden="true">✓</span><span>${doneText}</span>`;
        setTimeout(() => {
            btn.classList.remove('is-done');
            btn.innerHTML = origHtml;
            delete btn.dataset.busy;
            syncViewerControls();
        }, 1600);
    } catch (err) {
        btn.classList.remove('is-busy');
        btn.classList.add('is-error');
        btn.innerHTML = `<span aria-hidden="true">✕</span><span>${errorText}</span>`;
        setTimeout(() => {
            btn.classList.remove('is-error');
            btn.innerHTML = origHtml;
            delete btn.dataset.busy;
            btn.disabled = wasDisabled;
            syncViewerControls();
        }, 2000);
        throw err;
    }
}

function revokeUrls() {
    state.objectUrls.forEach(url => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } });
    state.objectUrls = [];
}

function trackUrl(url) {
    if (url) state.objectUrls.push(url);
    return url;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ----------------------------------------------------- initialize engine */

let scene = null;
function initScene(replaceCanvas = false) {
    if (scene) {
        try { scene.dispose(); } catch { /* ignore */ }
        scene = null;
    }
    if (replaceCanvas && ui.sceneCanvas && ui.sceneCanvas.parentNode) {
        const fresh = document.createElement('canvas');
        fresh.id = ui.sceneCanvas.id;
        fresh.className = ui.sceneCanvas.className;
        const label = ui.sceneCanvas.getAttribute('aria-label');
        if (label) fresh.setAttribute('aria-label', label);
        ui.sceneCanvas.replaceWith(fresh);
        ui.sceneCanvas = fresh;
    }
    try {
        scene = new AdfMailroomScene(ui.sceneCanvas, {
            onContextLost() {
                if (ui.webglLostOverlay) ui.webglLostOverlay.hidden = false;
                setStatus('3D graphics context was reset by the browser. Your DWT scanned pages are safe — click Restore 3D View.', true);
            },
            onContextRestored() {
                if (ui.webglLostOverlay) ui.webglLostOverlay.hidden = true;
                drawCisPreview(ui.cisFront, state.lastCisFrontCanvas);
                drawCisPreview(ui.cisBack, state.lastCisBackCanvas);
                showToast('3D viewport restored', 'ok');
            }
        });
        if (ui.webglLostOverlay) ui.webglLostOverlay.hidden = true;
    } catch (err) {
        console.error('[ADF Mailroom] 3D scene init failed:', err);
        if (ui.webglLostOverlay) ui.webglLostOverlay.hidden = false;
        setStatus('WebGL 3D scene could not initialize in this browser. DWT scanning controls remain available.', true);
    }
}
initScene();
window.addEventListener('resize', () => scene && scene.resize());
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        drawCisPreview(ui.cisFront, state.lastCisFrontCanvas);
        drawCisPreview(ui.cisBack, state.lastCisBackCanvas);
        if (scene) scene.resize();
    }
});

const bridge = new DwtBridge({
    onTrace(entry) {
        state.traces.unshift(entry);
        if (state.traces.length > 250) state.traces.pop();
        renderTrace();
    },
    onBufferChange() {
        syncViewerControls();
    }
});

function emitPreviewTrace(method, argsSummary, resultSummary, durationMs = 0) {
    state.traces.unshift({
        ts: new Date().toISOString().slice(11, 23),
        method: `[PREVIEW] ${method}`,
        argsSummary,
        resultSummary,
        durationMs: Math.round(durationMs),
        level: 'preview'
    });
    if (state.traces.length > 250) state.traces.pop();
    renderTrace();
}

/* ------------------------------------------------------------- UI renders */

function updateMetaChip() {
    const s = readSettings();
    ui.ppmVal.textContent = `${s.ppm} PPM`;
    ui.skewVal.textContent = `±${s.skewJitterDeg.toFixed(1)}°`;
    ui.bleedVal.textContent = `${s.bleedThroughPct}%`;
    ui.fadeVal.textContent = `${s.thermalFadePct}%`;
    ui.scannerMetaChip.textContent = `${s.ppm} PPM · ${s.duplex ? 'DUPLEX' : 'SIMPLEX'} · ${s.resolution} DPI`;
    ui.cisBackCard.style.opacity = s.duplex ? '1' : '0.35';
    ui.generatedCode.textContent = generateCodeSnippet(s);
}

function renderStackList() {
    ui.stackList.replaceChildren();
    ui.stackCountPill.textContent = `${state.stack.length} sheet${state.stack.length === 1 ? '' : 's'}`;
    ui.progressChip.textContent = `${Math.max(0, state.activeSheetIdx + 1)} / ${state.stack.length} sheets`;
    state.stack.forEach((sheet, idx) => {
        const li = document.createElement('li');
        li.className = 'stack-item';
        if (idx === state.activeSheetIdx) li.classList.add('is-active');
        else if (idx < state.activeSheetIdx) li.classList.add('is-done');

        const no = document.createElement('span');
        no.className = 'stack-no';
        no.textContent = `#${sheet.sheetNo}`;
        const title = document.createElement('span');
        title.className = 'stack-title';
        title.textContent = sheet.title;
        title.title = `${sheet.title} (skew ${sheet.injectedSkewDeg >= 0 ? '+' : ''}${sheet.injectedSkewDeg}°)`;
        li.append(no, title);

        if (sheet.kind === 'separator') {
            const b = document.createElement('span'); b.className = 'stack-badge sep'; b.textContent = 'SEP'; li.append(b);
        }
        if (sheet.upsideDown) {
            const b = document.createElement('span'); b.className = 'stack-badge rot'; b.textContent = '180°'; li.append(b);
        }
        if (sheet.hasBackContent) {
            const b = document.createElement('span'); b.className = 'stack-badge dup'; b.textContent = '2P'; li.append(b);
        }
        ui.stackList.append(li);
    });
    if (scene) {
        const remaining = Math.max(0, state.stack.length - Math.max(0, state.activeSheetIdx + 1));
        scene.setStackCount(state.running ? remaining : state.stack.length);
    }
}

function updateScorecards() {
    const m = state.metrics;
    ui.scPages.textContent = `${m.captured} / ${m.kept}`;
    ui.scBlanks.textContent = `${m.blanksDropped} / ${m.trueBlanks}`;
    ui.scSkew.textContent = m.skewDeltas.length
        ? `${(m.skewDeltas.reduce((a, b) => a + b, 0) / m.skewDeltas.length).toFixed(2)}°`
        : '—';
    ui.scLatency.textContent = m.latenciesMs.length
        ? `${Math.round(m.latenciesMs.reduce((a, b) => a + b, 0) / m.latenciesMs.length)} ms`
        : '—';

    ui.scCases.textContent = String(state.cases.size);
    ui.scBarcodes.textContent = String(m.barcodesRead);
    ui.scOcrFields.textContent = String(m.ocrFieldsFound);
    ui.scArchive.textContent = bridge.connected ? 'PDF/A-3b Ready' : 'Preview Only';
    ui.tabCasesCount.textContent = String(state.cases.size);
    ui.scAddonsSub.textContent = (bridge.connected && bridge.usingDbrJsFallback)
        ? 'Addon.BarcodeReader (DBR JS 11.6 fallback) · TagImages · OCRConnector · PDF/A-3b'
        : 'Addon.BarcodeReader · TagImages · OCRConnector · PDF/A-3b';

    if (bridge.connected) {
        ui.scCoreSub.textContent = 'Live Dynamic Web TWAIN 19.5.2 execution';
        ui.scCorePill.textContent = state.jammed ? 'jam' : state.running ? 'running' : 'live dwt';
        ui.scCorePill.dataset.tone = state.jammed ? 'jam' : state.running ? 'running' : 'live';
        ui.scAddonsPill.textContent = bridge.ocrReady ? 'br + ocr' : 'br only';
        ui.scAddonsPill.dataset.tone = 'live';
    } else {
        ui.scCoreSub.textContent = 'Preview mode — connect DWT Service for real SDK scoring';
        ui.scCorePill.textContent = state.jammed ? 'jam' : state.running ? 'running' : 'preview';
        ui.scCorePill.dataset.tone = state.jammed ? 'jam' : 'preview';
        ui.scAddonsPill.textContent = 'preview';
        ui.scAddonsPill.dataset.tone = 'preview';
    }
}

function renderTrace() {
    const hidePreview = ui.traceFilterLive.checked;
    const rows = hidePreview ? state.traces.filter(t => t.level !== 'preview') : state.traces;
    ui.tabTraceCount.textContent = String(state.traces.length);
    ui.traceBody.replaceChildren();
    if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'empty-cell';
        td.textContent = hidePreview ? 'No live DWT API calls yet. Connect DWT Service and scan.' : 'Waiting for first scan or DWT connection…';
        tr.append(td);
        ui.traceBody.append(tr);
        return;
    }
    rows.slice(0, 120).forEach(entry => {
        const tr = document.createElement('tr');
        tr.dataset.level = entry.level || 'ok';
        [entry.ts, entry.method, entry.argsSummary, entry.resultSummary, entry.durationMs ? String(entry.durationMs) : '—'].forEach(val => {
            const td = document.createElement('td');
            td.textContent = val;
            tr.append(td);
        });
        ui.traceBody.append(tr);
    });
}

function renderPreviewGallery() {
    if (bridge.connected) return;
    ui.previewGallery.replaceChildren();
    const filtered = state.activeTag
        ? state.previewRecords.filter(r => r.tag === state.activeTag || (state.activeTag === 'SEPARATOR' && r.isSeparator))
        : state.previewRecords;
    if (!filtered.length) {
        const p = document.createElement('p');
        p.className = 'empty-msg';
        p.textContent = state.previewRecords.length
            ? `No preview pages tagged "${state.activeTag}".`
            : 'Click Feed 3D Stack to animate the claims packet through the duplex ADF scanner, or connect your local Dynamic Web TWAIN Service first.';
        ui.previewGallery.append(p);
        return;
    }
    filtered.forEach((rec, idx) => {
        const card = document.createElement('div');
        card.className = 'preview-card' + (rec.droppedBlank ? ' is-blank' : '');
        card.title = 'Click to enlarge and inspect';
        const img = document.createElement('img');
        img.src = rec.previewUrl;
        img.alt = rec.title;
        const meta = document.createElement('div');
        meta.className = 'preview-card-meta';
        const strong = document.createElement('strong');
        strong.textContent = rec.title;
        const line = document.createElement('div');
        line.textContent = `Skew ${rec.injectedSkewDeg >= 0 ? '+' : ''}${rec.injectedSkewDeg}°`;
        const tag = document.createElement('span');
        tag.className = 'preview-tag' + (rec.droppedBlank ? ' is-blank' : rec.isSeparator ? ' is-sep' : '');
        tag.textContent = rec.droppedBlank ? 'DROPPED BLANK' : rec.isSeparator ? 'SEPARATOR' : rec.tag;
        meta.append(strong, line, tag);
        card.append(img, meta);
        card.addEventListener('click', () => {
            const items = filtered.map(r => ({
                title: r.title,
                meta: `Preview Mode · Tag: ${r.droppedBlank ? 'DROPPED BLANK' : r.isSeparator ? 'SEPARATOR' : r.tag} · Skew ${r.injectedSkewDeg >= 0 ? '+' : ''}${r.injectedSkewDeg}°`,
                url: r.previewUrl
            }));
            openLightbox(items, idx);
        });
        ui.previewGallery.append(card);
    });
}

function renderCases() {
    ui.casesContainer.replaceChildren();
    if (!state.cases.size) {
        const p = document.createElement('p');
        p.className = 'empty-msg';
        p.textContent = 'No claim cases sorted yet. Feed the 3D stack or scan from a device to populate case folders.';
        ui.casesContainer.append(p);
        return;
    }

    state.cases.forEach((rec, caseId) => {
        const def = getCaseDefinition(caseId);
        const card = document.createElement('article');
        card.className = 'case-card';
        card.style.borderLeftColor = def.color;

        const head = document.createElement('div');
        head.className = 'case-card-head';
        const h3 = document.createElement('h3');
        h3.textContent = caseId;
        const cat = document.createElement('span');
        cat.className = 'case-cat';
        cat.textContent = `${rec.category || def.category} · ${rec.pages.length}p`;
        head.append(h3, cat);

        const thumbs = document.createElement('div');
        thumbs.className = 'case-thumbs';
        rec.pages.slice(0, 6).forEach((pg, pgIdx) => {
            const img = document.createElement('img');
            img.src = pg.previewUrl;
            img.alt = pg.title;
            img.title = `${pg.title} — click to enlarge`;
            img.addEventListener('click', () => {
                const items = rec.pages.map((p, k) => {
                    const imgId = rec.imageIds[k];
                    const skewText = p.measuredSkewDeg !== null && p.measuredSkewDeg !== undefined
                        ? `DWT skew ${Number(p.measuredSkewDeg).toFixed(2)}°`
                        : `Skew ${p.injectedSkewDeg >= 0 ? '+' : ''}${p.injectedSkewDeg}°`;
                    return {
                        title: `${caseId} — ${p.title}`,
                        meta: `${bridge.connected ? 'DWT 19.5.2 Live Buffer' : 'Preview Mode'} · ${skewText}`,
                        url: p.previewUrl,
                        loadBlob: bridge.connected && imgId !== undefined && imgId !== null
                            ? async () => {
                                const resolved = bridge.resolveIndicesFromIds([imgId]);
                                if (resolved.length) return bridge.exportPngBlob(resolved[0]);
                                return null;
                            }
                            : null
                    };
                });
                openLightbox(items, pgIdx);
            });
            thumbs.append(img);
        });

        const dl = document.createElement('dl');
        dl.className = 'case-fields';
        const fields = rec.fields || {};
        [
            ['Policyholder', fields.policyholder || '—'],
            ['Policy ID', fields.policyId || '—'],
            ['Total', fields.totalAmount || '—'],
            ['Separator', rec.separatorPayload || 'None']
        ].forEach(([k, v]) => {
            const dt = document.createElement('dt'); dt.textContent = k;
            const dd = document.createElement('dd'); dd.textContent = v;
            dl.append(dt, dd);
        });

        const tel = document.createElement('p');
        tel.className = 'case-telemetry';
        const avgSkew = rec.pages.length
            ? (rec.pages.reduce((a, p) => a + Math.abs(p.measuredSkewDeg ?? p.injectedSkewDeg ?? 0), 0) / rec.pages.length).toFixed(1)
            : '0.0';
        tel.textContent = `Dropped ${rec.blanksDropped} blank back(s) · avg skew ${avgSkew}° · ${bridge.connected ? 'DWT live buffer' : 'Preview'}`;

        const actions = document.createElement('div');
        actions.className = 'case-actions';

        const filterBtn = document.createElement('button');
        filterBtn.type = 'button';
        filterBtn.className = 'aml-mini-btn';
        filterBtn.textContent = 'Filter in Viewer';
        filterBtn.disabled = state.running;
        filterBtn.addEventListener('click', () => {
            applyTagFilter(caseId);
            switchTab('viewer');
        });
        actions.append(filterBtn);

        const pdfaBtn = document.createElement('button');
        pdfaBtn.type = 'button';
        pdfaBtn.className = 'aml-mini-btn';
        pdfaBtn.textContent = '↓ PDF/A-3b';
        pdfaBtn.disabled = !bridge.connected;
        pdfaBtn.addEventListener('click', () => runActionWithFeedback(pdfaBtn, { busyText: 'Exporting…', doneText: 'Saved' }, () => exportCase(caseId, 'pdfa')).catch(() => {}));
        actions.append(pdfaBtn);

        const tiffBtn = document.createElement('button');
        tiffBtn.type = 'button';
        tiffBtn.className = 'aml-mini-btn';
        tiffBtn.textContent = '↓ TIFF';
        tiffBtn.disabled = !bridge.connected;
        tiffBtn.addEventListener('click', () => runActionWithFeedback(tiffBtn, { busyText: 'Exporting…', doneText: 'Saved' }, () => exportCase(caseId, 'tiff')).catch(() => {}));
        actions.append(tiffBtn);

        const searchBtn = document.createElement('button');
        searchBtn.type = 'button';
        searchBtn.className = 'aml-mini-btn';
        searchBtn.textContent = '↓ Searchable PDF';
        searchBtn.disabled = !bridge.connected || !bridge.ocrReady;
        searchBtn.addEventListener('click', () => runActionWithFeedback(searchBtn, { busyText: 'Running OCR…', doneText: 'Saved' }, () => exportCase(caseId, 'searchable')).catch(() => {}));
        actions.append(searchBtn);

        card.append(head, thumbs, dl, tel, actions);
        ui.casesContainer.append(card);
    });
}

function syncViewerControls() {
    const count = bridge.getBufferCount();
    const idx = bridge.getCurrentIndex();
    const previewCount = state.previewRecords.filter(r => !r.droppedBlank).length;
    if (bridge.connected && !state.activeTag && !bridge.activeFilterTag) {
        const snap = bridge.getTagCounts();
        state.liveTotalCount = snap.total;
        state.liveTagCounts = snap.counts;
    }
    ui.tabBufferCount.textContent = bridge.connected
        ? (bridge.activeFilterTag && state.liveTotalCount > count ? `${count}/${state.liveTotalCount}` : String(count))
        : String(previewCount);
    ui.vPos.textContent = count ? `${idx + 1} / ${count}` : '0 / 0';
    const zoomPct = bridge.getZoomPercent();
    ui.vZoomLevel.textContent = zoomPct !== null ? `${zoomPct}%` : '—';
    const dis = !bridge.connected || !count || state.running;
    const setDis = (btn, val) => { if (btn && btn.dataset.busy !== 'true') btn.disabled = val; };
    setDis(ui.vPrev, dis || idx <= 0);
    setDis(ui.vNext, dis || idx >= count - 1);
    setDis(ui.vRotate, dis);
    setDis(ui.vDelete, dis);
    setDis(ui.vZoomOut, dis);
    setDis(ui.vZoomFit, dis);
    setDis(ui.vZoom100, dis);
    setDis(ui.vZoomIn, dis);
    setDis(ui.vInspect, bridge.connected ? !count : !state.previewRecords.length);
    setDis(ui.vOcr, dis || !bridge.ocrReady);
    ui.vOcr.title = bridge.ocrReady
        ? 'Run local OCRConnector on the current page'
        : (bridge.connected ? 'OCRConnector unavailable on this OS (supported on Windows/macOS)' : 'Connect DWT Service first');
    setDis(ui.vExportPdfa, dis);
    setDis(ui.vExportTiff, dis);
    setDis(ui.vExportPng, dis);
    updateTagChips();
}

function updateTagChips() {
    const counts = new Map();
    let total = 0;
    if (bridge.connected) {
        total = state.liveTotalCount;
        state.liveTagCounts.forEach((v, k) => counts.set(k, v));
    } else {
        total = state.previewRecords.length;
        state.previewRecords.forEach(r => {
            if (r.tag) counts.set(r.tag, (counts.get(r.tag) || 0) + 1);
            if (r.isSeparator) counts.set('SEPARATOR', (counts.get('SEPARATOR') || 0) + 1);
        });
    }
    ui.tagBar.querySelectorAll('.tag-chip').forEach(btn => {
        const tag = btn.dataset.tag;
        const c = tag === '' ? total : (counts.get(tag) || 0);
        const label = tag === '' ? 'All' : tag;
        let badge = btn.querySelector('.tag-count');
        if (!badge) {
            btn.textContent = label + ' ';
            badge = document.createElement('span');
            badge.className = 'tag-count';
            btn.append(badge);
        }
        badge.textContent = String(c);
        btn.classList.toggle('is-empty', total > 0 && tag !== '' && c === 0);
        btn.disabled = state.running;
    });
}

function cacheCisCanvas(sourceCanvas) {
    if (!sourceCanvas) return null;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 124;
    c.getContext('2d').drawImage(sourceCanvas, 0, 0, 96, 124);
    return c;
}

function drawCisPreview(canvas, sourceCanvas) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (sourceCanvas) {
        ctx.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
    }
}

function rebuildStack(keepExtra = false) {
    const s = readSettings();
    const preset = PRESETS[state.presetId] || PRESETS['mixed-claims'];
    if (!keepExtra) state.extraCaseSeq = 0;
    state.stack = createStackFromPreset(preset.id, {
        skewJitterDeg: s.skewJitterDeg,
        upsideDownReceipt: s.upsideDownReceipt
    });
    state.activeSheetIdx = -1;
    renderStackList();
    updateMetaChip();
}

function loadPreset(presetId) {
    state.presetId = presetId;
    const p = PRESETS[presetId] || PRESETS['mixed-claims'];
    ui.presetDesc.textContent = p.description;
    ui.skewSlider.value = String(p.defaultSkewJitter);
    ui.bleedSlider.value = String(p.defaultBleedThrough);
    ui.fadeSlider.value = String(p.defaultThermalFade);
    ui.optDuplex.checked = p.defaultDuplex;
    ui.optJam.checked = p.defaultSimulateJam;
    rebuildStack(false);
}

function ensureTagChip(caseId) {
    if (!caseId) return;
    if (ui.tagBar.querySelector(`[data-tag="${caseId}"]`)) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag-chip';
    btn.dataset.tag = caseId;
    btn.textContent = caseId;
    ui.tagBar.append(btn);
}

function applyTagFilter(tag) {
    if (state.running) {
        showToast('Wait for the current batch to finish before filtering by tag.');
        return;
    }
    if (bridge.connected) {
        const prevTag = state.activeTag;
        state.activeTag = tag;
        const res = bridge.filterByTag(tag);
        if (!res.ok) {
            state.activeTag = prevTag;
            const msg = tag
                ? `No pages tagged "${tag}" in the DWT buffer yet.`
                : (res.error || 'Could not clear tag filter.');
            setViewerFeedback(msg, 'error');
            showToast(msg, 'error');
            syncViewerControls();
            return;
        }
        ui.tagBar.querySelectorAll('.tag-chip').forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.tag === tag);
        });
        const infoMsg = tag
            ? `Filtered DWT buffer to tag "${tag}" — showing ${res.count} of ${state.liveTotalCount} page(s).`
            : `Showing all ${res.count} page(s) in DWT buffer.`;
        setViewerFeedback(infoMsg, 'ok');
        setStatus(infoMsg);
        showToast(infoMsg, 'ok');
        syncViewerControls();
    } else {
        state.activeTag = tag;
        ui.tagBar.querySelectorAll('.tag-chip').forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.tag === tag);
        });
        renderPreviewGallery();
        const shown = tag
            ? state.previewRecords.filter(r => r.tag === tag || (tag === 'SEPARATOR' && r.isSeparator)).length
            : state.previewRecords.length;
        const msg = tag
            ? `Preview filter "${tag}" — showing ${shown} of ${state.previewRecords.length} page(s).`
            : (state.previewRecords.length ? `Showing all ${shown} preview page(s).` : '');
        setViewerFeedback(msg, shown ? 'ok' : 'info');
    }
}

function switchTab(name) {
    ui.tabs.forEach(tab => {
        const active = tab.dataset.tab === name;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    Object.entries(ui.tabPanels).forEach(([key, panel]) => {
        panel.hidden = key !== name;
    });
    if (name === 'viewer' && bridge.connected) {
        requestAnimationFrame(() => bridge.refreshViewerLayout());
    }
}

function resetBatchState() {
    revokeUrls();
    state.previewRecords = [];
    state.cases.clear();
    state.activeSheetIdx = -1;
    state.activeTag = '';
    state.jammed = false;
    state.paused = false;
    ui.tagBar.querySelectorAll('.tag-chip').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.tag === '');
    });
    state.metrics = {
        captured: 0,
        kept: 0,
        trueBlanks: 0,
        blanksDropped: 0,
        skewDeltas: [],
        latenciesMs: [],
        barcodesRead: 0,
        ocrFieldsFound: 0
    };
    ui.jamOverlay.hidden = true;
    ui.ocrPanel.hidden = true;
    ui.ocrOutput.textContent = '';
    setViewerFeedback('');
    state.liveTagCounts = new Map();
    state.liveTotalCount = 0;
    state.dbrFallbackNotified = false;
    if (bridge.connected) bridge.clearAll();
    if (scene) {
        scene.clearDesk();
        scene.setScannerStatus('idle', 'READY', bridge.connected ? 'DWT 19.5.2 LIVE' : 'PREVIEW MODE');
    }
    state.lastCisFrontUrl = null;
    state.lastCisBackUrl = null;
    state.lastCisFrontCanvas = null;
    state.lastCisBackCanvas = null;
    drawCisPreview(ui.cisFront, null);
    drawCisPreview(ui.cisBack, null);
    closeLightbox();
    renderStackList();
    renderPreviewGallery();
    renderCases();
    updateScorecards();
    syncViewerControls();
}

/* ----------------------------------------------------- DWT connection */

function fillOcrLanguages(engineName) {
    ui.ocrLanguage.replaceChildren();
    const eng = bridge.ocrEngines.find(e => e.name === engineName);
    ((eng && eng.languages) || []).forEach(lang => ui.ocrLanguage.add(new Option(lang, lang)));
}

async function handleConnect() {
    ui.connectBtn.disabled = true;
    ui.sideConnectBtn.disabled = true;
    setStatus('Connecting to local Dynamic Web TWAIN 19.5.2 Service (127.0.0.1:18622/18623)…');
    try {
        // Ensure DWT Viewer container is visible before binding!
        switchTab('viewer');
        ui.dwtViewerPreview.hidden = true;
        ui.dwtViewerHost.hidden = false;

        const info = await bridge.connect(ui.dwtViewerHost);
        ui.serviceChip.classList.add('is-live');
        ui.serviceChipLabel.textContent = `DWT 19.5.2 LIVE`;
        ui.serviceDot.classList.add('is-live');
        ui.connectBtnLabel.textContent = 'DWT Connected';
        ui.serviceStatusText.textContent = `Connected. ${info.devices.length} scanner(s) detected · BarcodeReader ${info.barcodeAddonAvailable ? 'ready' : 'unavailable'} · OCR ${info.ocrReady ? 'ready' : 'unavailable (Linux or no engine)'}.`;

        ui.scannerSelect.replaceChildren();
        info.devices.forEach((dev, idx) => {
            ui.scannerSelect.add(new Option(dev.displayName || dev.name || `Scanner ${idx + 1}`, String(idx)));
        });
        ui.scannerSelect.disabled = info.devices.length === 0;
        ui.scanDeviceBtn.disabled = info.devices.length === 0;

        ui.ocrEngine.replaceChildren();
        if (info.ocrReady) {
            info.ocrEngines.forEach(e => ui.ocrEngine.add(new Option(e.name, e.name)));
            fillOcrLanguages(info.ocrEngines[0].name);
            ui.ocrEngine.disabled = false;
            ui.ocrLanguage.disabled = false;
        } else {
            ui.ocrEngine.add(new Option('Unavailable', ''));
            ui.ocrEngine.disabled = true;
            ui.ocrLanguage.disabled = true;
        }

        if (scene) {
            scene.setScannerStatus('idle', 'DWT 19.5.2 LIVE', `${info.devices.length} SCANNER(S)`);
            scene.setMonitorConnected(true);
        }
        showToast('Connected to local Dynamic Web TWAIN 19.5.2 Service');
        setStatus(`Connected to DWT Service (${info.devices.length} scanner(s)). Click Feed 3D Stack to run the real SDK pipeline on virtual claims sheets, or click Scan Device.`);
        updateScorecards();
        syncViewerControls();
        renderCases();
    } catch (err) {
        ui.dwtViewerHost.hidden = true;
        ui.dwtViewerPreview.hidden = false;
        const msg = (err && err.message) || String(err);
        setStatus(`Could not connect to DWT Service: ${msg}. Click "Run environment diagnostics" to inspect ports & permissions.`, true);
        showToast('DWT Service connection failed — staying in Preview Mode');
    } finally {
        ui.connectBtn.disabled = false;
        ui.sideConnectBtn.disabled = false;
    }
}

/* ------------------------------------------- Core unified page pipeline */

function getOrCreateCase(caseId, category, separatorPayload) {
    if (!state.cases.has(caseId)) {
        state.cases.set(caseId, {
            caseId,
            category: category || getCaseDefinition(caseId).category,
            separatorPayload: separatorPayload || null,
            pages: [],
            imageIds: [],
            fields: {},
            blanksDropped: 0
        });
        ensureTagChip(caseId);
    }
    const c = state.cases.get(caseId);
    if (separatorPayload && !c.separatorPayload) c.separatorPayload = separatorPayload;
    return c;
}

function mergeFields(target, incoming) {
    if (!incoming) return 0;
    let added = 0;
    Object.entries(incoming).forEach(([k, v]) => {
        if (v && !target[k]) {
            target[k] = v;
            added += 1;
        }
    });
    return added;
}

async function processPageLiveDwt({ rendered, activeCaseState, settings }) {
    const t0 = performance.now();
    const { index, imageId } = await bridge.loadBlobPage(rendered.file, rendered.file.name || 'sheet.png');
    const liveIdx = () => bridge.resolveLiveIndex(imageId, index);
    state.metrics.captured += 1;
    if (rendered.groundTruth.isTrueBlank) state.metrics.trueBlanks += 1;

    // 1. Blank page check
    if (settings.removeBlank) {
        const idx0 = liveIdx();
        if (idx0 < 0) return { droppedBlank: false, skipped: true };
        const blank = await bridge.isBlank(idx0);
        if (blank) {
            state.metrics.blanksDropped += 1;
            const rmIdx = liveIdx();
            if (rmIdx >= 0) bridge.removePage(rmIdx);
            state.metrics.latenciesMs.push(performance.now() - t0);
            const targetCase = getOrCreateCase(activeCaseState.caseId, rendered.groundTruth.category, null);
            targetCase.blanksDropped += 1;
            if (scene) {
                scene.addDigitalRecord({
                    canvas: rendered.canvas,
                    targetFolder: activeCaseState.caseId,
                    title: rendered.groundTruth.title,
                    isBlankDropped: true,
                    isSeparator: false,
                    deskewDeg: rendered.groundTruth.injectedSkewDeg,
                    connected: true
                });
            }
            return { droppedBlank: true, targetBin: 'blank' };
        }
    }

    // 2. Skew measurement & deskew
    let measuredSkewDeg = null;
    let deskewed = false;
    if (settings.deskew) {
        const idx1 = liveIdx();
        if (idx1 < 0) return { droppedBlank: false, skipped: true };
        const res = await bridge.measureAndDeskew(idx1, 0.2);
        measuredSkewDeg = res.angle;
        deskewed = res.rotated;
        if (rendered.groundTruth.injectedSkewDeg !== undefined) {
            state.metrics.skewDeltas.push(Math.abs(Math.abs(measuredSkewDeg) - Math.abs(rendered.groundTruth.injectedSkewDeg)));
        }
    }

    // 3. Barcode reading & separator splitting
    let sepHit = null;
    if (settings.barcodeSplit) {
        const idx2 = liveIdx();
        if (idx2 < 0) return { droppedBlank: false, skipped: true };
        const br = await bridge.decodeBarcodes(idx2);
        if (br.engine === 'dbr-js' && !state.dbrFallbackNotified) {
            state.dbrFallbackNotified = true;
            showToast('DWT BarcodeReader fallback active — decoding with DBR JS 11.6.6000', 'info');
        }
        if (br.ok && br.results.length) {
            state.metrics.barcodesRead += br.results.length;
            const sep = br.results.find(r => r.text.trim().startsWith('SEP:'));
            if (sep) sepHit = sep.text.trim();
        }
    }

    let isSeparator = false;
    const tagIdx = liveIdx();
    if (sepHit) {
        isSeparator = true;
        const parts = sepHit.split(':');
        activeCaseState.caseId = parts[1] || 'UNCLASSIFIED';
        activeCaseState.category = parts[2] || getCaseDefinition(activeCaseState.caseId).category;
        if (tagIdx >= 0) bridge.tagPage(tagIdx, 'SEPARATOR');
        if (!settings.excludeSeparators && tagIdx >= 0) {
            bridge.tagPage(tagIdx, activeCaseState.caseId);
        }
    } else if (tagIdx >= 0) {
        bridge.tagPage(tagIdx, activeCaseState.caseId);
    }

    const caseRec = getOrCreateCase(activeCaseState.caseId, activeCaseState.category, sepHit);
    if (!isSeparator || !settings.excludeSeparators) {
        caseRec.pages.push({
            title: rendered.groundTruth.title,
            previewUrl: rendered.previewUrl,
            injectedSkewDeg: rendered.groundTruth.injectedSkewDeg,
            measuredSkewDeg,
            isSeparator
        });
        if (imageId !== null) caseRec.imageIds.push(imageId);
    }

    // 4. Local OCR extraction
    if (settings.autoOcr && bridge.ocrReady && !isSeparator && !rendered.groundTruth.isTrueBlank) {
        const ocrIdx = liveIdx();
        if (ocrIdx >= 0) {
            try {
                const text = await bridge.recognizePage(ocrIdx, ui.ocrEngine.value, ui.ocrLanguage.value);
                const extracted = extractClaimFields(text);
                state.metrics.ocrFieldsFound += mergeFields(caseRec.fields, extracted);
            } catch (err) {
                console.warn('[ADF Mailroom] OCR page warning:', err);
            }
        }
    }

    state.metrics.kept += 1;
    state.metrics.latenciesMs.push(performance.now() - t0);

    if (scene) {
        const ocrSummary = [caseRec.fields.policyholder, caseRec.fields.totalAmount].filter(Boolean).join(' · ');
        scene.addDigitalRecord({
            canvas: rendered.canvas,
            targetFolder: activeCaseState.caseId,
            title: rendered.groundTruth.title,
            isBlankDropped: false,
            isSeparator,
            deskewDeg: measuredSkewDeg,
            ocrSummary,
            connected: true
        });
    }
    return { droppedBlank: false, isSeparator, caseId: activeCaseState.caseId };
}

function processPagePreview({ rendered, activeCaseState, settings }) {
    const gt = rendered.groundTruth;
    state.metrics.captured += 1;
    if (gt.isTrueBlank) state.metrics.trueBlanks += 1;

    emitPreviewTrace('LoadImageFromBinary', rendered.file.name || 'sheet.png', `simulated buffer entry`);

    // Simulate blank removal sensitivity to bleed-through (>30% fools default blank check in preview)
    if (settings.removeBlank && gt.isTrueBlank && settings.bleedThroughPct < 35) {
        state.metrics.blanksDropped += 1;
        emitPreviewTrace('IsBlankImageAsync', `sheet #${gt.sheetNo} back`, 'TRUE (blank dropped in preview)');
        const targetCase = getOrCreateCase(activeCaseState.caseId, gt.category, null);
        targetCase.blanksDropped += 1;
        state.previewRecords.push({
            title: gt.title,
            previewUrl: rendered.previewUrl,
            injectedSkewDeg: gt.injectedSkewDeg,
            tag: activeCaseState.caseId,
            isSeparator: false,
            droppedBlank: true
        });
        if (scene) {
            scene.addDigitalRecord({
                canvas: rendered.canvas,
                targetFolder: activeCaseState.caseId,
                title: gt.title,
                isBlankDropped: true,
                isSeparator: false,
                deskewDeg: gt.injectedSkewDeg,
                connected: false
            });
        }
        return;
    }

    if (settings.deskew) {
        emitPreviewTrace('GetSkewAngle + Rotate', `sheet #${gt.sheetNo} ${gt.side}`, `gt=${gt.injectedSkewDeg}° (connect DWT for real measurement)`);
    }

    let isSeparator = false;
    if (settings.barcodeSplit && gt.isSeparator && gt.separatorPayload) {
        isSeparator = true;
        state.metrics.barcodesRead += 1;
        const parts = gt.separatorPayload.split(':');
        activeCaseState.caseId = parts[1] || 'UNCLASSIFIED';
        activeCaseState.category = parts[2] || getCaseDefinition(activeCaseState.caseId).category;
        emitPreviewTrace('Addon.BarcodeReader.decode', `sheet #${gt.sheetNo}`, gt.separatorPayload);
    }

    const caseRec = getOrCreateCase(activeCaseState.caseId, activeCaseState.category, gt.isSeparator ? gt.separatorPayload : null);
    if (!isSeparator || !settings.excludeSeparators) {
        caseRec.pages.push({
            title: gt.title,
            previewUrl: rendered.previewUrl,
            injectedSkewDeg: gt.injectedSkewDeg,
            measuredSkewDeg: null,
            isSeparator
        });
    }
    if (settings.autoOcr && !isSeparator && !gt.isTrueBlank && gt.expectedFields) {
        state.metrics.ocrFieldsFound += mergeFields(caseRec.fields, gt.expectedFields);
    }

    state.metrics.kept += 1;
    state.previewRecords.push({
        title: gt.title,
        previewUrl: rendered.previewUrl,
        injectedSkewDeg: gt.injectedSkewDeg,
        tag: activeCaseState.caseId,
        isSeparator,
        droppedBlank: false
    });
    if (scene) {
        const ocrSummary = [caseRec.fields.policyholder, caseRec.fields.totalAmount].filter(Boolean).join(' · ');
        scene.addDigitalRecord({
            canvas: rendered.canvas,
            targetFolder: activeCaseState.caseId,
            title: gt.title,
            isBlankDropped: false,
            isSeparator,
            deskewDeg: gt.injectedSkewDeg,
            ocrSummary,
            connected: false
        });
    }
}

/* ----------------------------------------------------- batch runners */

async function runVirtualStack() {
    if (state.running) return;
    resetBatchState();
    if (bridge.connected) bridge.filterByTag('');
    const settings = readSettings();
    state.running = true;
    ui.feedBtn.disabled = true;
    ui.scanDeviceBtn.disabled = true;
    ui.pauseBtn.disabled = false;
    ui.pauseBtn.textContent = 'Pause';
    syncViewerControls();
    if (scene) scene.setScannerStatus('scanning', `FEEDING ${settings.ppm} PPM`, `${settings.duplex ? 'DUPLEX' : 'SIMPLEX'} · ${settings.resolution} DPI`);
    setStatus(bridge.connected
        ? `Feeding ${state.stack.length} virtual sheets into live Dynamic Web TWAIN 19.5.2…`
        : `Running 3D Preview simulation across ${state.stack.length} sheets (connect DWT Service to execute real SDK APIs)…`);
    updateScorecards();

    const activeCaseState = { caseId: 'UNCLASSIFIED', category: 'EXTRA' };

    try {
        for (let i = 0; i < state.stack.length; i++) {
            while (state.paused) {
                await new Promise(r => setTimeout(r, 100));
            }
            const sheet = state.stack[i];
            state.activeSheetIdx = i;
            renderStackList();

            const frontRendered = await renderSheetSide(sheet, 'front', settings);
            trackUrl(frontRendered.previewUrl);
            const backRendered = settings.duplex ? await renderSheetSide(sheet, 'back', settings) : null;
            if (backRendered) trackUrl(backRendered.previewUrl);

            const shouldJam = settings.simulateJam && sheet.sheetNo === 4;

            if (scene) {
                await scene.animateFeedSheet({
                    frontCanvas: frontRendered.canvas,
                    backCanvas: backRendered ? backRendered.canvas : null,
                    ppm: settings.ppm,
                    jamMidway: shouldJam,
                    shouldPause: () => state.paused,
                    onMidScan: ({ jammed }) => {
                        state.lastCisFrontUrl = frontRendered.previewUrl;
                        state.lastCisFrontTitle = `Front CIS — ${frontRendered.groundTruth.title}`;
                        state.lastCisFrontCanvas = cacheCisCanvas(frontRendered.canvas);
                        state.lastCisBackUrl = backRendered ? backRendered.previewUrl : null;
                        state.lastCisBackTitle = backRendered ? `Back CIS — ${backRendered.groundTruth.title}` : 'Back CIS Scan';
                        state.lastCisBackCanvas = backRendered ? cacheCisCanvas(backRendered.canvas) : null;
                        drawCisPreview(ui.cisFront, state.lastCisFrontCanvas);
                        drawCisPreview(ui.cisBack, state.lastCisBackCanvas);
                        if (jammed) {
                            state.jammed = true;
                            ui.jamSheetNo.textContent = String(sheet.sheetNo);
                            ui.jamOverlay.hidden = false;
                            setStatus(`Paper jam on Sheet #${sheet.sheetNo}! Already scanned pages remain intact. Click Clear Jam & Resume Batch.`, true);
                            updateScorecards();
                        }
                    }
                });
                state.jammed = false;
                ui.jamOverlay.hidden = true;
            } else {
                state.lastCisFrontUrl = frontRendered.previewUrl;
                state.lastCisFrontTitle = `Front CIS — ${frontRendered.groundTruth.title}`;
                state.lastCisFrontCanvas = cacheCisCanvas(frontRendered.canvas);
                state.lastCisBackUrl = backRendered ? backRendered.previewUrl : null;
                state.lastCisBackTitle = backRendered ? `Back CIS — ${backRendered.groundTruth.title}` : 'Back CIS Scan';
                state.lastCisBackCanvas = backRendered ? cacheCisCanvas(backRendered.canvas) : null;
                drawCisPreview(ui.cisFront, state.lastCisFrontCanvas);
                drawCisPreview(ui.cisBack, state.lastCisBackCanvas);
            }

            if (bridge.connected) {
                await processPageLiveDwt({ rendered: frontRendered, activeCaseState, settings });
                if (backRendered) {
                    await processPageLiveDwt({ rendered: backRendered, activeCaseState, settings });
                }
            } else {
                processPagePreview({ rendered: frontRendered, activeCaseState, settings });
                if (backRendered) {
                    processPagePreview({ rendered: backRendered, activeCaseState, settings });
                }
                renderPreviewGallery();
            }

            renderCases();
            updateScorecards();
            syncViewerControls();
        }

        if (scene) scene.setScannerStatus('done', 'BATCH COMPLETE', `${state.metrics.kept} KEPT · ${state.cases.size} CASES`);
        setStatus(bridge.connected
            ? `Batch complete via real Dynamic Web TWAIN 19.5.2: ${state.metrics.kept} page(s) kept, ${state.metrics.blanksDropped} blank back(s) dropped, sorted into ${state.cases.size} case(s).`
            : `Preview complete: ${state.metrics.kept} digital page(s) sorted into ${state.cases.size} folder(s) on the workstation monitor (physical sheets stay in the ADF output tray). Click Connect DWT Service to run real SDK detection & PDF/A-3b export.`);
    } catch (err) {
        const msg = (err && err.message) || String(err);
        setStatus(`Batch stopped: ${msg}`, true);
        if (scene) scene.setScannerStatus('idle', 'BATCH ERROR', msg.slice(0, 20));
    } finally {
        state.running = false;
        state.paused = false;
        state.jammed = false;
        ui.jamOverlay.hidden = true;
        ui.feedBtn.disabled = false;
        ui.scanDeviceBtn.disabled = !bridge.connected || !bridge.devices.length;
        ui.pauseBtn.disabled = true;
        updateScorecards();
        syncViewerControls();
    }
}

async function runPhysicalScan() {
    if (!bridge.connected || state.running) return;
    const device = bridge.devices[Number(ui.scannerSelect.value)];
    if (!device) { setStatus('Select a scanner device first.', true); return; }

    resetBatchState();
    bridge.filterByTag('');
    const settings = readSettings();
    state.running = true;
    ui.feedBtn.disabled = true;
    ui.scanDeviceBtn.disabled = true;
    syncViewerControls();
    if (scene) scene.setScannerStatus('scanning', 'ACQUIRING DEVICE', `${settings.resolution} DPI`);
    setStatus(`Acquiring pages from ${device.displayName || device.name || 'scanner'}…`);

    try {
        const { startIndex, addedCount } = await bridge.acquireFromScanner(device, {
            IfShowUI: false,
            IfFeederEnabled: true,
            IfDuplexEnabled: settings.duplex,
            PixelType: settings.pixelType,
            Resolution: settings.resolution
        });
        if (!addedCount) {
            setStatus('No pages were acquired. Load paper into the scanner and try again.', true);
            if (scene) scene.setScannerStatus('idle', 'NO PAGES', 'LOAD FEEDER');
            return;
        }

        const activeCaseState = { caseId: 'UNCLASSIFIED', category: 'EXTRA' };
        // Process last-to-first only for removals? Better track forward while removing safely by adjusting idx.
        let i = startIndex;
        let end = startIndex + addedCount;
        let pageNum = 0;
        while (i < end) {
            pageNum += 1;
            state.metrics.captured += 1;
            const thumbUrl = trackUrl(await bridge.getPageThumbnailUrl(i));
            const previewCanvas = await urlToCanvas(thumbUrl);
            state.lastCisFrontUrl = thumbUrl;
            state.lastCisFrontTitle = `Scanned Page #${pageNum}`;
            drawCisPreview(ui.cisFront, previewCanvas);

            if (settings.removeBlank && await bridge.isBlank(i)) {
                state.metrics.blanksDropped += 1;
                bridge.removePage(i);
                end -= 1;
                if (scene) {
                    scene.addDigitalRecord({
                        canvas: previewCanvas,
                        targetFolder: activeCaseState.caseId,
                        title: `Scanned page #${pageNum}`,
                        isBlankDropped: true,
                        isSeparator: false,
                        connected: true
                    });
                }
                continue;
            }
            let measuredSkewDeg = null;
            let deskewed = false;
            if (settings.deskew) {
                const res = await bridge.measureAndDeskew(i, 0.2);
                measuredSkewDeg = res.angle;
                deskewed = res.rotated;
            }
            let sepHit = null;
            if (settings.barcodeSplit) {
                const br = await bridge.decodeBarcodes(i);
                if (br.engine === 'dbr-js' && !state.dbrFallbackNotified) {
                    state.dbrFallbackNotified = true;
                    showToast('DWT BarcodeReader fallback active — decoding with DBR JS 11.6.6000', 'info');
                }
                if (br.ok && br.results.length) {
                    state.metrics.barcodesRead += br.results.length;
                    const sep = br.results.find(r => r.text.trim().startsWith('SEP:'));
                    if (sep) sepHit = sep.text.trim();
                }
            }
            let isSeparator = false;
            if (sepHit) {
                isSeparator = true;
                const parts = sepHit.split(':');
                activeCaseState.caseId = parts[1] || 'UNCLASSIFIED';
                activeCaseState.category = parts[2] || getCaseDefinition(activeCaseState.caseId).category;
                bridge.tagPage(i, 'SEPARATOR');
                if (!settings.excludeSeparators) bridge.tagPage(i, activeCaseState.caseId);
            } else {
                bridge.tagPage(i, activeCaseState.caseId);
            }
            const rec = getOrCreateCase(activeCaseState.caseId, activeCaseState.category, sepHit);
            const imgId = bridge._imageIdAt(i);
            if (!isSeparator || !settings.excludeSeparators) {
                rec.pages.push({ title: `Scanned page #${pageNum}`, previewUrl: thumbUrl, injectedSkewDeg: 0, measuredSkewDeg, isSeparator });
                if (imgId !== null) rec.imageIds.push(imgId);
            }
            if (settings.autoOcr && bridge.ocrReady && !isSeparator) {
                try {
                    const text = await bridge.recognizePage(i, ui.ocrEngine.value, ui.ocrLanguage.value);
                    state.metrics.ocrFieldsFound += mergeFields(rec.fields, extractClaimFields(text));
                } catch { /* ignore OCR page failure */ }
            }
            state.metrics.kept += 1;
            if (scene) {
                const ocrSummary = [rec.fields.policyholder, rec.fields.totalAmount].filter(Boolean).join(' · ');
                scene.addDigitalRecord({
                    canvas: previewCanvas,
                    targetFolder: activeCaseState.caseId,
                    title: `Scanned page #${pageNum}`,
                    isBlankDropped: false,
                    isSeparator,
                    deskewDeg: measuredSkewDeg,
                    ocrSummary,
                    connected: true
                });
            }
            i += 1;
        }
        renderCases();
        updateScorecards();
        syncViewerControls();
        if (scene) scene.setScannerStatus('done', 'SCAN COMPLETE', `${state.metrics.kept} KEPT`);
        setStatus(`Scanned ${addedCount} page(s) from physical/virtual device. ${state.metrics.kept} kept, ${state.metrics.blanksDropped} blank dropped.`);
    } catch (err) {
        const msg = (err && err.message) || String(err);
        setStatus(`Scanner acquisition failed: ${msg}`, true);
        if (scene) scene.setScannerStatus('idle', 'SCAN FAILED', 'CHECK DEVICE');
    } finally {
        state.running = false;
        ui.feedBtn.disabled = false;
        ui.scanDeviceBtn.disabled = !bridge.connected || !bridge.devices.length;
        updateScorecards();
        syncViewerControls();
    }
}

function urlToCanvas(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = 256;
            c.height = 330;
            c.getContext('2d').drawImage(img, 0, 0, 256, 330);
            resolve(c);
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

async function exportCase(caseId, format) {
    const rec = state.cases.get(caseId);
    if (!rec || !bridge.connected) return;
    let indices = bridge.resolveIndicesFromIds(rec.imageIds);
    if (!indices.length) {
        showToast(`No buffered pages remain for ${caseId}`);
        return;
    }
    try {
        if (format === 'pdfa') {
            const blob = await bridge.exportPdfBlob(indices, { pdfa: true, title: `Claim ${caseId}`, author: 'DWT Mailroom Lab' });
            downloadBlob(blob, `${caseId}-pdfa3b.pdf`);
            showToast(`Downloaded ${caseId}-pdfa3b.pdf`);
        } else if (format === 'tiff') {
            const blob = await bridge.exportTiffBlob(indices);
            downloadBlob(blob, `${caseId}.tif`);
            showToast(`Downloaded ${caseId}.tif`);
        } else if (format === 'searchable') {
            await bridge.exportSearchablePdf(indices, `${caseId}-searchable.pdf`);
            showToast(`Saved ${caseId}-searchable.pdf with OCR text layer`);
        }
    } catch (err) {
        setStatus(`Export failed for ${caseId}: ${(err && err.message) || err}`, true);
    }
}

/* ------------------------------------------------ high-res lightbox */

function clearLbTempUrl() {
    if (state.lightbox.tempUrl) {
        try { URL.revokeObjectURL(state.lightbox.tempUrl); } catch { /* ignore */ }
        state.lightbox.tempUrl = null;
    }
}

function renderLbTransform() {
    const natW = ui.lbImg.naturalWidth || 850;
    const natH = ui.lbImg.naturalHeight || 1100;
    const z = state.lightbox.zoom;
    ui.lbImg.style.width = `${Math.round(natW * z)}px`;
    ui.lbImg.style.height = `${Math.round(natH * z)}px`;
    ui.lbImg.style.transform = `translate(${Math.round(state.lightbox.panX)}px, ${Math.round(state.lightbox.panY)}px)`;
    ui.lbZoomLevel.textContent = `${Math.round(z * 100)}%`;
}

function fitLightbox() {
    const natW = ui.lbImg.naturalWidth || 850;
    const natH = ui.lbImg.naturalHeight || 1100;
    const sw = Math.max(200, ui.lbStage.clientWidth - 40);
    const sh = Math.max(200, ui.lbStage.clientHeight - 40);
    state.lightbox.zoom = Math.max(0.25, Math.min(1.5, Math.min(sw / natW, sh / natH)));
    state.lightbox.panX = 0;
    state.lightbox.panY = 0;
    renderLbTransform();
}

function setLightboxZoom(nextZoom, resetPan = false) {
    state.lightbox.zoom = Math.max(0.25, Math.min(4, nextZoom));
    if (resetPan) { state.lightbox.panX = 0; state.lightbox.panY = 0; }
    renderLbTransform();
}

async function showLightboxIndex(index) {
    const lb = state.lightbox;
    if (!lb.items.length) return;
    lb.index = Math.max(0, Math.min(lb.items.length - 1, index));
    const item = lb.items[lb.index];
    const seq = ++lb.loadSeq;

    ui.lbTitle.textContent = item.title || 'Scanned Page';
    ui.lbMeta.textContent = `${lb.index + 1} / ${lb.items.length}${item.meta ? ` · ${item.meta}` : ''}`;
    ui.lbPrev.disabled = lb.index <= 0;
    ui.lbNext.disabled = lb.index >= lb.items.length - 1;
    ui.lbLoading.hidden = false;

    let displayUrl = item.url || '';
    let nextTemp = null;
    if (typeof item.loadBlob === 'function') {
        try {
            const blob = await item.loadBlob();
            if (seq !== lb.loadSeq) return;
            if (blob) {
                nextTemp = URL.createObjectURL(blob);
                displayUrl = nextTemp;
            }
        } catch (err) {
            console.warn('[ADF Mailroom] Lightbox loadBlob fallback:', err);
        }
    }
    if (seq !== lb.loadSeq) {
        if (nextTemp) URL.revokeObjectURL(nextTemp);
        return;
    }

    clearLbTempUrl();
    lb.tempUrl = nextTemp;
    lb.currentUrl = displayUrl;

    await new Promise((resolve) => {
        ui.lbImg.onload = () => resolve();
        ui.lbImg.onerror = () => resolve();
        ui.lbImg.src = displayUrl;
    });
    if (seq !== lb.loadSeq) return;

    ui.lbLoading.hidden = true;
    if (ui.lbImg.naturalWidth && ui.lbImg.naturalHeight) {
        ui.lbMeta.textContent = `${lb.index + 1} / ${lb.items.length} · ${ui.lbImg.naturalWidth}×${ui.lbImg.naturalHeight} px${item.meta ? ` · ${item.meta}` : ''}`;
    }
    fitLightbox();
}

function openLightbox(items, startIndex = 0) {
    if (!items || !items.length) return;
    state.lightbox.items = items;
    state.lightbox.open = true;
    ui.lightbox.hidden = false;
    document.body.classList.add('lb-open');
    showLightboxIndex(startIndex);
    ui.lbClose.focus();
}

function closeLightbox() {
    if (!state.lightbox.open) return;
    state.lightbox.open = false;
    state.lightbox.loadSeq += 1;
    state.lightbox.dragging = false;
    ui.lightbox.hidden = true;
    ui.lbStage.classList.remove('is-dragging');
    document.body.classList.remove('lb-open');
    clearLbTempUrl();
}

function openViewerLightbox() {
    if (bridge.connected) {
        const count = bridge.getBufferCount();
        if (!count) return;
        const items = Array.from({ length: count }, (_, idx) => ({
            title: `DWT Buffer — Page ${idx + 1}`,
            meta: 'Live Dynamic Web TWAIN 19.5.2 post-processed buffer',
            url: '',
            loadBlob: () => bridge.exportPngBlob(idx)
        }));
        openLightbox(items, Math.max(0, bridge.getCurrentIndex()));
    } else if (state.previewRecords.length) {
        const items = state.previewRecords.map(r => ({
            title: r.title,
            meta: `Preview Mode · ${r.droppedBlank ? 'DROPPED BLANK' : r.isSeparator ? 'SEPARATOR' : r.tag} · Skew ${r.injectedSkewDeg >= 0 ? '+' : ''}${r.injectedSkewDeg}°`,
            url: r.previewUrl
        }));
        openLightbox(items, 0);
    }
}

/* ----------------------------------------------------- event bindings */

ui.connectBtn.addEventListener('click', handleConnect);
ui.sideConnectBtn.addEventListener('click', handleConnect);
ui.feedBtn.addEventListener('click', runVirtualStack);
ui.scanDeviceBtn.addEventListener('click', runPhysicalScan);
ui.resetBtn.addEventListener('click', () => {
    if (state.running) return;
    resetBatchState();
    setStatus('Workspace cleared. Ready for the next claims batch.');
});
ui.pauseBtn.addEventListener('click', () => {
    if (!state.running) return;
    state.paused = !state.paused;
    ui.pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
    setStatus(state.paused ? 'Batch paused.' : 'Batch resumed.');
});
ui.jamClearBtn.addEventListener('click', () => {
    if (scene) scene.resolveJam();
    ui.jamOverlay.hidden = true;
    state.jammed = false;
    setStatus('Jam cleared! Resuming remaining sheets in the ADF hopper…');
    updateScorecards();
});

ui.camBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        ui.camBtns.forEach(b => b.classList.toggle('is-active', b === btn));
        if (scene) scene.setCameraPreset(btn.dataset.cam);
    });
});
ui.snapshotBtn.addEventListener('click', () => {
    if (!scene) return;
    const a = document.createElement('a');
    a.href = scene.captureViewportPng();
    a.download = `adf-mailroom-${Date.now()}.png`;
    a.click();
    showToast('3D viewport snapshot saved');
});
ui.fullscreenBtn.addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (ui.app.requestFullscreen) await ui.app.requestFullscreen();
});
document.addEventListener('fullscreenchange', () => {
    const active = document.fullscreenElement === ui.app;
    ui.fullscreenBtn.setAttribute('aria-pressed', String(active));
    ui.fullscreenBtn.title = active ? 'Exit fullscreen' : 'Enter fullscreen';
    if (scene) setTimeout(() => scene.resize(), 80);
});

ui.tabs.forEach(tab => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));
ui.tagBar.addEventListener('click', (ev) => {
    const chip = ev.target.closest('[data-tag]');
    if (chip) applyTagFilter(chip.dataset.tag);
});

ui.vPrev.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() - 1));
ui.vNext.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() + 1));
ui.vRotate.addEventListener('click', () => bridge.rotateCurrentRight());
ui.vDelete.addEventListener('click', () => {
    const idx = bridge.getCurrentIndex();
    const ok = bridge.removePage(idx);
    if (ok && bridge.activeFilterTag && state.liveTotalCount > 0) {
        state.liveTotalCount -= 1;
        const prev = state.liveTagCounts.get(bridge.activeFilterTag) || 0;
        if (prev > 0) state.liveTagCounts.set(bridge.activeFilterTag, prev - 1);
        syncViewerControls();
    }
});
ui.vZoomOut.addEventListener('click', () => bridge.zoom('out'));
ui.vZoomIn.addEventListener('click', () => bridge.zoom('in'));
ui.vZoomFit.addEventListener('click', () => bridge.zoom('fit'));
ui.vZoom100.addEventListener('click', () => bridge.zoom('100'));
ui.vInspect.addEventListener('click', openViewerLightbox);
ui.dwtViewerHost.addEventListener('dblclick', openViewerLightbox);

// Clickable Dual CIS live feed HUD cards
const openCisFront = () => {
    if (!state.lastCisFrontUrl) return;
    openLightbox([{ title: state.lastCisFrontTitle, meta: bridge.connected ? 'Latest Front CIS capture' : 'Preview Mode Front CIS capture', url: state.lastCisFrontUrl }], 0);
};
const openCisBack = () => {
    if (!state.lastCisBackUrl) return;
    openLightbox([{ title: state.lastCisBackTitle, meta: bridge.connected ? 'Latest Back CIS capture' : 'Preview Mode Back CIS capture', url: state.lastCisBackUrl }], 0);
};
ui.cisFrontCard.addEventListener('click', openCisFront);
ui.cisFrontCard.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openCisFront(); } });
ui.cisBackCard.addEventListener('click', openCisBack);
ui.cisBackCard.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openCisBack(); } });

// Lightbox controls, wheel zoom, drag pan & keyboard shortcuts
ui.lbClose.addEventListener('click', closeLightbox);
ui.lbPrev.addEventListener('click', () => showLightboxIndex(state.lightbox.index - 1));
ui.lbNext.addEventListener('click', () => showLightboxIndex(state.lightbox.index + 1));
ui.lbZoomOut.addEventListener('click', () => setLightboxZoom(state.lightbox.zoom / 1.25));
ui.lbZoomIn.addEventListener('click', () => setLightboxZoom(state.lightbox.zoom * 1.25));
ui.lbZoomFit.addEventListener('click', fitLightbox);
ui.lbZoom100.addEventListener('click', () => setLightboxZoom(1, true));
ui.lbZoom200.addEventListener('click', () => setLightboxZoom(2, true));
ui.lbDownload.addEventListener('click', () => {
    if (!state.lightbox.currentUrl) return;
    const a = document.createElement('a');
    a.href = state.lightbox.currentUrl;
    a.download = `claim-inspect-${state.lightbox.index + 1}.png`;
    a.click();
});
ui.lbStage.addEventListener('click', (ev) => {
    if (ev.target === ui.lbStage && !state.lightbox.dragging) closeLightbox();
});
ui.lbStage.addEventListener('wheel', (ev) => {
    if (!state.lightbox.open) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
    setLightboxZoom(state.lightbox.zoom * factor);
}, { passive: false });
ui.lbStage.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target !== ui.lbImg) return;
    state.lightbox.dragging = true;
    state.lightbox.startX = ev.clientX - state.lightbox.panX;
    state.lightbox.startY = ev.clientY - state.lightbox.panY;
    ui.lbStage.classList.add('is-dragging');
    ui.lbStage.setPointerCapture(ev.pointerId);
});
ui.lbStage.addEventListener('pointermove', (ev) => {
    if (!state.lightbox.dragging) return;
    state.lightbox.panX = ev.clientX - state.lightbox.startX;
    state.lightbox.panY = ev.clientY - state.lightbox.startY;
    renderLbTransform();
});
const stopLbDrag = () => {
    state.lightbox.dragging = false;
    ui.lbStage.classList.remove('is-dragging');
};
ui.lbStage.addEventListener('pointerup', stopLbDrag);
ui.lbStage.addEventListener('pointercancel', stopLbDrag);
window.addEventListener('keydown', (ev) => {
    if (!state.lightbox.open) return;
    if (ev.key === 'Escape') closeLightbox();
    else if (ev.key === 'ArrowLeft') showLightboxIndex(state.lightbox.index - 1);
    else if (ev.key === 'ArrowRight') showLightboxIndex(state.lightbox.index + 1);
    else if (ev.key === '+' || ev.key === '=') setLightboxZoom(state.lightbox.zoom * 1.25);
    else if (ev.key === '-') setLightboxZoom(state.lightbox.zoom / 1.25);
    else if (ev.key === '0') fitLightbox();
    else if (ev.key === '1') setLightboxZoom(1, true);
});
ui.webglRestoreBtn.addEventListener('click', () => {
    initScene(true);
    if (scene) {
        scene.setMonitorConnected(bridge.connected);
        scene.setScannerStatus('idle', bridge.connected ? 'DWT 19.5.2 LIVE' : 'READY', bridge.connected ? `${bridge.devices.length} SCANNER(S)` : 'PREVIEW MODE');
        scene.setStackCount(state.stack.length);
    }
    drawCisPreview(ui.cisFront, state.lastCisFrontCanvas);
    drawCisPreview(ui.cisBack, state.lastCisBackCanvas);
    showToast('3D viewport restored', 'ok');
    setStatus('3D viewport restored. All DWT buffer pages and sorted cases remain intact.');
});

ui.ocrCopyBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(ui.ocrOutput.textContent || '');
        showToast('OCR text copied to clipboard', 'ok');
    } catch {
        showToast('Select and copy the OCR text manually', 'info');
    }
});
ui.ocrCloseBtn.addEventListener('click', () => {
    ui.ocrPanel.hidden = true;
});

ui.vOcr.addEventListener('click', () => {
    const pageIdx = bridge.getCurrentIndex();
    runActionWithFeedback(ui.vOcr, { busyText: 'Running OCR…', doneText: 'OCR Ready', errorText: 'OCR Failed' }, async () => {
        setViewerFeedback(`Running local OCRConnector on Page ${pageIdx + 1}…`, 'busy');
        const text = await bridge.recognizePage(pageIdx, ui.ocrEngine.value, ui.ocrLanguage.value);
        const charCount = (text || '').length;
        ui.ocrPanelTitle.textContent = `OCR Result — Page ${pageIdx + 1} (${charCount} chars)`;
        ui.ocrOutput.textContent = text || '(No text recognized on this page.)';
        ui.ocrPanel.hidden = false;
        ui.ocrPanel.classList.remove('is-flash');
        void ui.ocrPanel.offsetWidth;
        ui.ocrPanel.classList.add('is-flash');
        ui.ocrPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const msg = charCount
            ? `OCR extracted ${charCount} character(s) from Page ${pageIdx + 1} — see panel below.`
            : `OCR finished on Page ${pageIdx + 1}: no text detected.`;
        setViewerFeedback(msg, 'ok');
        setStatus(msg);
        showToast(msg, 'ok');
    }).catch(err => {
        const msg = `OCR failed: ${(err && err.message) || err}`;
        setViewerFeedback(msg, 'error');
        setStatus(msg, true);
        showToast(msg, 'error');
    });
});
ui.vExportPdfa.addEventListener('click', () => {
    runActionWithFeedback(ui.vExportPdfa, { busyText: 'Building…', doneText: 'Downloaded', errorText: 'Failed' }, async () => {
        const indices = Array.from({ length: bridge.getBufferCount() }, (_, i) => i);
        setViewerFeedback(`Encoding ${indices.length} page(s) as PDF/A-3b…`, 'busy');
        const blob = await bridge.exportPdfBlob(indices, { pdfa: true, title: 'Mailroom Claims Batch' });
        downloadBlob(blob, 'mailroom-claims-pdfa3b.pdf');
        const kb = Math.round((blob.size || 0) / 1024);
        const msg = `Downloaded mailroom-claims-pdfa3b.pdf (${kb} KB, ${indices.length} page(s)).`;
        setViewerFeedback(msg, 'ok');
        setStatus(msg);
        showToast(msg, 'ok');
    }).catch(err => {
        const msg = `PDF/A export failed: ${(err && err.message) || err}`;
        setViewerFeedback(msg, 'error');
        setStatus(msg, true);
        showToast(msg, 'error');
    });
});
ui.vExportTiff.addEventListener('click', () => {
    runActionWithFeedback(ui.vExportTiff, { busyText: 'Building…', doneText: 'Downloaded', errorText: 'Failed' }, async () => {
        const indices = Array.from({ length: bridge.getBufferCount() }, (_, i) => i);
        setViewerFeedback(`Encoding ${indices.length} page(s) as multi-page TIFF…`, 'busy');
        const blob = await bridge.exportTiffBlob(indices);
        downloadBlob(blob, 'mailroom-claims.tif');
        const kb = Math.round((blob.size || 0) / 1024);
        const msg = `Downloaded mailroom-claims.tif (${kb} KB, ${indices.length} page(s)).`;
        setViewerFeedback(msg, 'ok');
        setStatus(msg);
        showToast(msg, 'ok');
    }).catch(err => {
        const msg = `TIFF export failed: ${(err && err.message) || err}`;
        setViewerFeedback(msg, 'error');
        setStatus(msg, true);
        showToast(msg, 'error');
    });
});
ui.vExportPng.addEventListener('click', () => {
    const pageIdx = bridge.getCurrentIndex();
    runActionWithFeedback(ui.vExportPng, { busyText: 'Saving…', doneText: 'Downloaded', errorText: 'Failed' }, async () => {
        setViewerFeedback(`Exporting Page ${pageIdx + 1} as PNG…`, 'busy');
        const blob = await bridge.exportPngBlob(pageIdx);
        downloadBlob(blob, `claim-page-${pageIdx + 1}.png`);
        const kb = Math.round((blob.size || 0) / 1024);
        const msg = `Downloaded claim-page-${pageIdx + 1}.png (${kb} KB).`;
        setViewerFeedback(msg, 'ok');
        setStatus(msg);
        showToast(msg, 'ok');
    }).catch(err => {
        const msg = `PNG export failed: ${(err && err.message) || err}`;
        setViewerFeedback(msg, 'error');
        setStatus(msg, true);
        showToast(msg, 'error');
    });
});

ui.ocrEngine.addEventListener('change', () => fillOcrLanguages(ui.ocrEngine.value));
ui.presetSelect.addEventListener('change', () => loadPreset(ui.presetSelect.value));
ui.addCaseBtn.addEventListener('click', () => {
    state.extraCaseSeq += 1;
    const more = createExtraClaimCase(state.extraCaseSeq, state.stack.length + 1, { skewJitterDeg: readSettings().skewJitterDeg });
    state.stack = state.stack.concat(more);
    renderStackList();
    showToast(`Added ${more[0].caseId} (3 sheets) to hopper`);
});
ui.resetStackBtn.addEventListener('click', () => rebuildStack(false));

[ui.dpiSelect, ui.colorSelect, ui.ppmSlider, ui.skewSlider, ui.bleedSlider, ui.fadeSlider,
    ui.optDuplex, ui.optDeskew, ui.optBlank, ui.optBarcode, ui.optExcludeSep, ui.optOcr, ui.optJam, ui.optUpside]
    .forEach(el => {
        el.addEventListener('input', () => {
            if (el === ui.skewSlider || el === ui.optUpside) rebuildStack(true);
            else updateMetaChip();
        });
        el.addEventListener('change', updateMetaChip);
    });

ui.traceFilterLive.addEventListener('change', renderTrace);
ui.clearTraceBtn.addEventListener('click', () => { state.traces = []; renderTrace(); });
ui.exportSessionBtn.addEventListener('click', () => {
    const payload = {
        exportedAt: new Date().toISOString(),
        dwtConnected: bridge.connected,
        settings: readSettings(),
        metrics: state.metrics,
        cases: Array.from(state.cases.values()).map(c => ({
            caseId: c.caseId, category: c.category, pages: c.pages.length, blanksDropped: c.blanksDropped, fields: c.fields
        })),
        traces: state.traces
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'adf-mailroom-session.json');
    showToast('Session JSON exported');
});
ui.copyCodeBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(ui.generatedCode.textContent || '');
        showToast('Pipeline snippet copied to clipboard');
    } catch {
        showToast('Select and copy the snippet manually');
    }
});

// Boot
loadPreset('mixed-claims');
updateScorecards();
syncViewerControls();
renderTrace();
