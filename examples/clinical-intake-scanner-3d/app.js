import { PATIENT_PACKET, PATIENT_GROUND_TRUTH, renderClinicalPage, parseEhrFields } from './document-factory.js';
import { ClinicalIntakeScene } from './scene.js';
import { ClinicalDwtBridge, generateCodeSnippet } from './dwt-bridge.js';

const $ = (id) => document.getElementById(id);
const ui = {
    serviceChip: $('service-chip'), serviceChipLabel: $('service-chip-label'),
    camBtns: Array.from(document.querySelectorAll('[data-cam]')), snapshotBtn: $('snapshot-btn'), toast: $('toast'), webglLostOverlay: $('webgl-lost-overlay'), webglRestoreBtn: $('webgl-restore-btn'),
    connectBtn: $('connect-btn'), connectBtnLabel: $('connect-btn-label'), sideConnectBtn: $('side-connect-btn'),
    runBtn: $('run-btn'), manifestBtn: $('manifest-btn'), resetBtn: $('reset-btn'),
    scSub: $('sc-sub'), scPill: $('sc-pill'), scKept: $('sc-kept'), scBlanks: $('sc-blanks'), scFlipped: $('sc-flipped'),
    scEhrPill: $('sc-ehr-pill'), ehrName: $('ehr-name'), ehrMrn: $('ehr-mrn'), ehrMember: $('ehr-member'), ehrLab: $('ehr-lab'),
    tabs: Array.from(document.querySelectorAll('[data-tab]')), panels: { viewer: $('tab-viewer'), trace: $('tab-trace') },
    tabBuf: $('tab-buf'), tabTrace: $('tab-trace'), tagBar: $('tag-bar'),
    vPrev: $('v-prev'), vPos: $('v-pos'), vNext: $('v-next'), vRot180: $('v-rot180'), vCrop: $('v-crop'),
    vZoomOut: $('v-zoom-out'), vZoomLevel: $('v-zoom-level'), vZoomIn: $('v-zoom-in'), vInspect: $('v-inspect'),
    viewerFeedback: $('viewer-feedback'), dwtViewerHost: $('dwt-viewer'), dwtViewerPreview: $('dwt-viewer-preview'), previewGallery: $('preview-gallery'),
    traceBody: $('trace-body'), generatedCode: $('generated-code'), copyCodeBtn: $('copy-code-btn'),
    status: $('status'), serviceDot: $('service-dot'), serviceStatusText: $('service-status-text'),
    ocrEngine: $('ocr-engine'), ocrLanguage: $('ocr-language'),
    glareSlider: $('glare-slider'), glareVal: $('glare-val'), faxSlider: $('fax-slider'), faxVal: $('fax-val'),
    skewSlider: $('skew-slider'), skewVal: $('skew-val'),
    optFlip: $('opt-flip'), optFixFlip: $('opt-fix-flip'), optCropCard: $('opt-crop-card'), optBlank: $('opt-blank'),
    lightbox: $('lightbox'), lbTitle: $('lb-title'), lbMeta: $('lb-meta'), lbZoomOut: $('lb-zoom-out'), lbZoomLevel: $('lb-zoom-level'), lbZoomIn: $('lb-zoom-in'), lbClose: $('lb-close'), lbImg: $('lb-img'), lbStage: $('lb-stage')
};

const state = { traces: [], previews: [], busy: false, activeTag: '', liveTagCounts: new Map(), liveTotalCount: 0, dbrFallbackNotified: false, kept: 0, blanks: 0, flipped: 0, counts: { INSURANCE: 0, LAB: 0, CLINICAL: 0, CONSENT: 0 }, ehr: { name: '—', mrn: '—', memberId: '—', labOrder: '—' }, lbZoom: 1, lbTemp: null, toastTimer: null };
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
const setStatus = (m, e = false) => { ui.status.textContent = m; ui.status.dataset.error = String(e); };
const dl = (blob, name) => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 30000); };

let scene = null;
function initScene(replaceCanvas = false) {
    if (scene) { try { scene.dispose(); } catch { /* ignore */ } scene = null; }
    let canvas = $('scene-canvas');
    if (replaceCanvas && canvas && canvas.parentNode) {
        const fresh = document.createElement('canvas'); fresh.id = canvas.id; fresh.className = canvas.className; canvas.replaceWith(fresh); canvas = fresh;
    }
    try {
        scene = new ClinicalIntakeScene(canvas, {
            onContextLost() { ui.webglLostOverlay.hidden = false; setStatus('3D graphics context was reset. Your local intake packet stays safe — click Restore 3D View.', true); },
            onContextRestored() { ui.webglLostOverlay.hidden = true; toast('3D viewport restored', 'ok'); }
        });
        ui.webglLostOverlay.hidden = true;
    } catch (e) { console.error(e); ui.webglLostOverlay.hidden = false; }
}
initScene();
window.addEventListener('resize', () => scene && scene.resize());
const bridge = new ClinicalDwtBridge({ onTrace(e) { state.traces.unshift(e); renderTrace(); }, onBufferChange() { sync(); } });

