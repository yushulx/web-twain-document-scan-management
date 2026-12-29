import { EXHIBITS, renderExhibit } from './document-factory.js';
import { LegalArchivalScene } from './scene.js';
import { LegalDwtBridge, generateCodeSnippet } from './dwt-bridge.js';

const $ = (id) => document.getElementById(id);
const ui = {
    serviceChip: $('service-chip'), serviceChipLabel: $('service-chip-label'), metaChip: $('meta-chip'),
    camBtns: Array.from(document.querySelectorAll('[data-cam]')), snapshotBtn: $('snapshot-btn'), toast: $('toast'), webglLostOverlay: $('webgl-lost-overlay'), webglRestoreBtn: $('webgl-restore-btn'),
    connectBtn: $('connect-btn'), connectBtnLabel: $('connect-btn-label'), sideConnectBtn: $('side-connect-btn'),
    scanBtn: $('scan-btn'), importFile: $('import-file'), splitBtn: $('split-btn'), resetBtn: $('reset-btn'),
    scSub: $('sc-sub'), scPill: $('sc-pill'), scPages: $('sc-pages'), scSeal: $('sc-seal'), scTag: $('sc-tag'),
    scOcrPill: $('sc-ocr-pill'), scOcrPages: $('sc-ocr-pages'), scHits: $('sc-hits'), scExh: $('sc-exh'),
    tabs: Array.from(document.querySelectorAll('[data-tab]')),
    panels: { viewer: $('tab-viewer'), search: $('tab-search'), trace: $('tab-trace') },
    tabBuf: $('tab-buf'), tabTrace: $('tab-trace'), tagBar: $('tag-bar'),
    vPrev: $('v-prev'), vPos: $('v-pos'), vNext: $('v-next'),
    vMoveUp: $('v-move-up'), vMoveDn: $('v-move-dn'), vRotate: $('v-rotate'), vBw: $('v-bw'),
    vZoomOut: $('v-zoom-out'), vZoomLevel: $('v-zoom-level'), vZoomIn: $('v-zoom-in'), vZoomFit: $('v-zoom-fit'),
    vInspect: $('v-inspect'), vExportPdfa: $('v-export-pdfa'), vExportSearch: $('v-export-search'),
    viewerFeedback: $('viewer-feedback'), dwtViewerHost: $('dwt-viewer'), dwtViewerPreview: $('dwt-viewer-preview'), previewGallery: $('preview-gallery'),
    searchInput: $('search-input'), runOcrAllBtn: $('run-ocr-all-btn'), searchResults: $('search-results'),
    traceBody: $('trace-body'), clearTraceBtn: $('clear-trace-btn'), generatedCode: $('generated-code'), copyCodeBtn: $('copy-code-btn'),
    status: $('status'), serviceDot: $('service-dot'), serviceStatusText: $('service-status-text'),
    ocrEngine: $('ocr-engine'), ocrLanguage: $('ocr-language'),
    exhibitSelect: $('exhibit-select'), gutterSlider: $('gutter-slider'), gutterVal: $('gutter-val'),
    agingSlider: $('aging-slider'), agingVal: $('aging-val'), sealSlider: $('seal-slider'), sealVal: $('seal-val'), colorSelect: $('color-select'),
    lightbox: $('lightbox'), lbTitle: $('lb-title'), lbMeta: $('lb-meta'), lbZoomOut: $('lb-zoom-out'), lbZoomLevel: $('lb-zoom-level'), lbZoomIn: $('lb-zoom-in'), lbZoomFit: $('lb-zoom-fit'), lbZoom100: $('lb-zoom-100'), lbClose: $('lb-close'), lbStage: $('lb-stage'), lbImg: $('lb-img')
};