function renderTrace() {
    ui.tabTrace.textContent = String(state.traces.length);
    ui.traceBody.replaceChildren();
    state.traces.slice(0, 100).forEach(t => { const tr = document.createElement('tr'); tr.dataset.level = t.level || 'ok'; [t.ts, t.method, t.argsSummary, t.resultSummary, t.durationMs || '—'].forEach(v => { const td = document.createElement('td'); td.textContent = String(v); tr.append(td); }); ui.traceBody.append(tr); });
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
    const c = bridge.getBufferCount(), idx = bridge.getCurrentIndex();
    if (bridge.connected && !state.activeTag && !bridge.activeFilterTag) {
        const snap = bridge.getTagCounts(); state.liveTotalCount = snap.total; state.liveTagCounts = snap.counts;
    }
    ui.tabBuf.textContent = bridge.connected
        ? (bridge.activeFilterTag && state.liveTotalCount > c ? `${c}/${state.liveTotalCount}` : String(c))
        : String(state.previews.length);
    ui.vPos.textContent = c ? `${idx + 1} / ${c}` : '0 / 0';
    const z = bridge.getZoomPercent(); ui.vZoomLevel.textContent = z !== null ? `${z}%` : '—';
    const dis = !bridge.connected || !c || state.busy;
    const setDis = (b, v) => { if (b && b.dataset.busy !== 'true') b.disabled = v; };
    setDis(ui.runBtn, state.busy);
    [ui.vPrev, ui.vNext, ui.vRot180, ui.vCrop, ui.vZoomOut, ui.vZoomIn, ui.manifestBtn].forEach(b => setDis(b, dis));
    setDis(ui.vInspect, bridge.connected ? !c : !state.previews.length);
    ui.scKept.textContent = String(state.kept); ui.scBlanks.textContent = String(state.blanks); ui.scFlipped.textContent = String(state.flipped);
    ui.ehrName.textContent = state.ehr.name; ui.ehrMrn.textContent = state.ehr.mrn; ui.ehrMember.textContent = state.ehr.memberId; ui.ehrLab.textContent = state.ehr.labOrder;
    updateTagChips();
}
function renderGallery() {
    if (bridge.connected) return;
    ui.previewGallery.replaceChildren();
    const list = state.activeTag ? state.previews.filter(p => p.tag === state.activeTag) : state.previews;
    if (!list.length) { ui.previewGallery.innerHTML = '<p class="empty-msg">Click <strong>Process Intake Packet</strong> to start.</p>'; return; }
    list.forEach(p => {
        const card = document.createElement('div'); card.className = 'preview-card';
        const img = document.createElement('img'); img.src = p.url; img.alt = p.title;
        const meta = document.createElement('div'); meta.className = 'preview-card-meta';
        meta.innerHTML = `<strong>${p.title}</strong><span class="preview-tag">${p.tag}</span>`;
        card.append(img, meta); card.addEventListener('click', () => openLb(p.url, p.title));
        ui.previewGallery.append(card);
    });
}
function openLb(url, title) {
    ui.lbTitle.textContent = title; ui.lightbox.hidden = false; document.body.classList.add('lb-open');
    ui.lbImg.onload = () => { state.lbZoom = Math.min(1.4, Math.min((ui.lbStage.clientWidth - 40) / ui.lbImg.naturalWidth, (ui.lbStage.clientHeight - 40) / ui.lbImg.naturalHeight)); ui.lbMeta.textContent = `${ui.lbImg.naturalWidth}×${ui.lbImg.naturalHeight} px`; applyLb(); };
    ui.lbImg.src = url;
}
function applyLb() { ui.lbImg.style.width = `${Math.round((ui.lbImg.naturalWidth || 850) * state.lbZoom)}px`; ui.lbImg.style.height = `${Math.round((ui.lbImg.naturalHeight || 1100) * state.lbZoom)}px`; ui.lbZoomLevel.textContent = `${Math.round(state.lbZoom * 100)}%`; }
function closeLb() { ui.lightbox.hidden = true; document.body.classList.remove('lb-open'); if (state.lbTemp) { URL.revokeObjectURL(state.lbTemp); state.lbTemp = null; } }

ui.generatedCode.textContent = generateCodeSnippet();
ui.connectBtn.addEventListener('click', connect); ui.sideConnectBtn.addEventListener('click', connect);
async function connect() {
    ui.connectBtn.disabled = ui.sideConnectBtn.disabled = true;
    try {
        ui.tabs.forEach(x => x.classList.toggle('is-active', x.dataset.tab === 'viewer'));
        Object.entries(ui.panels).forEach(([k, p]) => { p.hidden = k !== 'viewer'; });
        ui.dwtViewerPreview.hidden = true; ui.dwtViewerHost.hidden = false;
        const info = await bridge.connect(ui.dwtViewerHost);
        ui.serviceChip.classList.add('is-live'); ui.serviceChipLabel.textContent = 'DWT 19.5.2 LIVE';
        ui.serviceDot.classList.add('is-live'); ui.connectBtnLabel.textContent = 'DWT Connected';
        ui.scSub.textContent = 'Live Dynamic Web TWAIN 19.5.2'; ui.scPill.textContent = 'live'; ui.scPill.dataset.tone = 'live';
        ui.scEhrPill.textContent = 'ready'; ui.scEhrPill.dataset.tone = 'live';
        ui.serviceStatusText.textContent = `Connected. ${info.devices.length} scanner(s) · 0 B cloud.`;
        if (info.ocrReady) {
            ui.ocrEngine.replaceChildren(); info.ocrEngines.forEach(e => ui.ocrEngine.add(new Option(e.name, e.name)));
            ui.ocrLanguage.replaceChildren(); (info.ocrEngines[0].languages || []).forEach(l => ui.ocrLanguage.add(new Option(l, l)));
            ui.ocrEngine.disabled = ui.ocrLanguage.disabled = false;
        }
        scene && scene.updateMonitor({ connected: true, ticker: 'DWT connected — zero-cloud intake active (0 B uploaded).' });
        sync();
    } catch (e) { ui.dwtViewerHost.hidden = true; ui.dwtViewerPreview.hidden = false; setStatus(`Connect failed: ${e.message || e}`, true); }
    finally { ui.connectBtn.disabled = ui.sideConnectBtn.disabled = false; }
}