const state = { traces: [], previews: [], ocrIndex: new Map(), exhibitsSeen: new Set(), busy: false, activeTag: '', liveTagCounts: new Map(), liveTotalCount: 0, lbZoom: 1, lbTemp: null, toastTimer: null };
const setStatus = (m, e = false) => { ui.status.textContent = m; ui.status.dataset.error = String(e); };
const toast = (m, tone = 'info') => { ui.toast.textContent = m; ui.toast.dataset.tone = tone; ui.toast.hidden = false; clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => { ui.toast.hidden = true; }, tone === 'error' ? 4600 : 3200); };
const setFeedback = (m, tone = 'info') => { if (!ui.viewerFeedback) return; if (!m) { ui.viewerFeedback.hidden = true; ui.viewerFeedback.textContent = ''; return; } ui.viewerFeedback.textContent = m; ui.viewerFeedback.dataset.tone = tone; ui.viewerFeedback.hidden = false; };
async function runAction(btn, { busyText, doneText, errorText = 'Failed' }, fn) {
    if (!btn || btn.dataset.busy === 'true') return;
    const orig = btn.innerHTML; btn.dataset.busy = 'true'; btn.disabled = true; btn.classList.remove('is-done', 'is-error'); btn.classList.add('is-busy');
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${busyText}</span>`;
    try {
        await fn();
        btn.classList.remove('is-busy'); btn.classList.add('is-done'); btn.innerHTML = `<span aria-hidden="true">✓</span><span>${doneText}</span>`;
        setTimeout(() => { btn.classList.remove('is-done'); btn.innerHTML = orig; delete btn.dataset.busy; sync(); }, 1600);
    } catch (err) {
        btn.classList.remove('is-busy'); btn.classList.add('is-error'); btn.innerHTML = `<span aria-hidden="true">✕</span><span>${errorText}</span>`;
        setTimeout(() => { btn.classList.remove('is-error'); btn.innerHTML = orig; delete btn.dataset.busy; sync(); }, 2000);
        throw err;
    }
}
const dl = (blob, name) => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 30000); };

let scene = null;
function initScene(replaceCanvas = false) {
    if (scene) { try { scene.dispose(); } catch { /* ignore */ } scene = null; }
    let canvas = $('scene-canvas');
    if (replaceCanvas && canvas && canvas.parentNode) {
        const fresh = document.createElement('canvas'); fresh.id = canvas.id; fresh.className = canvas.className; canvas.replaceWith(fresh); canvas = fresh;
    }
    try {
        scene = new LegalArchivalScene(canvas, {
            onContextLost() { ui.webglLostOverlay.hidden = false; setStatus('3D graphics context was reset. Your DWT exhibits remain safe — click Restore 3D View.', true); },
            onContextRestored() { ui.webglLostOverlay.hidden = true; updateBookPreview(); toast('3D viewport restored', 'ok'); }
        });
        ui.webglLostOverlay.hidden = true;
    } catch (e) { console.error(e); ui.webglLostOverlay.hidden = false; }
}
initScene();
window.addEventListener('resize', () => scene && scene.resize());

const bridge = new LegalDwtBridge({
    onTrace(entry) { state.traces.unshift(entry); if (state.traces.length > 200) state.traces.pop(); renderTrace(); },
    onBufferChange() { sync(); }
});

function cfg() {
    return {
        exhibitId: ui.exhibitSelect.value,
        gutterPct: Number(ui.gutterSlider.value),
        agingPct: Number(ui.agingSlider.value),
        sealContrastPct: Number(ui.sealSlider.value),
        pixelType: Number(ui.colorSelect.value)
    };
}

function renderTrace() {
    ui.tabTrace.textContent = String(state.traces.length);
    ui.traceBody.replaceChildren();
    if (!state.traces.length) { ui.traceBody.innerHTML = '<tr><td colspan="5" class="empty-cell">Waiting…</td></tr>'; return; }
    state.traces.slice(0, 100).forEach(t => {
        const tr = document.createElement('tr'); tr.dataset.level = t.level || 'ok';
        [t.ts, t.method, t.argsSummary, t.resultSummary, t.durationMs || '—'].forEach(v => { const td = document.createElement('td'); td.textContent = String(v); tr.append(td); });
        ui.traceBody.append(tr);
    });
}

function updateTagChips() {
    const counts = new Map(); let total = 0;
    if (bridge.connected) { total = state.liveTotalCount; state.liveTagCounts.forEach((v, k) => counts.set(k, v)); }
    else { total = state.previews.length; state.previews.forEach(p => { if (p.tag) counts.set(p.tag, (counts.get(p.tag) || 0) + 1); }); }
    ui.tagBar.querySelectorAll('.tag-chip').forEach(btn => {
        const tag = btn.dataset.tag; const c = tag === '' ? total : (counts.get(tag) || 0);
        let badge = btn.querySelector('.tag-count');
        if (!badge) { btn.textContent = (tag === '' ? 'All' : tag) + ' '; badge = document.createElement('span'); badge.className = 'tag-count'; btn.append(badge); }
        badge.textContent = String(c);
        btn.classList.toggle('is-empty', total > 0 && tag !== '' && c === 0);
        btn.disabled = state.busy;
    });
}
function sync() {
    const count = bridge.getBufferCount(), idx = bridge.getCurrentIndex();
    if (bridge.connected && !state.activeTag && !bridge.activeFilterTag) {
        const snap = bridge.getTagCounts(); state.liveTotalCount = snap.total; state.liveTagCounts = snap.counts;
    }
    ui.tabBuf.textContent = bridge.connected
        ? (bridge.activeFilterTag && state.liveTotalCount > count ? `${count}/${state.liveTotalCount}` : String(count))
        : String(state.previews.length);
    ui.scPages.textContent = bridge.connected ? String(state.liveTotalCount || count) : String(state.previews.length);
    ui.scExh.textContent = String(state.exhibitsSeen.size);
    ui.scOcrPages.textContent = String(state.ocrIndex.size);
    ui.vPos.textContent = count ? `${idx + 1} / ${count}` : '0 / 0';
    const z = bridge.getZoomPercent(); ui.vZoomLevel.textContent = z !== null ? `${z}%` : '—';
    const dis = !bridge.connected || !count || state.busy;
    const setDis = (b, v) => { if (b && b.dataset.busy !== 'true') b.disabled = v; };
    setDis(ui.scanBtn, state.busy);
    setDis(ui.vPrev, dis || idx <= 0); setDis(ui.vNext, dis || idx >= count - 1);
    setDis(ui.vMoveUp, dis || idx <= 0); setDis(ui.vMoveDn, dis || idx >= count - 1);
    [ui.vRotate, ui.vBw, ui.vZoomOut, ui.vZoomIn, ui.vZoomFit, ui.splitBtn, ui.vExportPdfa].forEach(b => setDis(b, dis));
    setDis(ui.vExportSearch, dis || !bridge.ocrReady);
    setDis(ui.runOcrAllBtn, dis || !bridge.ocrReady);
    ui.importFile.disabled = !bridge.connected || state.busy;
    setDis(ui.vInspect, bridge.connected ? !count : !state.previews.length);
    updateTagChips();
}

let previewTimer = null;
function updateBookPreview() {
    const c = cfg();
    ui.gutterVal.textContent = `${c.gutterPct}%`; ui.agingVal.textContent = `${c.agingPct}%`; ui.sealVal.textContent = `${c.sealContrastPct}%`;
    const col = c.pixelType === 2 ? 'RGB 24-bit' : c.pixelType === 1 ? 'Grayscale 8-bit' : 'B&W 1-bit';
    ui.metaChip.textContent = `CRADLE · ${col}`;
    ui.scSeal.textContent = c.pixelType === 0 ? 'LOST (B&W!)' : 'Preserved';
    if (scene) { scene.setBookThickness(c.gutterPct); scene.updateMonitor({ sealWarning: c.pixelType === 0 }); }
    clearTimeout(previewTimer);
    previewTimer = setTimeout(async () => { const r = await renderExhibit(c); if (scene) scene.setBookCanvas(r.canvas); }, 70);
}

function renderGallery() {
    if (bridge.connected) return;
    ui.previewGallery.replaceChildren();
    const list = state.activeTag ? state.previews.filter(p => p.tag === state.activeTag) : state.previews;
    if (!list.length) { ui.previewGallery.innerHTML = '<p class="empty-msg">Click <strong>Capture Overhead Spread</strong> to scan an exhibit.</p>'; return; }
    list.forEach(p => {
        const card = document.createElement('div'); card.className = 'preview-card';
        const img = document.createElement('img'); img.src = p.url; img.alt = p.title;
        const meta = document.createElement('div'); meta.className = 'preview-card-meta';
        meta.innerHTML = `<strong>${p.title}</strong><span class="preview-tag">${p.tag}</span>`;
        card.append(img, meta); card.addEventListener('click', () => openLb(p.url, p.title));
        ui.previewGallery.append(card);
    });
}

function renderSearch() {
    const q = ui.searchInput.value.trim().toLowerCase();
    ui.searchResults.replaceChildren();
    let hits = 0;
    state.ocrIndex.forEach((text, pageIdx) => {
        if (!q || text.toLowerCase().includes(q)) {
            if (q) hits += 1;
            const div = document.createElement('div');
            div.style.cssText = 'padding:10px;border:1px solid #dbe2ea;border-radius:6px;background:#fff;cursor:pointer;font:12px/1.5 Consolas,monospace';
            const snippet = q ? text.slice(Math.max(0, text.toLowerCase().indexOf(q) - 40), text.toLowerCase().indexOf(q) + 140) : text.slice(0, 180);
            div.textContent = `[Page ${pageIdx + 1}] ${snippet.replace(/\s+/g, ' ')}`;
            div.addEventListener('click', () => { bridge.setCurrentIndex(pageIdx); switchTab('viewer'); });
            ui.searchResults.append(div);
        }
    });
    ui.scHits.textContent = String(hits);
    if (scene) scene.updateMonitor({ searchHits: hits });
    if (!ui.searchResults.children.length) ui.searchResults.innerHTML = '<p class="empty-msg">No matching pages found.</p>';
}

function switchTab(name) {
    ui.tabs.forEach(t => t.classList.toggle('is-active', t.dataset.tab === name));
    Object.entries(ui.panels).forEach(([k, p]) => { p.hidden = k !== name; });
    if (name === 'viewer' && bridge.connected) requestAnimationFrame(() => bridge.refreshViewerLayout());
}

function openLb(url, title) {
    ui.lbTitle.textContent = title; ui.lightbox.hidden = false; document.body.classList.add('lb-open');
    ui.lbImg.onload = () => {
        ui.lbMeta.textContent = `${ui.lbImg.naturalWidth}×${ui.lbImg.naturalHeight} px`;
        state.lbZoom = Math.min(1.4, Math.min((ui.lbStage.clientWidth - 40) / ui.lbImg.naturalWidth, (ui.lbStage.clientHeight - 40) / ui.lbImg.naturalHeight));
        applyLb();
    };
    ui.lbImg.src = url;
}
function applyLb() {
    ui.lbImg.style.width = `${Math.round((ui.lbImg.naturalWidth || 1000) * state.lbZoom)}px`;
    ui.lbImg.style.height = `${Math.round((ui.lbImg.naturalHeight || 700) * state.lbZoom)}px`;
    ui.lbZoomLevel.textContent = `${Math.round(state.lbZoom * 100)}%`;
}
function closeLb() {
    ui.lightbox.hidden = true; document.body.classList.remove('lb-open');
    if (state.lbTemp) { URL.revokeObjectURL(state.lbTemp); state.lbTemp = null; }
}

ui.generatedCode.textContent = generateCodeSnippet();
ui.connectBtn.addEventListener('click', connect);
ui.sideConnectBtn.addEventListener('click', connect);
async function connect() {
    ui.connectBtn.disabled = ui.sideConnectBtn.disabled = true;
    try {
        switchTab('viewer'); ui.dwtViewerPreview.hidden = true; ui.dwtViewerHost.hidden = false;
        const info = await bridge.connect(ui.dwtViewerHost);
        ui.serviceChip.classList.add('is-live'); ui.serviceChipLabel.textContent = 'DWT 19.5.2 LIVE';
        ui.serviceDot.classList.add('is-live'); ui.connectBtnLabel.textContent = 'DWT Connected';
        ui.scSub.textContent = 'Live Dynamic Web TWAIN 19.5.2'; ui.scPill.textContent = 'live'; ui.scPill.dataset.tone = 'live';
        ui.scOcrPill.textContent = info.ocrReady ? 'ocr ready' : 'no ocr'; ui.scOcrPill.dataset.tone = 'live';
        ui.serviceStatusText.textContent = `Connected. ${info.devices.length} scanner(s) · OCR ${info.ocrReady ? 'ready' : 'unavailable'}.`;
        if (info.ocrReady) {
            ui.ocrEngine.replaceChildren(); info.ocrEngines.forEach(e => ui.ocrEngine.add(new Option(e.name, e.name)));
            ui.ocrLanguage.replaceChildren(); (info.ocrEngines[0].languages || []).forEach(l => ui.ocrLanguage.add(new Option(l, l)));
            ui.ocrEngine.disabled = ui.ocrLanguage.disabled = false;
        }
        scene && scene.updateMonitor({ connected: true, ticker: 'DWT connected — ready for overhead spread split & PDF/A-3b.' });
        toast('Connected to DWT 19.5.2'); sync();
    } catch (err) {
        ui.dwtViewerHost.hidden = true; ui.dwtViewerPreview.hidden = false;
        setStatus(`Connection failed: ${err.message || err}`, true);
    } finally { ui.connectBtn.disabled = ui.sideConnectBtn.disabled = false; }
}

ui.scanBtn.addEventListener('click', async () => {
    if (state.busy) return;
    state.busy = true; sync();
    const c = cfg();
    try {
        const rendered = await renderExhibit(c);
        scene && scene.setBookCanvas(rendered.canvas);
        scene && await scene.animateScan();
        state.exhibitsSeen.add(rendered.meta.tag);
        if (bridge.connected) {
            const { startIndex } = await bridge.loadBinary(rendered.file, rendered.file.name, false);
            bridge.tagPage(startIndex, rendered.meta.tag);
            const hint = rendered.meta.isSpread
                ? 'Try "Split Spread (L / R)" or "Test B&W"!'
                : rendered.meta.isLandscape
                    ? 'Try "Rotate 90°" in the DWT Buffer Viewer toolbar, or "Test B&W"!'
                    : 'Try "Test B&W" or run OCR Full-Text Search!';
            setStatus(`Captured ${rendered.meta.label} into DWT buffer [${startIndex}]. ${hint}`);
        } else {
            state.previews.push({ title: rendered.meta.label, url: rendered.previewUrl, tag: rendered.meta.tag });
            renderGallery();
            setStatus('Captured in Preview Mode. Connect DWT Service to split spreads and export searchable PDF/A-3b.');
        }
        scene && scene.updateMonitor({ thumbCanvas: rendered.canvas, pageCount: bridge.connected ? bridge.getBufferCount() : state.previews.length, exhibits: Array.from(state.exhibitsSeen), ticker: `Captured ${rendered.meta.label} (${c.pixelType === 0 ? 'B&W seal warning!' : 'RGB color preserved'}).` });
    } catch (e) { setStatus(`Capture error: ${e.message || e}`, true); }
    finally { state.busy = false; sync(); }
});

ui.importFile.addEventListener('change', async () => {
    const file = ui.importFile.files && ui.importFile.files[0];
    if (!file || !bridge.connected) return;
    try {
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const res = await bridge.loadBinary(file, file.name, isPdf);
        setStatus(`Imported ${file.name} (+${res.added} rasterized page(s)) via DWT.`);
    } catch (e) { setStatus(`Import failed: ${e.message || e}`, true); }
    finally { ui.importFile.value = ''; sync(); }
});

ui.splitBtn.addEventListener('click', async () => {
    if (!bridge.connected || !bridge.getBufferCount()) return;
    try {
        await bridge.splitSpread(bridge.getCurrentIndex());
        toast('Split two-page spread into Left & Right pages via CropAsync()');
        setStatus('Spread split cleanly down the spine into 2 independent DWT buffer pages.');
    } catch (e) { setStatus(`Split failed: ${e.message || e}`, true); }
});

ui.vPrev.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() - 1));
ui.vNext.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() + 1));
ui.vMoveUp.addEventListener('click', () => bridge.switchPages(bridge.getCurrentIndex(), bridge.getCurrentIndex() - 1));
ui.vMoveDn.addEventListener('click', () => bridge.switchPages(bridge.getCurrentIndex(), bridge.getCurrentIndex() + 1));
ui.vRotate.addEventListener('click', () => bridge.rotateRight(bridge.getCurrentIndex()));
ui.webglRestoreBtn.addEventListener('click', () => { initScene(true); updateBookPreview(); if (scene) scene.updateMonitor({ connected: bridge.connected, pageCount: bridge.connected ? bridge.getBufferCount() : state.previews.length, exhibits: Array.from(state.exhibitsSeen) }); toast('3D viewport restored', 'ok'); });
ui.vBw.addEventListener('click', () => runAction(ui.vBw, { busyText: 'Converting…', doneText: 'B&W Applied' }, async () => {
    await bridge.convertToBW(bridge.getCurrentIndex());
    ui.scSeal.textContent = 'LOST (B&W!)';
    scene && scene.updateMonitor({ sealWarning: true, ticker: 'ConvertToBW applied — notice how the red notary seal vanished!' });
    setFeedback('Converted current page to 1-bit B&W — notice red seal loss.', 'ok');
    toast('Converted to 1-bit B&W — notice red seal loss!', 'ok');
}).catch(e => { const m = `B&W conversion failed: ${e.message || e}`; setFeedback(m, 'error'); toast(m, 'error'); }));
ui.vZoomOut.addEventListener('click', () => bridge.zoom('out'));
ui.vZoomIn.addEventListener('click', () => bridge.zoom('in'));
ui.vZoomFit.addEventListener('click', () => bridge.zoom('fit'));
ui.vInspect.addEventListener('click', async () => {
    if (bridge.connected && bridge.getBufferCount()) {
        const b = await bridge.exportPng(bridge.getCurrentIndex());
        state.lbTemp = URL.createObjectURL(b); openLb(state.lbTemp, `DWT Page ${bridge.getCurrentIndex() + 1}`);
    } else if (state.previews.length) openLb(state.previews[state.previews.length - 1].url, state.previews[state.previews.length - 1].title);
});
ui.vExportPdfa.addEventListener('click', () => runAction(ui.vExportPdfa, { busyText: 'Building…', doneText: 'Downloaded' }, async () => {
    const indices = Array.from({ length: bridge.getBufferCount() }, (_, i) => i);
    const b = await bridge.exportPdfA(indices); dl(b, 'legal-archive-pdfa3b.pdf');
    const m = `Downloaded legal-archive-pdfa3b.pdf (${Math.round(b.size / 1024)} KB).`;
    setFeedback(m, 'ok'); toast(m, 'ok');
}).catch(e => { const m = `PDF/A export failed: ${e.message || e}`; setFeedback(m, 'error'); toast(m, 'error'); }));
ui.vExportSearch.addEventListener('click', () => runAction(ui.vExportSearch, { busyText: 'Running OCR…', doneText: 'Saved' }, async () => {
    await bridge.exportSearchablePdf(Array.from({ length: bridge.getBufferCount() }, (_, i) => i), 'legal-archive-searchable.pdf');
    setFeedback('Saved legal-archive-searchable.pdf with OCR text layer.', 'ok');
    toast('Saved legal-archive-searchable.pdf', 'ok');
}).catch(e => { const m = `Searchable PDF failed: ${e.message || e}`; setFeedback(m, 'error'); toast(m, 'error'); }));
ui.runOcrAllBtn.addEventListener('click', () => runAction(ui.runOcrAllBtn, { busyText: 'Indexing…', doneText: 'Indexed' }, async () => {
    state.ocrIndex.clear();
    for (let i = 0; i < bridge.getBufferCount(); i++) {
        state.ocrIndex.set(i, await bridge.recognizePage(i, ui.ocrEngine.value, ui.ocrLanguage.value));
    }
    renderSearch(); sync(); toast(`Indexed ${state.ocrIndex.size} page(s) locally`, 'ok');
}).catch(e => { const m = `OCR indexing failed: ${e.message || e}`; setStatus(m, true); toast(m, 'error'); }));
ui.searchInput.addEventListener('input', renderSearch);
ui.tagBar.addEventListener('click', ev => {
    const b = ev.target.closest('[data-tag]'); if (!b || state.busy) return;
    const tag = b.dataset.tag;
    if (bridge.connected) {
        const prev = state.activeTag; state.activeTag = tag;
        const res = bridge.filterByTag(tag);
        if (!res.ok) { state.activeTag = prev; const m = tag ? `No pages tagged "${tag}" in the DWT buffer yet.` : (res.error || 'Could not clear filter.'); setFeedback(m, 'error'); toast(m, 'error'); sync(); return; }
        ui.scTag.textContent = tag || 'All';
        ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x.dataset.tag === tag));
        const m = tag ? `Filtered to "${tag}" — showing ${res.count} of ${state.liveTotalCount} page(s).` : `Showing all ${res.count} page(s).`;
        setFeedback(m, 'ok'); toast(m, 'ok'); sync();
    } else {
        state.activeTag = tag; ui.scTag.textContent = tag || 'All';
        ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x === b));
        renderGallery();
        const shown = tag ? state.previews.filter(p => p.tag === tag).length : state.previews.length;
        setFeedback(tag ? `Preview filter "${tag}" — showing ${shown} of ${state.previews.length} page(s).` : (state.previews.length ? `Showing all ${shown} preview page(s).` : ''), shown ? 'ok' : 'info');
    }
});
ui.resetBtn.addEventListener('click', () => { state.previews = []; state.ocrIndex.clear(); state.exhibitsSeen.clear(); state.activeTag = ''; state.liveTagCounts = new Map(); state.liveTotalCount = 0; ui.scTag.textContent = 'All'; ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x.dataset.tag === '')); setFeedback(''); if (bridge.connected) bridge.clearAll(); renderGallery(); renderSearch(); sync(); });
ui.camBtns.forEach(b => b.addEventListener('click', () => { ui.camBtns.forEach(x => x.classList.toggle('is-active', x === b)); scene && scene.setCameraPreset(b.dataset.cam); }));
ui.snapshotBtn.addEventListener('click', () => { if (!scene) return; const a = document.createElement('a'); a.href = scene.captureViewportPng(); a.download = 'legal-archival-lab.png'; a.click(); });
ui.tabs.forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
ui.clearTraceBtn.addEventListener('click', () => { state.traces = []; renderTrace(); });
ui.copyCodeBtn.addEventListener('click', () => navigator.clipboard?.writeText(ui.generatedCode.textContent || ''));
ui.lbClose.addEventListener('click', closeLb);
ui.lbZoomOut.addEventListener('click', () => { state.lbZoom = Math.max(0.25, state.lbZoom / 1.25); applyLb(); });
ui.lbZoomIn.addEventListener('click', () => { state.lbZoom = Math.min(4, state.lbZoom * 1.25); applyLb(); });
ui.lbZoomFit.addEventListener('click', () => { state.lbZoom = Math.min(1.4, Math.min((ui.lbStage.clientWidth - 40) / ui.lbImg.naturalWidth, (ui.lbStage.clientHeight - 40) / ui.lbImg.naturalHeight)); applyLb(); });
ui.lbZoom100.addEventListener('click', () => { state.lbZoom = 1; applyLb(); });
window.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !ui.lightbox.hidden) closeLb(); });
[ui.exhibitSelect, ui.gutterSlider, ui.agingSlider, ui.sealSlider, ui.colorSelect].forEach(el => { el.addEventListener('input', updateBookPreview); el.addEventListener('change', updateBookPreview); });

updateBookPreview(); sync();