ui.runBtn.addEventListener('click', async () => {
    if (state.busy) return;
    state.busy = true; state.previews = []; state.kept = state.blanks = state.flipped = 0; state.activeTag = ''; state.dbrFallbackNotified = false;
    state.liveTagCounts = new Map(); state.liveTotalCount = 0;
    ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x.dataset.tag === ''));
    setFeedback('');
    state.counts = { INSURANCE: 0, LAB: 0, CLINICAL: 0, CONSENT: 0 };
    state.ehr = { name: '—', mrn: '—', memberId: '—', labOrder: '—' };
    if (bridge.connected) bridge.clearAll();
    scene && scene.clearDesk();
    sync();

    const opts = { glarePct: Number(ui.glareSlider.value), faxPct: Number(ui.faxSlider.value), skewJitter: Number(ui.skewSlider.value), shortEdgeFlip: ui.optFlip.checked };
    try {
        for (let i = 0; i < PATIENT_PACKET.length; i++) {
            const spec = { ...PATIENT_PACKET[i], idx: i + 1 };
            const r = await renderClinicalPage(spec, opts);
            if (scene) await scene.animateFeed(r.canvas, spec.slot === 'card');

            if (bridge.connected) {
                const { index, imageId } = await bridge.loadBlobPage(r.file, r.file.name);
                const li = () => bridge.resolveLiveIndex(imageId, index);
                if (spec.flipped180 && opts.shortEdgeFlip && ui.optFixFlip.checked && li() >= 0) { await bridge.rotate180(li()); state.flipped += 1; }
                if (li() >= 0) await bridge.deskew(li());
                if (spec.slot === 'card' && ui.optCropCard.checked && li() >= 0) await bridge.cropCard(li());
                if (li() >= 0) {
                    const br = await bridge.decodeBarcodes(li());
                    if (br.engine === 'dbr-js' && !state.dbrFallbackNotified) {
                        state.dbrFallbackNotified = true;
                        toast('DWT BarcodeReader fallback active — decoding with DBR JS 11.6.6000', 'info');
                    }
                    if (br.ok) br.results.forEach(b => {
                        if (b.text.includes('MRN-558210') || b.text.includes('MRN:558210')) state.ehr.mrn = 'MRN-558210';
                        if (b.text.includes('MB-9942081')) state.ehr.memberId = 'MB-9942081';
                        if (b.text.includes('ORD-77104')) state.ehr.labOrder = 'ORD-77104';
                    });
                    bridge.tagPage(li(), spec.tag);
                }
                if (bridge.ocrReady && li() >= 0) {
                    const parsed = parseEhrFields(await bridge.recognize(li(), ui.ocrEngine.value, ui.ocrLanguage.value));
                    if (parsed.name) state.ehr.name = parsed.name;
                    if (parsed.mrn) state.ehr.mrn = parsed.mrn;
                    if (parsed.memberId) state.ehr.memberId = parsed.memberId;
                    if (parsed.labOrder) state.ehr.labOrder = parsed.labOrder;
                }
            } else {
                state.previews.push({ title: spec.title, url: r.previewUrl, tag: spec.tag });
                if (spec.flipped180 && opts.shortEdgeFlip && ui.optFixFlip.checked) state.flipped += 1;
                if (spec.tag === 'INSURANCE') { state.ehr.name = PATIENT_GROUND_TRUTH.name; state.ehr.memberId = PATIENT_GROUND_TRUTH.memberId; }
                if (spec.tag === 'LAB') state.ehr.labOrder = PATIENT_GROUND_TRUTH.labOrder;
                if (spec.tag === 'CLINICAL') state.ehr.mrn = PATIENT_GROUND_TRUTH.mrn;
                renderGallery();
            }
            state.kept += 1; state.counts[spec.tag] = (state.counts[spec.tag] || 0) + 1;

            // Optional blank back side
            if (spec.hasBlankBack && ui.optBlank.checked) {
                const blank = await renderClinicalPage({ id: `${spec.id}-blank`, kind: 'blank', slot: 'adf', tag: spec.tag }, opts);
                if (bridge.connected) {
                    const { index: bi } = await bridge.loadBlobPage(blank.file, blank.file.name);
                    if (await bridge.isBlank(bi)) { bridge.removePage(bi); state.blanks += 1; }
                } else { state.blanks += 1; }
            }
            scene && scene.updateMonitor({ ...state.ehr, counts: state.counts, blanks: state.blanks, ticker: `Processed ${spec.title} → ${spec.tag} (0 B uploaded).` });
            sync();
        }
        setStatus(`Intake complete: ${state.kept} page(s) kept, ${state.blanks} blank back(s) dropped, ${state.flipped} flipped card corrected. 0 bytes left this computer.`);
    } catch (e) { setStatus(`Intake stopped: ${e.message || e}`, true); }
    finally { state.busy = false; sync(); }
});

ui.webglRestoreBtn.addEventListener('click', () => { initScene(true); if (scene) scene.updateMonitor({ connected: bridge.connected, ...state.ehr, counts: state.counts, blanks: state.blanks }); toast('3D viewport restored', 'ok'); });
ui.manifestBtn.addEventListener('click', () => {
    if (!bridge.connected || !bridge.getBufferCount()) return;
    runAction(ui.manifestBtn, { busyText: 'Exporting…', doneText: 'Downloaded' }, async () => {
        const indices = Array.from({ length: bridge.getBufferCount() }, (_, i) => i);
        const pdf = await bridge.exportPdfA(indices);
        const digest = await crypto.subtle.digest('SHA-256', await pdf.arrayBuffer());
        const sha256 = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
        dl(pdf, 'patient-intake-pdfa3b.pdf');
        dl(new Blob([JSON.stringify({ workflow: 'clinical-zero-cloud-intake', pages: indices.length, bytes: pdf.size, sha256, ehr: state.ehr, uploadedBytes: 0 }, null, 2)], { type: 'application/json' }), 'intake-manifest-sha256.json');
        const m = `Saved PDF/A-3b (${Math.round(pdf.size / 1024)} KB) + SHA-256 manifest locally.`;
        setFeedback(m, 'ok'); toast(m, 'ok');
    }).catch(e => { const m = `Export failed: ${e.message || e}`; setFeedback(m, 'error'); toast(m, 'error'); });
});

ui.vPrev.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() - 1));
ui.vNext.addEventListener('click', () => bridge.setCurrentIndex(bridge.getCurrentIndex() + 1));
ui.vRot180.addEventListener('click', () => runAction(ui.vRot180, { busyText: 'Flipping…', doneText: 'Flipped' }, () => bridge.rotate180(bridge.getCurrentIndex())).catch(e => toast(`Rotate failed: ${e.message || e}`, 'error')));
ui.vCrop.addEventListener('click', () => runAction(ui.vCrop, { busyText: 'Trimming…', doneText: 'Trimmed' }, () => bridge.cropCard(bridge.getCurrentIndex())).catch(e => toast(`Crop failed: ${e.message || e}`, 'error')));
ui.vZoomOut.addEventListener('click', () => bridge.zoom('out'));
ui.vZoomIn.addEventListener('click', () => bridge.zoom('in'));
ui.vInspect.addEventListener('click', async () => {
    if (bridge.connected && bridge.getBufferCount()) { const b = await bridge.exportPng(bridge.getCurrentIndex()); state.lbTemp = URL.createObjectURL(b); openLb(state.lbTemp, `DWT Page ${bridge.getCurrentIndex() + 1}`); }
    else if (state.previews.length) openLb(state.previews[0].url, state.previews[0].title);
});
ui.tagBar.addEventListener('click', ev => {
    const b = ev.target.closest('[data-tag]'); if (!b || state.busy) return;
    const tag = b.dataset.tag;
    if (bridge.connected) {
        const prev = state.activeTag; state.activeTag = tag;
        const res = bridge.filterByTag(tag);
        if (!res.ok) { state.activeTag = prev; const m = tag ? `No pages tagged "${tag}" in the DWT buffer yet.` : (res.error || 'Could not clear filter.'); setFeedback(m, 'error'); toast(m, 'error'); sync(); return; }
        ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x.dataset.tag === tag));
        const m = tag ? `Filtered to "${tag}" — showing ${res.count} of ${state.liveTotalCount} page(s).` : `Showing all ${res.count} page(s).`;
        setFeedback(m, 'ok'); toast(m, 'ok'); sync();
    } else {
        state.activeTag = tag; ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x === b));
        renderGallery();
        const shown = tag ? state.previews.filter(p => p.tag === tag).length : state.previews.length;
        setFeedback(tag ? `Preview filter "${tag}" — showing ${shown} of ${state.previews.length} page(s).` : (state.previews.length ? `Showing all ${shown} preview page(s).` : ''), shown ? 'ok' : 'info');
    }
});
ui.resetBtn.addEventListener('click', () => { state.previews = []; state.activeTag = ''; state.liveTagCounts = new Map(); state.liveTotalCount = 0; state.kept = state.blanks = state.flipped = 0; state.counts = { INSURANCE: 0, LAB: 0, CLINICAL: 0, CONSENT: 0 }; ui.tagBar.querySelectorAll('.tag-chip').forEach(x => x.classList.toggle('is-active', x.dataset.tag === '')); setFeedback(''); if (bridge.connected) bridge.clearAll(); scene && scene.clearDesk(); renderGallery(); sync(); });
ui.camBtns.forEach(b => b.addEventListener('click', () => { ui.camBtns.forEach(x => x.classList.toggle('is-active', x === b)); scene && scene.setCameraPreset(b.dataset.cam); }));
ui.snapshotBtn.addEventListener('click', () => { if (!scene) return; const a = document.createElement('a'); a.href = scene.captureViewportPng(); a.download = 'clinical-intake-station.png'; a.click(); });
ui.tabs.forEach(t => t.addEventListener('click', () => { ui.tabs.forEach(x => x.classList.toggle('is-active', x === t)); Object.entries(ui.panels).forEach(([k, p]) => { p.hidden = k !== t.dataset.tab; }); if (t.dataset.tab === 'viewer' && bridge.connected) requestAnimationFrame(() => bridge.refreshViewerLayout()); }));
ui.copyCodeBtn.addEventListener('click', () => navigator.clipboard?.writeText(ui.generatedCode.textContent || ''));
ui.lbClose.addEventListener('click', closeLb); ui.lbZoomOut.addEventListener('click', () => { state.lbZoom = Math.max(0.25, state.lbZoom / 1.25); applyLb(); }); ui.lbZoomIn.addEventListener('click', () => { state.lbZoom = Math.min(4, state.lbZoom * 1.25); applyLb(); });
window.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !ui.lightbox.hidden) closeLb(); });
[ui.glareSlider, ui.faxSlider, ui.skewSlider].forEach(el => el.addEventListener('input', () => { ui.glareVal.textContent = `${ui.glareSlider.value}%`; ui.faxVal.textContent = `${ui.faxSlider.value}%`; ui.skewVal.textContent = `±${Number(ui.skewSlider.value).toFixed(1)}°`; }));

sync();
