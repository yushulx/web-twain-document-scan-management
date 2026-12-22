import { SCENARIOS, scenarioById } from './scenarios.js?v=20261222a';

/* ------------------------------------------------------------------ */
/* License                                                             */
/* ------------------------------------------------------------------ */

// Dynamsoft Document Viewer needs a license key. Replace this value with your
// own key for production use. A 30-day trial key can be requested at
// https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform
// The public trial key below is a convenience fallback so the demo runs as-is.
const LICENSE_KEY = 'DLS2eyJoYW5kc2hha2VDb2RlIjoiMjAwMDAxLTE2NDk4Mjk3OTI2MzUiLCJvcmdhbml6YXRpb25JRCI6IjIwMDAwMSIsInNlc3Npb25QYXNzd29yZCI6IndTcGR6Vm05WDJrcEQ5YUoifQ==';
const DDV_VERSION = '5.1.0';
const ENGINE_PATH = `https://cdn.jsdelivr.net/npm/dynamsoft-document-viewer@${DDV_VERSION}/dist/engine`;

/* ------------------------------------------------------------------ */
/* Small DOM helpers                                                   */
/* ------------------------------------------------------------------ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function escapeHtml(v) {
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function attr(v) {
    return escapeHtml(v);
}

function cloneValue(v) {
    return Array.isArray(v) ? v.slice() : v;
}

function sameValue(a, b) {
    if (Array.isArray(a) || Array.isArray(b)) {
        const aa = Array.isArray(a) ? a : [];
        const bb = Array.isArray(b) ? b : [];
        return aa.length === bb.length && aa.every((v, i) => String(v) === String(bb[i]));
    }
    return (a ?? '') === (b ?? '');
}

function safeId(name) {
    return String(name).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function prettifyName(name) {
    return String(name || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[._\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^./, (c) => c.toUpperCase());
}

function toast(message, kind = 'info') {
    const wrap = $('#toasts');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = `pff-toast ${kind === 'error' ? 'is-error' : kind === 'success' ? 'is-success' : ''}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity .2s ease';
        setTimeout(() => el.remove(), 220);
    }, 3600);
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const state = {
    ready: false,
    DDV: null,
    viewer: null,
    doc: null,
    scenario: null,
    scenarioId: 'patient-intake',
    fields: {},
    order: [],
    uidToName: {},
    pageIndexByUid: {},
    values: {},
    initialValues: {},
    computedValues: {},
    applied: {},
    signatures: {},
    sigConfigs: {},
    freeSignatures: [],
    freeCounter: 0,
    touched: new Set(),
    showErrors: false,
    issues: [],
    lastValidation: [],
    busy: false,
    loading: false,
    customFile: null,
    customScenario: null,
    placeMode: false,
    pointerDragged: false,
    awaitSignatureField: null,
    modal: null,
    collapsed: new Set(),
};

/* ------------------------------------------------------------------ */
/* Field metadata helpers                                              */
/* ------------------------------------------------------------------ */

function choices(meta) {
    if (!meta) return [];
    if (meta.type === 'combobox' || meta.type === 'listbox') {
        return (meta.options || []).map((o) => {
            if (o && typeof o === 'object') return { value: String(o.value ?? o.label ?? ''), label: String(o.label ?? o.value ?? '') };
            return { value: String(o), label: String(o) };
        });
    }
    return (meta.options || []).map(String).filter((o) => o !== 'Off').map((o) => ({ value: o, label: o }));
}

function normalizeRaw(meta, raw) {
    if (!meta) return raw ?? '';
    switch (meta.type) {
        case 'checkbox':
            return !(raw === null || raw === undefined || raw === '' || raw === false || String(raw) === 'Off');
        case 'radio':
            return raw && String(raw) !== 'Off' ? String(raw) : '';
        case 'combobox':
            return raw === null || raw === undefined ? '' : String(raw);
        case 'listbox':
            if (meta.multiSelect === false) {
                const single = Array.isArray(raw) ? raw[0] : raw;
                return single === null || single === undefined ? '' : String(single);
            }
            if (Array.isArray(raw)) return raw.map(String);
            return raw ? [String(raw)] : [];
        default:
            return raw === null || raw === undefined ? '' : String(raw);
    }
}

function toRaw(meta, value) {
    if (!meta) return value;
    switch (meta.type) {
        case 'checkbox': {
            if (!value) return 'Off';
            const on = (meta.options || []).map(String).find((o) => o !== 'Off');
            return on || 'Yes';
        }
        case 'radio':
            return value ? String(value) : 'Off';
        case 'combobox':
            return value === '' || value === null || value === undefined ? null : String(value);
        case 'listbox':
            if (meta.multiSelect === false) {
                return value === '' || value === null || value === undefined ? null : String(value);
            }
            return Array.isArray(value) && value.length ? value.map(String) : null;
        default:
            return value === null || value === undefined ? '' : String(value);
    }
}

function fieldConfig(name) {
    return (state.scenario && state.scenario.fields && state.scenario.fields[name]) || {};
}

function fieldLabel(name) {
    const cfg = fieldConfig(name);
    const meta = state.fields[name];
    return cfg.label || (meta && meta.alternateName) || prettifyName(name) || 'Field';
}

function isEmptyValue(meta, value) {
    if (!meta) return true;
    if (meta.type === 'checkbox') return value !== true;
    if (meta.type === 'listbox') {
        if (meta.multiSelect === false) return String(value ?? '').trim() === '';
        return !Array.isArray(value) || value.length === 0;
    }
    if (meta.type === 'radio' || meta.type === 'combobox') return String(value ?? '').trim() === '';
    return String(value ?? '').trim() === '';
}

function isComputedField(name) {
    return fieldConfig(name).computed === true;
}

function isFieldVisible(name) {
    const meta = state.fields[name];
    if (!meta) return false;
    if (meta.type === 'signature' && state.signatures[name]) return false;
    // Fields hidden in the PDF itself (/F Hidden or a hidden widget) stay hidden;
    // the scenario config can only narrow visibility further with visibleWhen.
    if (meta.visible === false) return false;
    const cfg = fieldConfig(name);
    if (typeof cfg.visibleWhen === 'function') return !!cfg.visibleWhen(state.values);
    return true;
}

function isFieldRequired(name) {
    const meta = state.fields[name];
    const cfg = fieldConfig(name);
    if (!meta) return !!cfg.required;
    if (isComputedField(name)) return false;
    if (!isFieldVisible(name)) return false;
    if (typeof cfg.requiredWhen === 'function') return !!cfg.requiredWhen(state.values);
    if (cfg.required !== undefined) return !!cfg.required;
    return !!meta.required;
}

function orderedFieldNames() {
    const out = [];
    const seen = new Set();
    const push = (n) => {
        if (n && !seen.has(n)) {
            seen.add(n);
            out.push(n);
        }
    };
    const sc = state.scenario;
    if (sc) {
        for (const sec of sc.sections || []) {
            if (sec.layout === 'item-grid' && sec.itemGrid) {
                for (let r = 1; r <= sec.itemGrid.rowCount; r++) {
                    for (const col of sec.itemGrid.columns) push(`${sec.itemGrid.prefix}${r}_${col.key}`);
                }
            } else if (sec.layout === 'rows' && sec.rows) {
                for (let r = 1; r <= sec.rows.rowCount; r++) {
                    for (const f of sec.rows.fields) push(`${sec.rows.prefix}${r}_${f.key}`);
                }
            } else if (Array.isArray(sec.fields)) {
                sec.fields.forEach(push);
            }
        }
    }
    for (const n of state.order) push(n);
    return out;
}

/* ------------------------------------------------------------------ */
/* DDV initialisation                                                  */
/* ------------------------------------------------------------------ */

function buildUiConfig() {
    const E = state.DDV.Elements;
    return {
        type: E.Layout,
        flexDirection: 'column',
        className: 'pff-ddv',
        children: [
            {
                type: E.Layout,
                flexDirection: 'row',
                className: 'pff-ddv-toolbar',
                children: [
                    E.Pagination,
                    E.SeparatorLine,
                    E.FitMode,
                    E.Zoom,
                    E.SeparatorLine,
                    E.Pan,
                    E.SeparatorLine,
                    E.Print,
                ],
            },
            {
                type: E.Layout,
                flexDirection: 'row',
                className: 'pff-ddv-body',
                children: [E.MainView],
            },
        ],
    };
}

function setViewerLoading(show, text) {
    const overlay = $('#viewer-loading');
    if (!overlay) return;
    overlay.hidden = !show;
    if (text) $('#viewer-loading-text').textContent = text;
}

function showViewerError(err) {
    const box = $('#viewer-error');
    if (!box) return;
    box.hidden = false;
    $('#viewer-error-text').textContent = String(err && err.message ? err.message : err);
}

async function initDDV() {
    setViewerLoading(true, 'Loading Dynamsoft Document Viewer…');
    $('#viewer-error').hidden = true;
    const DDV = window.Dynamsoft && window.Dynamsoft.DDV;
    if (!DDV || !DDV.Core) throw new Error('Dynamsoft Document Viewer failed to load from the CDN.');
    state.DDV = DDV;
    DDV.Core.license = LICENSE_KEY;
    DDV.Core.engineResourcePath = ENGINE_PATH;
    DDV.use(DDV.AnnotationPlugin);
    DDV.use(DDV.FormPlugin);
    await DDV.Core.init();

    const viewer = new DDV.EditViewer({
        container: 'viewer',
        uiConfig: buildUiConfig(),
    });
    viewer.displayMode = 'single';
    viewer.on('formWidgetClicked', onWidgetClicked);
    viewer.on('click', onViewerClick);
    DDV.formManager.on('formFieldModified', onFieldModified);
    if (DDV.annotationManager && typeof DDV.annotationManager.on === 'function') {
        DDV.annotationManager.on('annotationsDeleted', onAnnotationsDeleted);
    }

    state.viewer = viewer;
    trackViewerPointers();
    state.ready = true;
    setViewerLoading(false);
}

/* ------------------------------------------------------------------ */
/* Document / scenario loading                                         */
/* ------------------------------------------------------------------ */

async function readFields(docUid) {
    for (let i = 0; i < 24; i++) {
        const fields = state.DDV.formManager.getFields(docUid) || [];
        if (fields.length) return fields;
        await sleep(75);
    }
    return state.DDV.formManager.getFields(docUid) || [];
}

function buildCustomScenario(rawFields, doc, fileName) {
    const fields = {};
    const sigConfigs = {};
    const pageGroups = new Map();

    rawFields.forEach((f) => {
        const pageIndex = f.widgets && f.widgets.length ? Math.max(0, doc.pages.indexOf(f.widgets[0].pageUid)) : 0;
        const label = (f.alternateName && String(f.alternateName).trim()) || prettifyName(f.name) || `Field on page ${pageIndex + 1}`;
        if (f.type === 'signature') {
            // A signature field hidden in the PDF should not add a visible card to the panel.
            if (f.visible === false) return;
            sigConfigs[f.name] = {
                label,
                hint: 'Click “Add signature”, then click the signature box on the PDF.',
                required: !!f.required,
                genericField: true,
                fieldName: f.name,
            };
            return;
        }
        fields[f.name] = { label, span: 2 };
        if (!pageGroups.has(pageIndex)) pageGroups.set(pageIndex, []);
        pageGroups.get(pageIndex).push(f.name);
    });

    const pageOrder = Array.from(pageGroups.keys()).sort((a, b) => a - b);
    const sections = pageOrder.map((pi) => ({
        id: `page-${pi}`,
        title: doc.pages.length > 1 ? `Page ${pi + 1}` : 'Form fields',
        layout: 'stack',
        fields: pageGroups.get(pi),
    }));
    const sigKeys = Object.keys(sigConfigs);
    if (sigKeys.length) {
        sections.push({ id: 'signatures', title: 'Signatures', layout: 'stack', fields: [], signatures: sigKeys });
    }
    if (!sections.length) {
        sections.push({ id: 'empty', title: 'Form fields', layout: 'empty', fields: [] });
    }
    sections.push({ id: 'free-signature', title: 'Place a signature', layout: 'signature-free', fields: [] });

    return {
        id: 'custom',
        label: fileName,
        tabLabel: fileName,
        badge: 'Your PDF',
        title: fileName,
        description: rawFields.length
            ? 'Fields discovered from this PDF. Edit them here or directly on the page, and place a signature anywhere.'
            : 'This PDF has no fillable AcroForm fields, but you can still place a visual signature.',
        fields,
        sections,
        signatures: sigConfigs,
        sample: null,
        sampleSignatures: null,
        compute: () => ({}),
        validateExtra: () => [],
        documentIdField: null,
        filenameBase: (fileName || 'document').replace(/\.pdf$/i, '') || 'document',
        isCustom: true,
    };
}

async function openDocumentForScenario(blob, scenarioOrFactory, customName) {
    const DDV = state.DDV;
    const newDoc = DDV.documentManager.createDocument();
    try {
        await newDoc.loadSource(
            {
                fileData: blob,
                convertMode: DDV.EnumConvertMode.CM_AUTO,
                password: '',
                renderOptions: { renderAnnotations: DDV.EnumAnnotationRenderMode.LOAD_ANNOTATIONS },
            },
            0
        );
    } catch (err) {
        try { DDV.documentManager.deleteDocuments([newDoc.uid]); } catch (_) { /* noop */ }
        throw err;
    }

    const oldDoc = state.doc;
    state.viewer.openDocument(newDoc.uid);
    state.doc = newDoc;
    try { state.viewer.fitMode = 'width'; } catch (_) { /* noop */ }
    if (oldDoc) {
        try { DDV.documentManager.deleteDocuments([oldDoc.uid]); } catch (_) { /* noop */ }
    }

    const rawFields = await readFields(newDoc.uid);
    const scenario = scenarioOrFactory
        ? scenarioOrFactory(rawFields, newDoc, customName)
        : buildCustomScenario(rawFields, newDoc, newDoc.name || 'document.pdf');

    initializeScenario(scenario, rawFields, newDoc);
    return scenario;
}

function initializeScenario(scenario, rawFields, doc) {
    state.scenario = scenario;
    state.fields = {};
    state.order = [];
    state.uidToName = {};
    state.pageIndexByUid = {};
    doc.pages.forEach((uid, i) => { state.pageIndexByUid[uid] = i; });

    rawFields.forEach((f) => {
        const pageIndex = f.widgets && f.widgets.length ? Math.max(0, doc.pages.indexOf(f.widgets[0].pageUid)) : 0;
        const ext = f.extendedFieldData || {};
        const multiSelect = f.type === 'listbox'
            ? (typeof ext.multiSelect === 'boolean' ? ext.multiSelect : f.multiSelect !== false)
            : false;
        const meta = {
            name: f.name,
            uid: f.uid,
            type: f.type,
            options: f.options || [],
            value: f.value,
            readonly: !!f.readonly,
            required: !!f.required,
            visible: f.visible !== false && ext.visible !== false,
            multiSelect,
            alternateName: f.alternateName || '',
            widgets: f.widgets || [],
            pageIndex,
        };
        state.fields[f.name] = meta;
        state.order.push(f.name);
        state.uidToName[f.uid] = f.name;
    });

    state.values = {};
    state.initialValues = {};
    state.computedValues = {};
    state.applied = {};
    state.signatures = {};
    state.freeSignatures = [];
    state.sigConfigs = scenario.signatures ? { ...scenario.signatures } : {};
    state.touched = new Set();
    state.showErrors = false;
    state.issues = [];
    state.lastValidation = [];
    state.placeMode = false;
    state.awaitSignatureField = null;
    state.collapsed = new Set();

    for (const name of state.order) {
        const meta = state.fields[name];
        const val = normalizeRaw(meta, meta.value);
        state.values[name] = val;
        state.initialValues[name] = cloneValue(val);
        state.applied[name] = { visible: meta.visible, required: meta.required };
    }

    applyConditionalState();
    recomputeComputed({ writePdf: true, updateDom: false });
    updateDocumentMeta();
    renderTabs();
    renderAssistant();
    refreshAllUI();
    updateActions();

    if (state.scenario.isCustom) {
        $('#btn-fill').hidden = true;
    } else {
        $('#btn-fill').hidden = false;
    }
}

async function loadScenario(sc) {
    if (!state.ready || state.loading) return;
    state.loading = true;
    setViewerLoading(true, `Loading ${sc.label.toLowerCase()}…`);
    updateActions();
    closeExportMenu();
    try {
        const resp = await fetch(sc.pdf, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`Could not load ${sc.pdf} (HTTP ${resp.status}).`);
        const buf = await resp.arrayBuffer();
        const blob = new Blob([buf], { type: 'application/pdf' });
        await openDocumentForScenario(blob, () => sc, null);
        state.scenarioId = sc.id;
        state.customScenario = null;
        renderTabs();
    } catch (err) {
        toast(`Could not open the form: ${err && err.message ? err.message : err}`, 'error');
        if (!state.doc) showViewerError(err);
    } finally {
        state.loading = false;
        setViewerLoading(false);
        updateActions();
    }
}

async function loadScenarioObject(sc) {
    if (!state.ready || state.loading) return;
    state.loading = true;
    setViewerLoading(true, `Loading ${sc.label.toLowerCase()}…`);
    updateActions();
    closeExportMenu();
    try {
        const resp = await fetch(sc.pdf, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`Could not load ${sc.pdf} (HTTP ${resp.status}).`);
        const buf = await resp.arrayBuffer();
        const blob = new Blob([buf], { type: 'application/pdf' });
        await openDocumentForScenario(blob, () => sc, null);
        state.scenarioId = sc.id;
        renderTabs();
    } catch (err) {
        toast(`Could not open the form: ${err && err.message ? err.message : err}`, 'error');
        if (!state.doc) showViewerError(err);
    } finally {
        state.loading = false;
        setViewerLoading(false);
        updateActions();
    }
}

async function loadCustomFromFile(file) {
    if (!state.ready || state.loading) return;
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.type === 'application/x-pdf' || /\.pdf$/i.test(file.name);
    if (!isPdf) {
        toast('Choose a PDF file to open.', 'error');
        return;
    }
    state.loading = true;
    setViewerLoading(true, `Opening ${file.name}…`);
    updateActions();
    closeExportMenu();
    try {
        const buf = await file.arrayBuffer();
        const blob = new Blob([buf], { type: 'application/pdf' });
        state.customFile = { name: file.name, blob };
        const sc = await openDocumentForScenario(
            blob,
            (raw, doc, name) => buildCustomScenario(raw, doc, name || file.name),
            file.name
        );
        state.customScenario = sc;
        state.scenarioId = 'custom';
        renderTabs();
        if (rawFieldCount(sc) === 0) {
            // keep the viewer interactive, export and signature placement still work
        }
    } catch (err) {
        toast(`Could not open ${file.name}: ${err && err.message ? err.message : err}`, 'error');
        if (!state.doc) showViewerError(err);
        state.loading = false;
        setViewerLoading(false);
        updateActions();
        renderTabs();
    } finally {
        state.loading = false;
        setViewerLoading(false);
        updateActions();
        renderTabs();
    }
}

function rawFieldCount(sc) {
    return Object.keys(sc.fields || {}).length + Object.keys(sc.signatures || {}).length;
}

async function switchScenario(id) {
    if (state.loading) return;
    if (id === 'custom') {
        if (!state.customFile) return;
        if (state.scenarioId === 'custom') return;
        if (state.customScenario) {
            await loadScenarioObject(state.customScenario);
        } else {
            await loadCustomFromFile(new File([state.customFile.blob], state.customFile.name, { type: 'application/pdf' }));
        }
        return;
    }
    if (state.scenarioId === id && state.scenario && !state.scenario.isCustom) return;
    const sc = scenarioById(id);
    if (sc) await loadScenario(sc);
}

function closeCustomTab() {
    state.customFile = null;
    state.customScenario = null;
    if (state.scenarioId === 'custom') {
        state.scenarioId = 'patient-intake';
        loadScenario(scenarioById('patient-intake'));
    } else {
        renderTabs();
    }
}

/* ------------------------------------------------------------------ */
/* Tabs and actions                                                    */
/* ------------------------------------------------------------------ */

function renderTabs() {
    const wrap = $('#scenario-tabs');
    if (!wrap) return;
    const openBtn = $('#btn-open-pdf');
    $$('.pff-tab[data-scenario-id]', wrap).forEach((el) => el.remove());
    const frag = document.createDocumentFragment();
    SCENARIOS.forEach((sc) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pff-tab' + (state.scenarioId === sc.id ? ' is-active' : '');
        btn.dataset.scenarioId = sc.id;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', state.scenarioId === sc.id ? 'true' : 'false');
        btn.textContent = sc.tabLabel;
        frag.appendChild(btn);
    });
    if (state.customFile) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pff-tab pff-tab-custom' + (state.scenarioId === 'custom' ? ' is-active' : '');
        btn.dataset.scenarioId = 'custom';
        btn.title = state.customFile.name;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', state.scenarioId === 'custom' ? 'true' : 'false');
        btn.innerHTML = `<span>${escapeHtml(state.customFile.name)}</span><span class="pff-tab-x" data-close-custom title="Close this PDF" aria-label="Close this PDF">&times;</span>`;
        frag.appendChild(btn);
    }
    wrap.insertBefore(frag, openBtn);
}

function updateActions() {
    const hasDoc = !!state.doc && state.ready && !state.loading;
    $('#btn-clear').disabled = !hasDoc;
    $('#btn-export').disabled = !hasDoc || state.busy;
    $('#btn-export-menu').disabled = !hasDoc || state.busy;
    $('#btn-fill').disabled = !hasDoc || !state.scenario || !!state.scenario.isCustom;
    if (!state.busy) $('#btn-export-label').textContent = 'Export PDF';
}

function setExportBusy(busy) {
    $('#btn-export').disabled = busy;
    $('#btn-export-menu').disabled = busy;
    $('#btn-export-label').textContent = busy ? 'Exporting…' : 'Export PDF';
    updateActions();
}

function closeExportMenu() {
    const menu = $('#export-menu');
    const btn = $('#btn-export-menu');
    if (!menu) return;
    menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
}

/* ------------------------------------------------------------------ */
/* Rendering: assistant                                               */
/* ------------------------------------------------------------------ */

function updateDocumentMeta() {
    const sc = state.scenario;
    if (!sc) return;
    $('#doc-badge').textContent = sc.badge || 'PDF form';
    $('#assistant-title').textContent = sc.title || sc.label || 'Form';
    $('#assistant-desc').textContent = sc.description || '';
    document.title = `Free Online PDF Form Filler — ${sc.title || sc.label || 'Fill and sign PDFs'} | Dynamsoft Document Viewer 5.1 Demo`;
}

function renderAssistant() {
    const body = $('#assistant-body');
    const sc = state.scenario;
    if (!body || !sc) return;
    if (!sc.sections || !sc.sections.length) {
        body.innerHTML = '';
        return;
    }
    body.innerHTML = sc.sections.map(renderSection).join('');
    applyConditionalDom();
    updateComputedDom();
    refreshValidationUI();
    updateProgress();
}

function renderSection(sec) {
    const collapsed = state.collapsed.has(sec.id);
    let inner = '';
    if (sec.hint) inner += `<p class="pff-section-hint">${escapeHtml(sec.hint)}</p>`;
    if (sec.layout === 'item-grid') inner += renderItemGrid(sec);
    else if (sec.layout === 'rows') inner += renderRows(sec);
    else if (sec.layout === 'totals') inner += renderTotals(sec);
    else if (sec.layout === 'signature-free') inner += renderFreeSignatures();
    else if (sec.layout === 'empty') inner += renderEmptyState();
    else {
        inner += `<div class="pff-fields ${sec.layout === 'stack' ? 'is-stack' : ''}">${(sec.fields || []).map((n) => renderField(n)).join('')}</div>`;
    }
    if (sec.signatures && sec.signatures.length) {
        inner += sec.signatures.map((k) => renderSignatureCard(k)).join('');
    }
    return `<section class="pff-section${collapsed ? ' is-collapsed' : ''}" data-section-id="${attr(sec.id)}">
        <button type="button" class="pff-section-head" data-section-toggle="${attr(sec.id)}" aria-expanded="${collapsed ? 'false' : 'true'}">
            <span>${escapeHtml(sec.title)}</span>
            <svg class="pff-section-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="pff-section-body">${inner}</div>
    </section>`;
}

function reqMark(name) {
    return `<span class="pff-req" data-req-for="${attr(name)}" aria-hidden="true" hidden>*</span>`;
}

function errorMark(name) {
    return `<p class="pff-field-error" data-error-for="${attr(name)}" hidden></p>`;
}

function renderField(name, opts = {}) {
    const meta = state.fields[name];
    if (!meta) return '';
    const cfg = fieldConfig(name);
    const label = opts.label || fieldLabel(name);
    const spanCls = (opts.span || cfg.span) === 2 ? ' span-2' : '';
    const id = `f_${safeId(name)}`;
    const val = state.values[name];

    if (cfg.computed) {
        return `<div class="pff-field${spanCls}" data-row-field="${attr(name)}">
            <label class="pff-field-label" for="${id}"><span>${escapeHtml(label)}</span></label>
            <div class="pff-readonly-value pff-computed-display" data-computed-for="${attr(name)}">—</div>
            ${errorMark(name)}
        </div>`;
    }

    if (meta.type === 'checkbox') {
        if (cfg.switch) {
            return `<div class="pff-field${spanCls}" data-row-field="${attr(name)}">
                <label class="pff-switch-row">
                    <input type="checkbox" data-field="${attr(name)}" ${val ? 'checked' : ''}>
                    <span class="pff-switch-track" aria-hidden="true"></span>
                    <span class="pff-switch-text">
                        <span class="pff-switch-title">${escapeHtml(label)} ${reqMark(name)}</span>
                        ${cfg.hint ? `<span class="pff-hint">${escapeHtml(cfg.hint)}</span>` : ''}
                    </span>
                </label>
                ${errorMark(name)}
            </div>`;
        }
        return `<div class="pff-field${spanCls}" data-row-field="${attr(name)}">
            <label class="pff-check-row">
                <input type="checkbox" data-field="${attr(name)}" ${val ? 'checked' : ''}>
                <span>${escapeHtml(label)} ${reqMark(name)}${cfg.hint ? `<span class="pff-hint" style="display:block;margin-top:2px">${escapeHtml(cfg.hint)}</span>` : ''}</span>
            </label>
            ${errorMark(name)}
        </div>`;
    }

    let control = '';
    if (meta.type === 'radio') {
        const optsList = choices(meta);
        control = `<div class="pff-chips" role="radiogroup" aria-label="${attr(label)}">${optsList.map((o) => `
            <label class="pff-chip"><input type="radio" name="rg_${safeId(name)}" value="${attr(o.value)}" data-field="${attr(name)}" ${String(val) === o.value ? 'checked' : ''}><span>${escapeHtml(o.label)}</span></label>`).join('')}</div>`;
    } else if (meta.type === 'combobox') {
        const optsList = choices(meta);
        control = `<select class="pff-select" id="${id}" data-field="${attr(name)}">
            <option value="">Select…</option>
            ${optsList.map((o) => `<option value="${attr(o.value)}" ${String(val) === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>`;
    } else if (meta.type === 'listbox' && meta.multiSelect === false) {
        const optsList = choices(meta);
        control = `<select class="pff-select" id="${id}" data-field="${attr(name)}">
            <option value="">Select…</option>
            ${optsList.map((o) => `<option value="${attr(o.value)}" ${String(val) === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>`;
    } else if (meta.type === 'listbox') {
        const optsList = choices(meta);
        const arr = Array.isArray(val) ? val : [];
        if (cfg.widget === 'chips' || optsList.length <= 10) {
            control = `<div class="pff-chips pff-chips--multi" role="group" aria-label="${attr(label)}">${optsList.map((o) => `
                <label class="pff-chip"><input type="checkbox" data-multifield="${attr(name)}" data-option="${attr(o.value)}" ${arr.includes(o.value) ? 'checked' : ''}><span>${escapeHtml(o.label)}</span></label>`).join('')}</div>`;
        } else {
            control = `<select class="pff-select" id="${id}" multiple size="4" data-multifield="${attr(name)}">${optsList.map((o) => `<option value="${attr(o.value)}" ${arr.includes(o.value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>`;
        }
    } else if (cfg.multiline) {
        control = `<textarea class="pff-textarea" id="${id}" data-field="${attr(name)}" rows="${cfg.rows || 3}" placeholder="${attr(cfg.placeholder || '')}">${escapeHtml(val || '')}</textarea>`;
    } else {
        const ro = meta.readonly ? 'readonly aria-readonly="true"' : '';
        const input = `<input class="pff-input" id="${id}" type="text" data-field="${attr(name)}" value="${attr(val || '')}" placeholder="${attr(cfg.placeholder || '')}" ${cfg.inputMode ? `inputmode="${attr(cfg.inputMode)}"` : ''} ${ro} autocomplete="off">`;
        control = cfg.prefix ? `<div class="pff-input-wrap"><span class="pff-prefix" aria-hidden="true">${escapeHtml(cfg.prefix)}</span>${input.replace('class="pff-input"', 'class="pff-input"')}</div>` : input;
        if (meta.readonly && cfg.prefix) {
            // the readonly input is styled via the wrapper's :has rule
        }
    }

    return `<div class="pff-field${spanCls}" data-row-field="${attr(name)}">
        <label class="pff-field-label" for="${id}"><span>${escapeHtml(label)}</span> ${reqMark(name)}</label>
        ${control}
        ${cfg.hint ? `<p class="pff-hint">${escapeHtml(cfg.hint)}</p>` : ''}
        ${errorMark(name)}
    </div>`;
}

function renderCell(name, opts = {}) {
    const meta = state.fields[name];
    if (!meta) return '';
    const cfg = fieldConfig(name);
    const val = state.values[name];
    if (cfg.computed || opts.readonly) {
        return `<div class="pff-grid-cell" data-row-field="${attr(name)}">
            <div class="pff-cell-output" data-computed-for="${attr(name)}">—</div>
            ${errorMark(name)}
        </div>`;
    }
    const label = opts.label || fieldLabel(name);
    const input = `<input class="pff-input" type="text" data-field="${attr(name)}" data-grid-row="${opts.row || ''}" data-grid-col="${opts.col || ''}" value="${attr(val || '')}" placeholder="${attr(opts.placeholder || '')}" aria-label="${attr(label)}" ${opts.inputMode ? `inputmode="${attr(opts.inputMode)}"` : ''} autocomplete="off">`;
    const control = opts.prefix ? `<div class="pff-cell-wrap"><span class="pff-prefix" aria-hidden="true">${escapeHtml(opts.prefix)}</span>${input}</div>` : input;
    return `<div class="pff-grid-cell" data-row-field="${attr(name)}">${control}${errorMark(name)}</div>`;
}

function renderItemGrid(sec) {
    const ig = sec.itemGrid;
    const template = ig.columns.map((c) => c.grid).join(' ');
    const head = `<div class="pff-grid-head" style="grid-template-columns:${attr(template)}">${ig.columns.map((c) => `<span class="${c.align === 'right' ? 'align-right' : ''}">${escapeHtml(c.label)}</span>`).join('')}</div>`;
    let rows = '';
    for (let r = 1; r <= ig.rowCount; r++) {
        const cells = ig.columns.map((c, idx) => {
            const name = `${ig.prefix}${r}_${c.key}`;
            const cfg = fieldConfig(name);
            const placeholder = r === 1 && c.key === 'desc' ? (cfg.placeholder || 'Item or service') : '';
            return renderCell(name, {
                readonly: c.readonly,
                prefix: c.prefix,
                inputMode: c.inputMode,
                label: `Line ${r} ${c.label}`,
                row: r,
                col: idx,
                placeholder,
            });
        }).join('');
        rows += `<div class="pff-grid-row" style="grid-template-columns:${attr(template)}">${cells}</div>`;
    }
    return `<div class="pff-grid-table" data-item-grid>${head}${rows}</div>`;
}

function renderRows(sec) {
    const tpl = sec.rows;
    let html = '<div class="pff-row-list">';
    for (let r = 1; r <= tpl.rowCount; r++) {
        const fieldsHtml = tpl.fields.map((f) => {
            const name = `${tpl.prefix}${r}_${f.key}`;
            const cfg = fieldConfig(name);
            const cleanLabel = (cfg.label || prettifyName(name)).replace(/^Line \d+\s+/i, '');
            const opts = { label: cleanLabel, span: f.span || 1 };
            if (cfg.prefix || f.prefix) opts.optsPrefix = cfg.prefix || f.prefix;
            if (f.type === 'checkbox') {
                const val = state.values[name];
                return `<div class="pff-field${f.span === 2 ? ' span-2' : ''}" data-row-field="${attr(name)}">
                    <label class="pff-check-row">
                        <input type="checkbox" data-field="${attr(name)}" ${val ? 'checked' : ''}>
                        <span>${escapeHtml(cfg.checkboxLabel || cleanLabel)}</span>
                    </label>
                    ${errorMark(name)}
                </div>`;
            }
            return renderField(name, { label: cleanLabel, span: f.span || 1 });
        }).join('');
        html += `<div class="pff-exp-row" data-exp-row="${r}">
            <div class="pff-exp-row-head"><span>Line ${r}</span></div>
            <div class="pff-exp-grid">${fieldsHtml}</div>
        </div>`;
    }
    html += '</div>';
    return html;
}

function renderTotals(sec) {
    let rows = '';
    for (const name of sec.fields || []) {
        const meta = state.fields[name];
        if (!meta) continue;
        const cfg = fieldConfig(name);
        const label = fieldLabel(name);
        if (cfg.computed || meta.readonly) {
            rows += `<div class="pff-total-row${cfg.emphasis ? ' is-emphasis' : ''}" data-row-field="${attr(name)}">
                <span class="pff-total-label">${escapeHtml(label)}</span>
                <span class="pff-total-value" data-computed-for="${attr(name)}">—</span>
            </div>`;
            continue;
        }
        const id = `f_${safeId(name)}`;
        let control = '';
        if (meta.type === 'combobox') {
            const opts = choices(meta);
            control = `<select class="pff-select" id="${id}" data-field="${attr(name)}">
                <option value="">Select…</option>
                ${opts.map((o) => `<option value="${attr(o.value)}" ${String(state.values[name]) === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>`;
        } else {
            const input = `<input class="pff-input" id="${id}" type="text" data-field="${attr(name)}" value="${attr(state.values[name] || '')}" placeholder="${attr(cfg.placeholder || '')}" ${cfg.inputMode ? `inputmode="${attr(cfg.inputMode)}"` : ''} autocomplete="off">`;
            control = cfg.prefix ? `<div class="pff-input-wrap"><span class="pff-prefix" aria-hidden="true">${escapeHtml(cfg.prefix)}</span>${input}</div>` : input;
        }
        rows += `<div class="pff-total-field" data-row-field="${attr(name)}">
            <label class="pff-field-label" for="${id}"><span>${escapeHtml(label)}</span> ${reqMark(name)}</label>
            <div class="pff-total-control">${control}</div>
            ${cfg.hint ? `<p class="pff-hint">${escapeHtml(cfg.hint)}</p>` : ''}
            ${errorMark(name)}
        </div>`;
    }
    return `<div class="pff-totals">${rows}</div>`;
}

function renderSignatureCard(key) {
    const cfg = state.sigConfigs[key];
    if (!cfg) return '';
    const sig = state.signatures[key];
    const statusClass = sig ? 'is-signed' : (cfg.required ? '' : 'is-optional');
    const status = sig ? 'Signed' : (cfg.required ? 'Required' : 'Optional');
    const preview = sig
        ? `<img src="${sig.previewUrl}" alt="${attr(cfg.label)} preview">`
        : 'No signature yet';
    return `<div class="pff-signature${sig ? ' is-signed' : ''}" data-sig-card="${attr(key)}">
        <div class="pff-signature-head">
            <div>
                <div class="pff-signature-label">${escapeHtml(cfg.label || 'Signature')}</div>
                ${cfg.hint ? `<p class="pff-signature-hint">${escapeHtml(cfg.hint)}</p>` : ''}
            </div>
            <span class="pff-sig-status ${statusClass}">${status}</span>
        </div>
        <div class="pff-sig-preview${sig ? ' has-signature' : ''}">${preview}</div>
        <div class="pff-sig-actions">
            <button type="button" class="pff-btn pff-btn-secondary pff-btn-small" data-sig-add="${attr(key)}">${sig ? 'Change signature' : 'Add signature'}</button>
            ${sig ? `<button type="button" class="pff-sig-remove" data-sig-remove="${attr(key)}">Remove</button>` : ''}
        </div>
        <p class="pff-sig-error" data-sig-error="${attr(key)}" hidden></p>
    </div>`;
}

function renderEmptyState() {
    return `<div class="pff-empty-state">
        <strong>No fillable form fields found</strong>
        This PDF does not contain AcroForm fields Dynamsoft Document Viewer can fill.
        Try one of the sample forms, or place a visual signature below.
    </div>`;
}

function renderFreeSignaturesInner() {
    const items = state.freeSignatures
        .map((key) => state.signatures[key])
        .filter(Boolean)
        .map((sig) => `<div class="pff-free-item">
            <img src="${sig.previewUrl}" alt="Placed signature">
            <button type="button" class="pff-sig-remove" data-free-remove="${attr(sig.key)}">Remove</button>
        </div>`).join('');
    return `${items ? `<div class="pff-free-list">${items}</div>` : ''}
        <button type="button" class="pff-btn pff-btn-secondary pff-btn-small" data-place-sig>${state.freeSignatures.length ? 'Place another signature' : 'Place signature'}</button>`;
}

function renderFreeSignatures() {
    return `<div data-free-wrap>${renderFreeSignaturesInner()}</div>`;
}

/* ------------------------------------------------------------------ */
/* DOM updates without re-rendering inputs                             */
/* ------------------------------------------------------------------ */

function applyConditionalDom() {
    const body = $('#assistant-body');
    if (!body) return;
    $$('[data-row-field]', body).forEach((row) => {
        const name = row.dataset.rowField;
        const visible = isFieldVisible(name);
        row.hidden = !visible;
    });
    $$('[data-req-for]', body).forEach((el) => {
        const name = el.dataset.reqFor;
        el.hidden = !isFieldRequired(name);
    });
    $$('[data-field], [data-multifield]', body).forEach((el) => {
        const name = el.dataset.field || el.dataset.multifield;
        el.required = isFieldRequired(name);
    });
}

function formatComputed(name, value) {
    const cfg = fieldConfig(name);
    const v = value === null || value === undefined || value === '' ? '' : String(value);
    if (!v) return '—';
    if (cfg.prefix === '$') {
        const n = Number(v.replace(/,/g, ''));
        if (Number.isFinite(n)) {
            return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        return '$' + v;
    }
    return cfg.prefix ? cfg.prefix + v : v;
}

function updateComputedDom() {
    const body = $('#assistant-body');
    if (!body) return;
    $$('[data-computed-for]', body).forEach((el) => {
        const name = el.dataset.computedFor;
        el.textContent = formatComputed(name, state.values[name]);
    });
}

function syncControlsFromState() {
    const body = $('#assistant-body');
    if (!body) return;
    $$('[data-field]', body).forEach((el) => {
        const name = el.dataset.field;
        const meta = state.fields[name];
        if (!meta) return;
        const val = state.values[name];
        if (meta.type === 'checkbox') {
            const b = !!val;
            if (el.checked !== b) el.checked = b;
        } else if (meta.type === 'radio') {
            const b = String(val) === el.value;
            if (el.checked !== b) el.checked = b;
        } else if (meta.type === 'listbox') {
            const selected = meta.multiSelect === false ? [String(val ?? '')] : (Array.isArray(val) ? val : []);
            Array.from(el.options || []).forEach((opt) => {
                const should = selected.includes(opt.value);
                if (opt.selected !== should) opt.selected = should;
            });
        } else {
            const s = val === null || val === undefined ? '' : String(val);
            if (el.value !== s) el.value = s;
        }
    });
    $$('[data-multifield]', body).forEach((el) => {
        const name = el.dataset.multifield;
        const arr = Array.isArray(state.values[name]) ? state.values[name] : [];
        if (el.tagName === 'SELECT') {
            Array.from(el.options || []).forEach((opt) => {
                const should = arr.includes(opt.value);
                if (opt.selected !== should) opt.selected = should;
            });
            return;
        }
        const should = arr.includes(el.dataset.option);
        if (el.checked !== should) el.checked = should;
    });
}

function refreshSignatureCard(key) {
    const body = $('#assistant-body');
    if (!body) return;
    const cards = $$('[data-sig-card]', body);
    const target = cards.find((el) => el.dataset.sigCard === key);
    if (!target) return;
    target.outerHTML = renderSignatureCard(key);
}

function refreshFreeWrap() {
    const wrap = $('#assistant-body [data-free-wrap]');
    if (!wrap) return;
    wrap.innerHTML = renderFreeSignaturesInner();
}

function updateProgress() {
    const sc = state.scenario;
    if (!sc) return;
    const fieldNames = orderedFieldNames().filter((name) => {
        const meta = state.fields[name];
        if (!meta || meta.type === 'signature') return false;
        const cfg = fieldConfig(name);
        return !cfg.computed && isFieldVisible(name);
    });
    const requiredFields = fieldNames.filter((n) => isFieldRequired(n));
    const reqSigs = Object.entries(state.sigConfigs).filter(([, cfg]) => cfg.required);

    let done = 0;
    let total = 0;
    let text = '';
    let countText = '';
    if (requiredFields.length + reqSigs.length > 0) {
        total = requiredFields.length + reqSigs.length;
        done = requiredFields.filter((n) => !isEmptyValue(state.fields[n], state.values[n])).length;
        done += reqSigs.filter(([key]) => !!state.signatures[key]).length;
        text = `${done} of ${total} required fields completed`;
        countText = `${done} / ${total} required`;
    } else {
        total = fieldNames.length;
        done = fieldNames.filter((n) => !isEmptyValue(state.fields[n], state.values[n])).length;
        if (total) {
            text = `${done} of ${total} fields filled`;
            countText = `${done} / ${total} fields`;
        } else {
            text = 'No fillable fields in this PDF';
            countText = '—';
        }
    }
    const pct = total ? Math.round((done / total) * 100) : 0;
    const fill = $('#progress-fill');
    const bar = $('#progress-bar');
    if (fill) fill.style.width = `${pct}%`;
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    const countEl = $('#progress-count');
    if (countEl) countEl.textContent = countText;
    const textEl = $('#progress-text');
    if (textEl) textEl.textContent = text;
    const chip = $('#progress-issues');
    if (chip) {
        const issues = state.showErrors ? state.lastValidation : [];
        if (issues.length) {
            chip.hidden = false;
            chip.textContent = `${issues.length} to fix`;
        } else {
            chip.hidden = true;
        }
    }
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function validateAll() {
    const issues = [];
    const seen = new Set();
    const add = (issue) => {
        const key = issue.kind === 'signature' ? `sig:${issue.key}` : `f:${issue.field}`;
        if (seen.has(key)) return;
        seen.add(key);
        issues.push(issue);
    };

    for (const name of orderedFieldNames()) {
        const meta = state.fields[name];
        if (!meta || meta.type === 'signature') continue;
        const cfg = fieldConfig(name);
        if (cfg.computed) continue;
        if (!isFieldVisible(name)) continue;
        const val = state.values[name];
        if (isFieldRequired(name) && isEmptyValue(meta, val)) {
            add({
                kind: 'field',
                field: name,
                message: cfg.requiredMessage || `${fieldConfig(name).label || fieldLabel(name)} is required.`,
            });
            continue;
        }
        if (!isEmptyValue(meta, val) && typeof cfg.validate === 'function') {
            const msg = cfg.validate(val, state.values, meta);
            if (msg) add({ kind: 'field', field: name, message: msg });
        }
    }

    if (state.scenario && typeof state.scenario.validateExtra === 'function') {
        const extra = state.scenario.validateExtra(state.values, state.signatures) || [];
        for (const ex of extra) add({ kind: 'field', field: ex.field, message: ex.message });
    }

    for (const [key, cfg] of Object.entries(state.sigConfigs)) {
        if (!cfg.required) continue;
        if (!state.signatures[key]) {
            add({ kind: 'signature', key, message: `${cfg.label || 'Signature'} is required.` });
        }
    }
    return issues;
}

function refreshValidationUI() {
    const body = $('#assistant-body');
    if (!body) return;
    const issues = state.lastValidation;
    const errorByField = {};
    const errorBySig = {};
    for (const issue of issues) {
        if (issue.kind === 'field') errorByField[issue.field] = issue.message;
        else if (issue.kind === 'signature') errorBySig[issue.key] = issue.message;
    }
    const showAll = state.showErrors;

    $$('[data-error-for]', body).forEach((el) => {
        const name = el.dataset.errorFor;
        const visible = showAll || state.touched.has(name);
        const msg = visible ? errorByField[name] : '';
        if (msg) {
            el.textContent = msg;
            el.hidden = false;
        } else {
            el.textContent = '';
            el.hidden = true;
        }
    });
    $$('[data-row-field]', body).forEach((row) => {
        const name = row.dataset.rowField;
        const visible = showAll || state.touched.has(name);
        row.classList.toggle('has-error', !!(visible && errorByField[name]));
    });
    $$('[data-sig-card]', body).forEach((card) => {
        const key = card.dataset.sigCard;
        const errEl = $('[data-sig-error]', card);
        const msg = showAll ? errorBySig[key] : '';
        card.classList.toggle('has-error', !!msg);
        if (errEl) {
            errEl.textContent = msg || '';
            errEl.hidden = !msg;
        }
    });

    const panel = $('#issues-panel');
    const list = $('#issues-list');
    if (showAll && issues.length) {
        panel.hidden = false;
        $('#issues-title').textContent = `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'} to fix before exporting`;
        list.innerHTML = issues.map((it, i) => `<li><button type="button" data-issue-index="${i}">${escapeHtml(it.message)}</button></li>`).join('');
    } else {
        panel.hidden = true;
        list.innerHTML = '';
    }
    updateProgress();
}

function refreshAllUI() {
    const body = $('#assistant-body');
    if (body) {
        applyConditionalDom();
        updateComputedDom();
        syncControlsFromState();
    }
    refreshValidationUI();
    updateProgress();
}

/* ------------------------------------------------------------------ */
/* Value changes                                                       */
/* ------------------------------------------------------------------ */

function trySetProps(uid, props) {
    try {
        return state.DDV.formManager.setFieldProps(uid, props);
    } catch (err) {
        console.warn('[pdf-form-filler] setFieldProps failed', props, err);
        return false;
    }
}

function writeFieldValue(meta, value) {
    if (!meta || meta.type === 'signature') return;
    trySetProps(meta.uid, { value: toRaw(meta, value) });
}

function applyConditionalState() {
    for (const name of state.order) {
        const meta = state.fields[name];
        if (!meta) continue;
        const vis = isFieldVisible(name);
        const req = isFieldRequired(name);
        const applied = state.applied[name] || (state.applied[name] = { visible: meta.visible, required: meta.required });
        if (applied.visible !== vis) {
            applied.visible = vis;
            trySetProps(meta.uid, { visible: vis });
        }
        if (applied.required !== req) {
            applied.required = req;
            trySetProps(meta.uid, { required: req });
        }
    }
}

function recomputeComputed({ writePdf = true, updateDom = true } = {}) {
    const sc = state.scenario;
    if (!sc || typeof sc.compute !== 'function') return;
    const result = sc.compute(state.values, state.fields) || {};
    state.computedValues = result;
    for (const [name, value] of Object.entries(result)) {
        const next = value === null || value === undefined ? '' : String(value);
        state.values[name] = next;
        if (writePdf && state.fields[name]) writeFieldValue(state.fields[name], next);
        if (updateDom) {
            const body = $('#assistant-body');
            if (body) {
                $$(`[data-computed-for="${name.replace(/"/g, '\\"')}"]`, body).forEach((el) => {
                    el.textContent = formatComputed(name, next);
                });
            }
        }
    }
}

function handleValueChanged({ source = 'panel', field = null } = {}) {
    applyConditionalState();
    recomputeComputed({ writePdf: true, updateDom: true });
    applyConditionalDom();
    if (source === 'pdf') syncControlsFromState();
    if (state.showErrors) {
        state.lastValidation = validateAll();
        refreshValidationUI();
    } else {
        updateProgress();
    }
}

function onFieldModified(event) {
    if (!event || !state.doc) return;
    const name = state.uidToName[event.fieldUid];
    if (!name) return;
    const meta = state.fields[name];
    if (!meta) return;
    const newVal = normalizeRaw(meta, event.newFieldProps ? event.newFieldProps.value : null);
    if (sameValue(state.values[name], newVal)) return;
    if (state.fields[name].type === 'signature') return;
    state.values[name] = newVal;
    state.touched.add(name);
    syncControlsFromState();
    handleValueChanged({ source: 'pdf', field: name });
}

function updateValueFromControl(name, value) {
    const meta = state.fields[name];
    if (!meta) return;
    if (sameValue(state.values[name], value)) return;
    state.values[name] = cloneValue(value);
    state.touched.add(name);
    writeFieldValue(meta, value);
    handleValueChanged({ source: 'panel', field: name });
}

function handleControlInteraction(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('input[type="radio"]') && !target.checked && event.type === 'change') return;

    const multiName = target.dataset.multifield;
    if (multiName) {
        const meta = state.fields[multiName];
        if (!meta) return;
        if (target.tagName === 'SELECT') {
            const selected = Array.from(target.selectedOptions || []).map((o) => o.value);
            updateValueFromControl(multiName, selected);
            return;
        }
        if (target.type !== 'checkbox') return;
        const group = $$(`[data-multifield="${CSS.escape ? CSS.escape(multiName) : multiName}"]`, $('#assistant-body'))
            .filter((el) => el.tagName !== 'SELECT');
        const opts = choices(meta).map((o) => o.value);
        const selected = opts.filter((v) => group.some((box) => box.dataset.option === v && box.checked));
        updateValueFromControl(multiName, selected);
        return;
    }

    const name = target.dataset.field;
    if (!name) return;
    const meta = state.fields[name];
    if (!meta) return;
    if (meta.readonly) return;
    const cfg = fieldConfig(name);
    let value;
    switch (meta.type) {
        case 'checkbox':
            value = target.checked;
            break;
        case 'radio':
            if (!target.checked) return;
            value = target.value;
            break;
        case 'combobox':
            value = target.value;
            break;
        case 'listbox':
            if (meta.multiSelect === false) {
                value = target.value;
                break;
            }
            return;
        default:
            if (cfg.multiline) value = target.value;
            else value = target.value;
    }
    updateValueFromControl(name, value);
}

/* ------------------------------------------------------------------ */
/* Signature modal                                                     */
/* ------------------------------------------------------------------ */

const SIG_FONT_STACKS = {
    script: '150px "Segoe Script", "Brush Script MT", "Snell Roundhand", "Apple Chancery", cursive',
    serif: '150px Georgia, "Times New Roman", serif',
    sans: '140px "Segoe UI", Arial, sans-serif',
};

const padState = {
    canvas: null,
    ctx: null,
    strokes: [],
    current: null,
    drawing: false,
    ink: '#12243a',
    width: 5.4,
    tab: 'draw',
    font: 'script',
};

function resizePadCanvas() {
    if (!padState.canvas) return;
    padState.canvas.width = 1040;
    padState.canvas.height = 360;
    padState.ctx = padState.canvas.getContext('2d');
    redrawPad();
}

function redrawPad() {
    const c = padState.canvas;
    if (!c || !padState.ctx) return;
    const ctx = padState.ctx;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = padState.ink;
    ctx.fillStyle = padState.ink;
    ctx.lineWidth = padState.width;
    const drawStroke = (stroke) => {
        const pts = stroke.points;
        if (!pts.length) return;
        if (pts.length === 1) {
            ctx.beginPath();
            ctx.arc(pts[0].x, pts[0].y, padState.width / 2, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) / 2;
            const my = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
    };
    padState.strokes.forEach(drawStroke);
    if (padState.current) drawStroke(padState.current);
}

function trimCanvas(source, padding = 16) {
    const w = source.width;
    const h = source.height;
    const ctx = source.getContext('2d');
    const data = ctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let x = 0; x < w; x++) {
            if (data[row + x * 4 + 3] > 8) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) return null;
    const x0 = Math.max(0, minX - padding);
    const y0 = Math.max(0, minY - padding);
    const x1 = Math.min(w, maxX + 1 + padding);
    const y1 = Math.min(h, maxY + 1 + padding);
    const out = document.createElement('canvas');
    out.width = Math.max(1, x1 - x0);
    out.height = Math.max(1, y1 - y0);
    out.getContext('2d').drawImage(source, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
}

function canvasToBlob(canvas) {
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

function renderTypedCanvas(text, fontKey, ink = '#12243a') {
    const c = document.createElement('canvas');
    c.width = 1040;
    c.height = 300;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const clean = String(text || '').trim();
    if (!clean) return c;
    const stack = SIG_FONT_STACKS[fontKey] || SIG_FONT_STACKS.script;
    let size = parseInt(stack, 10) || 150;
    const family = stack.replace(/^\d+px\s*/, '');
    let font = `italic ${size}px ${family}`;
    ctx.font = font;
    let width = ctx.measureText(clean).width;
    const maxW = c.width - 120;
    if (width > maxW) {
        size = Math.max(32, Math.floor(size * (maxW / width)));
        font = `italic ${size}px ${family}`;
        ctx.font = font;
        width = ctx.measureText(clean).width;
    }
    ctx.fillStyle = ink;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(clean, Math.max(20, (c.width - width) / 2), c.height / 2);
    return c;
}

async function createTypedSignaturePng(name, fontKey = 'script', ink = '#12243a') {
    const canvas = renderTypedCanvas(name, fontKey, ink);
    const trimmed = trimCanvas(canvas, 18);
    if (!trimmed) throw new Error('Signature is empty.');
    const blob = await canvasToBlob(trimmed);
    return { blob, previewUrl: trimmed.toDataURL('image/png'), width: trimmed.width, height: trimmed.height };
}

function fitInside(anchorRect, aspect) {
    let w = anchorRect.width;
    let h = w / aspect;
    if (h > anchorRect.height) {
        h = anchorRect.height;
        w = h * aspect;
    }
    const x = anchorRect.x + (anchorRect.width - w) / 2;
    const y = anchorRect.y + (anchorRect.height - h) / 2;
    return { x, y, width: w, height: h };
}

function anchorFromConfig(cfg) {
    if (!cfg || cfg.x === undefined || !state.doc) return null;
    const pageUid = state.doc.pages[cfg.pageIndex] || state.doc.pages[0];
    if (!pageUid) return null;
    return { pageUid, x: cfg.x, y: cfg.y, width: cfg.width, height: cfg.height };
}

function getSignerName(cfg) {
    if (cfg && cfg.nameField && state.values[cfg.nameField]) return String(state.values[cfg.nameField]).trim();
    return '';
}

function updateModalApplyState() {
    const btn = $('#sig-apply');
    if (!btn) return;
    if (!state.modal) return;
    if (padState.tab === 'draw') {
        btn.disabled = padState.strokes.length === 0;
    } else {
        btn.disabled = !$('#sig-type-input').value.trim();
    }
}

function renderTypePreview() {
    const input = $('#sig-type-input');
    const canvas = $('#sig-type-canvas');
    if (!canvas) return;
    canvas.width = 1040;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const text = input.value.trim();
    if (!text) return;
    const stack = SIG_FONT_STACKS[padState.font] || SIG_FONT_STACKS.script;
    let size = parseInt(stack, 10) || 150;
    const family = stack.replace(/^\d+px\s*/, '');
    let font = `italic ${size}px ${family}`;
    ctx.font = font;
    let width = ctx.measureText(text).width;
    const maxW = canvas.width - 140;
    if (width > maxW) {
        size = Math.max(34, Math.floor(size * (maxW / width)));
        font = `italic ${size}px ${family}`;
        ctx.font = font;
        width = ctx.measureText(text).width;
    }
    ctx.fillStyle = padState.ink;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, Math.max(20, (canvas.width - width) / 2), canvas.height / 2);
}

function setSigTab(tab) {
    padState.tab = tab;
    $$('.pff-sig-tab').forEach((b) => {
        const active = b.dataset.sigTab === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('#sig-pane-draw').hidden = tab !== 'draw';
    $('#sig-pane-type').hidden = tab !== 'type';
    if (tab === 'type') renderTypePreview();
    updateModalApplyState();
}

function openSignatureModal(key, opts = {}) {
    const cfg = state.sigConfigs[key];
    if (!cfg) return;
    let anchor = opts.anchor || null;
    if (!anchor && cfg.x !== undefined) anchor = anchorFromConfig(cfg);
    if (!anchor && state.signatures[key]) {
        const a = state.signatures[key].anchorOriginal || state.signatures[key].anchor;
        anchor = { pageUid: a.pageUid, x: a.x, y: a.y, width: a.width, height: a.height };
    }
    if (!anchor) {
        toast('Click the signature box on the PDF first, then sign.', 'info');
        return;
    }
    const label = cfg.label || 'Signature';
    state.modal = {
        key,
        cfg,
        anchor,
        fromField: !!opts.fromField || !!cfg.genericField,
        free: !!opts.free,
        pageIndex: state.pageIndexByUid[anchor.pageUid] ?? cfg.pageIndex ?? 0,
    };
    // reset pad
    padState.strokes = [];
    padState.current = null;
    padState.drawing = false;
    padState.ink = '#12243a';
    padState.font = 'script';
    padState.tab = 'draw';
    $$('.pff-ink').forEach((b) => b.classList.toggle('is-active', b.dataset.ink === padState.ink));
    const wrap = $('.pff-pad-wrap');
    wrap.classList.remove('has-ink');
    const pad = $('#sig-pad');
    padState.canvas = pad;
    resizePadCanvas();
    $('#sig-undo').disabled = true;
    $('#sig-clear').disabled = true;
    const typeInput = $('#sig-type-input');
    typeInput.value = opts.free ? '' : getSignerName(cfg);
    $$('input[name="sig-font"]').forEach((r) => { r.checked = r.value === 'script'; });
    $('#sig-modal-eyebrow').textContent = cfg.required ? 'Required signature' : 'Signature';
    $('#sig-modal-title').textContent = label;
    setSigTab('draw');
    fitModalCard();
    const modal = $('#sig-modal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
        const firstTab = $('.pff-sig-tab.is-active');
        if (firstTab) firstTab.focus({ preventScroll: true });
    }, 20);
}

function fitModalCard() {
    // kept for future layout tweaks; the card is responsive by CSS
}

function closeSignatureModal() {
    const modal = $('#sig-modal');
    if (modal) modal.hidden = true;
    document.body.style.overflow = '';
    state.modal = null;
    padState.drawing = false;
    padState.current = null;
}

function padPointFromEvent(e) {
    const c = padState.canvas;
    const rect = c.getBoundingClientRect();
    return {
        x: (e.clientX - rect.left) * (c.width / rect.width),
        y: (e.clientY - rect.top) * (c.height / rect.height),
    };
}

function bindPadEvents() {
    const pad = $('#sig-pad');
    pad.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        pad.setPointerCapture && pad.setPointerCapture(e.pointerId);
        padState.drawing = true;
        const pt = padPointFromEvent(e);
        padState.current = { points: [pt] };
        padState.strokes.push(padState.current);
        $('.pff-pad-wrap').classList.add('has-ink');
        $('#sig-undo').disabled = false;
        $('#sig-clear').disabled = false;
        redrawPad();
        updateModalApplyState();
    });
    pad.addEventListener('pointermove', (e) => {
        if (!padState.drawing || !padState.current) return;
        e.preventDefault();
        const pt = padPointFromEvent(e);
        const last = padState.current.points[padState.current.points.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return;
        padState.current.points.push(pt);
        redrawPad();
    });
    const end = (e) => {
        if (!padState.drawing) return;
        padState.drawing = false;
        padState.current = null;
        updateModalApplyState();
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    pad.addEventListener('pointerleave', end);
}

async function applySignatureFromModal() {
    if (!state.modal) return;
    const ctx = state.modal;
    let trimmed = null;
    if (padState.tab === 'draw') {
        if (!padState.strokes.length) return;
        trimmed = trimCanvas(padState.canvas, 16);
    } else {
        const text = $('#sig-type-input').value.trim();
        if (!text) return;
        trimmed = trimCanvas(renderTypedCanvas(text, padState.font, padState.ink), 18);
    }
    if (!trimmed) return;
    const previewUrl = trimmed.toDataURL('image/png');
    const blob = await canvasToBlob(trimmed);
    const png = { blob, previewUrl, width: trimmed.width, height: trimmed.height };
    closeSignatureModal();
    try {
        await commitSignature(ctx.key, ctx, png);
        toast(ctx.free ? 'Signature placed on the page.' : 'Signature added.', 'success');
    } catch (err) {
        console.error(err);
        toast(`Could not place the signature: ${err && err.message ? err.message : err}`, 'error');
    }
}

async function commitSignature(key, ctx, png, opts = {}) {
    const cfg = ctx.cfg || state.sigConfigs[key] || {};
    const anchor = ctx.anchor;
    if (!anchor || !anchor.pageUid) throw new Error('Missing signature position.');
    const DDV = state.DDV;
    const existing = state.signatures[key];
    if (existing && existing.annotationUid) {
        try { DDV.annotationManager.deleteAnnotations([existing.annotationUid]); } catch (_) { /* noop */ }
    }
    const aspect = png.width / png.height;
    const rect = fitInside(anchor, aspect);
    const stamp = await DDV.annotationManager.createAnnotation(anchor.pageUid, 'stamp', {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        stamp: png.blob,
        opacity: 1,
    });
    if (ctx.fromField && cfg.fieldName && state.fields[cfg.fieldName]) {
        trySetProps(state.fields[cfg.fieldName].uid, { visible: false });
        if (state.applied[cfg.fieldName]) state.applied[cfg.fieldName].visible = false;
    }
    const annUid = stamp && stamp.uid ? stamp.uid : '';
    state.signatures[key] = {
        key,
        annotationUid: annUid,
        blob: png.blob,
        previewUrl: png.previewUrl,
        anchor: { ...anchor, x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        anchorOriginal: { ...anchor },
        pageIndex: state.pageIndexByUid[anchor.pageUid] ?? cfg.pageIndex ?? 0,
        label: cfg.label || 'Signature',
        hideField: !!ctx.fromField,
        free: !!ctx.free,
    };
    if (ctx.free) {
        if (!state.freeSignatures.includes(key)) state.freeSignatures.push(key);
        state.sigConfigs[key] = state.sigConfigs[key] || cfg;
        refreshFreeWrap();
    } else if (cfg.genericField && cfg.fieldName === key) {
        refreshSignatureCard(key);
    } else {
        refreshSignatureCard(key);
    }
    if (opts.focus !== false) {
        const pi = state.pageIndexByUid[anchor.pageUid];
        if (pi !== undefined && pi >= 0) {
            try { state.viewer.goToPage(pi); } catch (_) { /* noop */ }
        }
    }
    if (state.showErrors) {
        state.lastValidation = validateAll();
        refreshValidationUI();
    } else {
        updateProgress();
    }
}

function forgetSignature(key) {
    const sig = state.signatures[key];
    if (!sig) return false;
    const cfg = state.sigConfigs[key];
    if (sig.hideField && cfg && cfg.fieldName && state.fields[cfg.fieldName]) {
        trySetProps(state.fields[cfg.fieldName].uid, { visible: true });
        if (state.applied[cfg.fieldName]) state.applied[cfg.fieldName].visible = true;
    }
    delete state.signatures[key];
    if (sig.free) {
        state.freeSignatures = state.freeSignatures.filter((k) => k !== key);
        delete state.sigConfigs[key];
        refreshFreeWrap();
    } else {
        refreshSignatureCard(key);
    }
    return true;
}

function refreshAfterSignatureChange() {
    if (state.showErrors) {
        state.lastValidation = validateAll();
        refreshValidationUI();
    } else {
        updateProgress();
    }
}

function removeSignature(key) {
    const sig = state.signatures[key];
    if (!sig) return;
    try {
        if (sig.annotationUid) state.DDV.annotationManager.deleteAnnotations([sig.annotationUid]);
    } catch (err) {
        console.warn('[pdf-form-filler] deleteAnnotations failed', err);
    }
    if (forgetSignature(key)) refreshAfterSignatureChange();
}

// A stamp deleted from the viewer (select + Delete key) must also clear the app state,
// otherwise the panel still shows it as signed and the signature slot cannot be re-signed.
function onAnnotationsDeleted(event) {
    const uids = (event && event.annotationUids) || [];
    if (!uids.length) return;
    let changed = false;
    for (const uid of uids) {
        for (const key of Object.keys(state.signatures)) {
            const sig = state.signatures[key];
            if (sig && sig.annotationUid === uid && forgetSignature(key)) changed = true;
        }
    }
    if (changed) refreshAfterSignatureChange();
}

function handleSignatureAddClick(key) {
    const cfg = state.sigConfigs[key];
    if (!cfg) return;
    if (cfg.genericField) {
        const existing = state.signatures[key];
        if (existing) {
            openSignatureModal(key, { fromField: true });
            return;
        }
        const meta = state.fields[cfg.fieldName];
        if (meta) {
            try { state.viewer.goToField(meta.uid); } catch (_) { /* noop */ }
        }
        state.awaitSignatureField = key;
        toast('Click the signature box on the PDF to sign.', 'info');
        return;
    }
    openSignatureModal(key, {});
}

function onWidgetClicked(event) {
    if (!event || !state.scenario) return;
    const name = state.uidToName[event.fieldUid];
    const meta = state.fields[name];
    if (state.placeMode) {
        // Clicks on a form widget do not emit the viewer click event; place the signature here instead.
        const widget = meta && (meta.widgets.find((w) => w.uid === event.widgetUid) || meta.widgets[0]);
        const style = event.style || {};
        if (widget && style.width !== undefined && style.height !== undefined) {
            placeFreeSignatureAt(
                widget.pageUid,
                (Number(style.x) || 0) + (Number(style.width) || 0) / 2,
                (Number(style.y) || 0) + (Number(style.height) || 0) / 2
            );
        }
        return;
    }
    if (!meta) return;
    if (name === state.awaitSignatureField) state.awaitSignatureField = null;
    if (meta.type !== 'signature') {
        // PDF -> panel navigation: bring the matching panel row into view.
        highlightPanelRow(name);
        return;
    }
    const cfg = state.sigConfigs[name];
    if (!cfg) return;
    const widget = meta.widgets.find((w) => w.uid === event.widgetUid) || meta.widgets[0];
    const pageUid = widget ? widget.pageUid : null;
    if (!pageUid) return;
    const style = event.style || {};
    const anchor = {
        pageUid,
        x: Number(style.x) || 0,
        y: Number(style.y) || 0,
        width: Number(style.width) || 160,
        height: Number(style.height) || 44,
    };
    openSignatureModal(name, { anchor, fromField: true });
}

// Scroll only the assistant's section list. Element.scrollIntoView() also scrolls the
// document, which makes the whole page jump when a PDF field is clicked.
function scrollPanelTo(el, { center = true, behavior = 'smooth' } = {}) {
    const scroller = $('#assistant-body');
    if (!scroller || !el || !scroller.contains(el)) return;
    const sr = scroller.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    let top = scroller.scrollTop;
    if (center) {
        top += er.top - sr.top - Math.max(0, (sr.height - er.height) / 2);
    } else if (er.top < sr.top) {
        top += er.top - sr.top - 10;
    } else if (er.bottom > sr.bottom) {
        top += er.bottom - sr.bottom + 10;
    } else {
        return;
    }
    scroller.scrollTo({ top: Math.min(max, Math.max(0, top)), behavior });
}

function highlightPanelRow(name) {
    const body = $('#assistant-body');
    if (!body) return;
    const row = $$('[data-row-field]', body).find((el) => el.dataset.rowField === name);
    if (!row || row.hidden) return;
    expandSection(row.closest('.pff-section'));
    scrollPanelTo(row, { center: true });
    row.classList.remove('pff-row-flash');
    void row.offsetWidth;
    row.classList.add('pff-row-flash');
}

function hidePlaceBanner() {
    $('#place-banner').hidden = true;
    const card = $('.pff-viewer-card');
    if (card) card.classList.remove('is-placing');
    state.placeMode = false;
}

function startPlaceSignature() {
    if (!state.doc) return;
    state.placeMode = true;
    state.awaitSignatureField = null;
    $('#place-banner').hidden = false;
    const card = $('.pff-viewer-card');
    if (card) card.classList.add('is-placing');
    toast('Click on the PDF page where you want to place your signature.', 'info');
}

function placeFreeSignatureAt(pageUid, centerX, centerY) {
    if (!state.doc || !state.scenario || !pageUid) return;
    const mb = state.doc.getPageData(pageUid).mediaBox || { width: 612, height: 792 };
    const w = 180;
    const h = 54;
    let x = centerX - w / 2;
    let y = centerY - h / 2;
    x = Math.max(8, Math.min(Number(mb.width) - w - 8, x));
    y = Math.max(8, Math.min(Number(mb.height) - h - 8, y));
    hidePlaceBanner();
    const key = `__free_${++state.freeCounter}`;
    state.sigConfigs[key] = { label: 'Signature', required: false, hint: 'Placed on the page.' };
    openSignatureModal(key, { anchor: { pageUid, x, y, width: w, height: h }, free: true });
}

function onViewerClick(event) {
    if (!event || !state.doc || !state.scenario) return;
    // Releasing a drag on a stamp also fires a viewer click; never treat it as a click on the page.
    if (state.pointerDragged) {
        state.pointerDragged = false;
        return;
    }
    if (state.placeMode) {
        placeFreeSignatureAt(event.pageUid, event.imageX, event.imageY);
        return;
    }
    if (!state.scenario.isCustom && state.scenario.signatures) {
        for (const [key, cfg] of Object.entries(state.scenario.signatures)) {
            if (cfg.x === undefined) continue;
            // Already signed: dragging the stamp moves it; change it from the panel button.
            if (state.signatures[key]) continue;
            const pi = state.pageIndexByUid[event.pageUid];
            if (cfg.pageIndex !== pi) continue;
            if (
                event.imageX >= cfg.x - 4 && event.imageX <= cfg.x + cfg.width + 4 &&
                event.imageY >= cfg.y - 4 && event.imageY <= cfg.y + cfg.height + 4
            ) {
                openSignatureModal(key, {});
                return;
            }
        }
    }
}

function trackViewerPointers() {
    const el = $('#viewer');
    if (!el) return;
    let down = null;
    el.addEventListener('pointerdown', (e) => {
        down = { x: e.clientX, y: e.clientY };
        state.pointerDragged = false;
    }, true);
    window.addEventListener('pointerup', (e) => {
        if (!down) return;
        state.pointerDragged = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6;
        down = null;
    }, true);
    el.addEventListener('pointercancel', () => { down = null; }, true);
}

/* ------------------------------------------------------------------ */
/* Sample data, clear, export                                          */
/* ------------------------------------------------------------------ */

function defaultEmpty(meta) {
    if (meta.type === 'checkbox') return false;
    if (meta.type === 'listbox') return meta.multiSelect === false ? '' : [];
    return '';
}

async function fillSample() {
    const sc = state.scenario;
    if (!sc || sc.isCustom || !state.doc || state.loading || state.busy) return;
    const sample = sc.sample || {};
    for (const name of state.order) {
        const meta = state.fields[name];
        if (!meta || meta.type === 'signature') continue;
        const cfg = fieldConfig(name);
        if (cfg.computed) continue;
        if (meta.readonly) continue;
        let val;
        if (Object.prototype.hasOwnProperty.call(sample, name)) val = cloneValue(sample[name]);
        else if (state.initialValues[name] !== undefined && state.initialValues[name] !== null) val = cloneValue(state.initialValues[name]);
        else val = defaultEmpty(meta);
        if (val === null) val = defaultEmpty(meta);
        if (meta.type === 'checkbox') val = val === true;
        state.values[name] = val;
        writeFieldValue(meta, val);
        state.touched.delete(name);
    }
    // signatures from sample
    for (const [key, name] of Object.entries(sc.sampleSignatures || {})) {
        const cfg = state.sigConfigs[key];
        if (!cfg) continue;
        const anchor = anchorFromConfig(cfg);
        if (!anchor) continue;
        const png = await createTypedSignaturePng(name, 'script', '#12243a');
        await commitSignature(key, { cfg, anchor, fromField: false, free: false, key }, png, { focus: false });
    }
    state.showErrors = false;
    state.lastValidation = [];
    state.issues = [];
    applyConditionalState();
    recomputeComputed({ writePdf: true, updateDom: true });
    applyConditionalDom();
    syncControlsFromState();
    updateComputedDom();
    refreshValidationUI();
    updateProgress();
    try { state.viewer.goToPage(0); } catch (_) { /* noop */ }
    toast('Sample data filled in. Edit any field or clear the form.', 'success');
}

function clearForm() {
    if (!state.doc || state.loading) return;
    for (const sig of Object.values(state.signatures)) {
        if (sig.annotationUid) {
            try { state.DDV.annotationManager.deleteAnnotations([sig.annotationUid]); } catch (_) { /* noop */ }
        }
        if (sig.hideField && sig.key && state.fields[sig.key] && state.fields[sig.key].type === 'signature') {
            trySetProps(state.fields[sig.key].uid, { visible: true });
            if (state.applied[sig.key]) state.applied[sig.key].visible = true;
        }
    }
    state.signatures = {};
    state.freeSignatures = [];
    state.freeCounter = 0;
    // remove free sig configs
    for (const key of Object.keys(state.sigConfigs)) {
        if (key.startsWith('__free_')) delete state.sigConfigs[key];
    }
    for (const name of state.order) {
        const meta = state.fields[name];
        if (!meta || meta.type === 'signature') continue;
        const cfg = fieldConfig(name);
        if (cfg.computed) continue;
        const val = cloneValue(state.initialValues[name] !== undefined ? state.initialValues[name] : defaultEmpty(meta));
        state.values[name] = val;
        writeFieldValue(meta, val);
        if (state.applied[name]) state.applied[name].required = meta.required;
    }
    state.touched = new Set();
    state.showErrors = false;
    state.lastValidation = [];
    state.issues = [];
    state.awaitSignatureField = null;
    hidePlaceBanner();
    applyConditionalState();
    recomputeComputed({ writePdf: true, updateDom: true });
    applyConditionalDom();
    syncControlsFromState();
    updateComputedDom();
    // refresh all signature cards + free wrap
    const body = $('#assistant-body');
    if (body) {
        $$('[data-sig-card]', body).forEach((card) => {
            const key = card.dataset.sigCard;
            card.outerHTML = renderSignatureCard(key);
        });
    }
    refreshFreeWrap();
    refreshValidationUI();
    updateProgress();
    toast('Form cleared.', 'info');
}

function buildExportFilename(mode) {
    const sc = state.scenario;
    let base = sc ? sc.filenameBase || 'document' : 'document';
    if (sc && sc.documentIdField && state.values[sc.documentIdField]) {
        base = String(state.values[sc.documentIdField]).trim() || base;
    }
    base = base.replace(/\.pdf$/i, '').replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || 'document';
    const suffix = mode === 'flatten' ? '-flattened' : '-filled';
    return `${base}${suffix}.pdf`;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
    }, 5000);
}

async function handleExport(mode = 'annotation') {
    if (!state.doc || state.busy || state.loading) return;
    closeExportMenu();
    state.showErrors = true;
    const issues = validateAll();
    state.lastValidation = issues;
    refreshValidationUI();
    if (issues.length) {
        toast(`Fix ${issues.length} ${issues.length === 1 ? 'issue' : 'issues'} before exporting.`, 'error');
        return;
    }
    state.busy = true;
    setExportBusy(true);
    try {
        const blob = await state.doc.saveToPdf({ saveAnnotation: mode === 'flatten' ? 'flatten' : 'annotation' });
        const filename = buildExportFilename(mode);
        downloadBlob(blob, filename);
        toast(`${mode === 'flatten' ? 'Flattened' : 'Editable'} PDF saved as ${filename}`, 'success');
    } catch (err) {
        console.error(err);
        toast(`Export failed: ${err && err.message ? err.message : err}`, 'error');
    } finally {
        state.busy = false;
        setExportBusy(false);
    }
}

/* ------------------------------------------------------------------ */
/* Focus / issues navigation                                          */
/* ------------------------------------------------------------------ */

function expandSection(sectionEl) {
    if (!sectionEl) return;
    sectionEl.classList.remove('is-collapsed');
    const id = sectionEl.dataset.sectionId;
    if (id) state.collapsed.delete(id);
    const head = $('.pff-section-head', sectionEl);
    if (head) head.setAttribute('aria-expanded', 'true');
}

function flashElement(el) {
    if (!el) return;
    el.classList.remove('pff-flash');
    void el.offsetWidth;
    el.classList.add('pff-flash');
}

function focusField(name) {
    const body = $('#assistant-body');
    if (!body) return;
    const row = $$('[data-row-field]', body).find((el) => el.dataset.rowField === name);
    if (row) {
        expandSection(row.closest('.pff-section'));
        scrollPanelTo(row, { center: true });
        flashElement(row);
        const control = $('input:not([type="hidden"]):not([readonly]), select, textarea', row);
        if (control && !control.disabled) {
            try { control.focus({ preventScroll: true }); } catch (_) { /* noop */ }
        }
    }
    const meta = state.fields[name];
    if (meta && isFieldVisible(name)) {
        try { state.viewer.goToField(meta.uid); } catch (_) { /* noop */ }
        flashPdfField(meta.uid);
    }
}

function flashPdfField(uid) {
    if (!state.viewer || typeof state.viewer.getFieldElements !== 'function') return;
    let elements = [];
    try { elements = state.viewer.getFieldElements(uid) || []; } catch (_) { return; }
    (Array.isArray(elements) ? elements : [elements]).forEach((el) => {
        const node = el && (el.container || el.content || el);
        if (!node || !node.classList) return;
        node.classList.remove('pff-widget-flash');
        void node.offsetWidth;
        node.classList.add('pff-widget-flash');
        setTimeout(() => node.classList.remove('pff-widget-flash'), 1400);
    });
}

function focusSignature(key) {
    const body = $('#assistant-body');
    const card = body ? $$('[data-sig-card]', body).find((el) => el.dataset.sigCard === key) : null;
    if (card) {
        expandSection(card.closest('.pff-section'));
        scrollPanelTo(card, { center: true });
        flashElement(card);
    }
    const cfg = state.sigConfigs[key];
    if (!cfg) return;
    if (cfg.x !== undefined) {
        const pi = cfg.pageIndex;
        if (pi !== undefined) {
            try { state.viewer.goToPage(pi); } catch (_) { /* noop */ }
        }
    } else if (cfg.genericField && state.fields[cfg.fieldName]) {
        try { state.viewer.goToField(state.fields[cfg.fieldName].uid); } catch (_) { /* noop */ }
    }
}

function handleIssueClick(index) {
    const issue = state.lastValidation[index];
    if (!issue) return;
    if (issue.kind === 'field') {
        focusField(issue.field);
    } else if (issue.kind === 'signature') {
        const cfg = state.sigConfigs[issue.key];
        focusSignature(issue.key);
        if (cfg && cfg.x !== undefined) openSignatureModal(issue.key, {});
        else if (cfg && cfg.genericField) {
            state.awaitSignatureField = issue.key;
            const meta = state.fields[cfg.fieldName];
            if (meta) {
                try { state.viewer.goToField(meta.uid); } catch (_) { /* noop */ }
            }
            toast('Click the signature box on the PDF to sign.', 'info');
        }
    }
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                        */
/* ------------------------------------------------------------------ */

function wireUi() {
    const tabs = $('#scenario-tabs');
    tabs.addEventListener('click', (e) => {
        const t = e.target instanceof HTMLElement ? e.target : null;
        if (!t) return;
        if (t.closest('[data-close-custom]')) {
            e.stopPropagation();
            closeCustomTab();
            return;
        }
        if (t.closest('#btn-open-pdf')) {
            $('#open-pdf-input').click();
            return;
        }
        const tab = t.closest('[data-scenario-id]');
        if (tab) switchScenario(tab.dataset.scenarioId);
    });

    $('#open-pdf-input').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (file) loadCustomFromFile(file);
    });

    $('#btn-fill').addEventListener('click', fillSample);
    $('#btn-clear').addEventListener('click', clearForm);
    $('#btn-export').addEventListener('click', () => handleExport('annotation'));
    $('#btn-export-menu').addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = $('#export-menu');
        const open = menu.hidden;
        menu.hidden = !open;
        $('#btn-export-menu').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('#export-menu').addEventListener('click', (e) => {
        const btn = e.target instanceof HTMLElement ? e.target.closest('[data-export]') : null;
        if (btn) handleExport(btn.dataset.export);
    });
    document.addEventListener('click', (e) => {
        const split = $('#export-split');
        if (split && e.target instanceof Node && !split.contains(e.target)) closeExportMenu();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (!$('#sig-modal').hidden) closeSignatureModal();
            else if (!$('#export-menu').hidden) closeExportMenu();
        }
    });
    $('#viewer-retry').addEventListener('click', () => window.location.reload());

    const assistant = $('.pff-assistant');
    assistant.addEventListener('click', (e) => {
        const t = e.target instanceof HTMLElement ? e.target : null;
        if (!t) return;
        const issueBtn = t.closest('[data-issue-index]');
        if (issueBtn) {
            handleIssueClick(Number(issueBtn.dataset.issueIndex));
            return;
        }
        const secBtn = t.closest('[data-section-toggle]');
        if (secBtn) {
            const id = secBtn.dataset.sectionToggle;
            const section = secBtn.closest('.pff-section');
            const collapsed = section.classList.toggle('is-collapsed');
            secBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            if (collapsed) state.collapsed.add(id);
            else state.collapsed.delete(id);
            return;
        }
        const sigAdd = t.closest('[data-sig-add]');
        if (sigAdd) {
            handleSignatureAddClick(sigAdd.dataset.sigAdd);
            return;
        }
        const sigRemove = t.closest('[data-sig-remove]');
        if (sigRemove) {
            removeSignature(sigRemove.dataset.sigRemove);
            return;
        }
        const placeBtn = t.closest('[data-place-sig]');
        if (placeBtn) {
            startPlaceSignature();
            return;
        }
        const freeRemove = t.closest('[data-free-remove]');
        if (freeRemove) {
            removeSignature(freeRemove.dataset.freeRemove);
            return;
        }
    });

    const body = $('#assistant-body');
    body.addEventListener('input', handleControlInteraction);
    body.addEventListener('change', handleControlInteraction);
    body.addEventListener('keydown', (e) => {
        const t = e.target;
        if (!(t instanceof HTMLInputElement)) return;
        if (t.dataset.gridRow === undefined) return;
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const row = Number(t.dataset.gridRow);
        const col = t.dataset.gridCol;
        const dir = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1;
        const next = $$(`[data-grid-col="${col}"]`, body).find((el) => Number(el.dataset.gridRow) === row + dir);
        if (next) {
            next.focus();
            next.select && next.select();
        }
    });

    $('#place-cancel').addEventListener('click', hidePlaceBanner);

    // Modal
    $('#sig-close').addEventListener('click', closeSignatureModal);
    $('#sig-cancel').addEventListener('click', closeSignatureModal);
    $$('[data-sig-cancel]').forEach((el) => el.addEventListener('click', closeSignatureModal));
    $$('.pff-sig-tab').forEach((btn) => btn.addEventListener('click', () => setSigTab(btn.dataset.sigTab)));
    $('#sig-undo').addEventListener('click', () => {
        if (!padState.strokes.length) return;
        padState.strokes.pop();
        redrawPad();
        const empty = padState.strokes.length === 0;
        $('#sig-undo').disabled = empty;
        $('#sig-clear').disabled = empty;
        $('.pff-pad-wrap').classList.toggle('has-ink', !empty);
        updateModalApplyState();
    });
    $('#sig-clear').addEventListener('click', () => {
        padState.strokes = [];
        padState.current = null;
        redrawPad();
        $('#sig-undo').disabled = true;
        $('#sig-clear').disabled = true;
        $('.pff-pad-wrap').classList.remove('has-ink');
        updateModalApplyState();
    });
    $$('.pff-ink').forEach((btn) => btn.addEventListener('click', () => {
        padState.ink = btn.dataset.ink;
        $$('.pff-ink').forEach((b) => b.classList.toggle('is-active', b === btn));
        redrawPad();
        if (padState.tab === 'type') renderTypePreview();
    }));
    $('#sig-type-input').addEventListener('input', () => {
        renderTypePreview();
        updateModalApplyState();
    });
    $$('input[name="sig-font"]').forEach((r) => r.addEventListener('change', () => {
        if (r.checked) {
            padState.font = r.value;
            renderTypePreview();
        }
    }));
    $('#sig-apply').addEventListener('click', applySignatureFromModal);
    bindPadEvents();

    // Keyboard shortcuts: avoid surprising browser behaviors inside the workspace
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            const modalOpen = !$('#sig-modal').hidden;
            if (!modalOpen && state.doc) {
                e.preventDefault();
                handleExport('annotation');
            }
        }
    });
}

/* ------------------------------------------------------------------ */
/* App bootstrap                                                       */
/* ------------------------------------------------------------------ */

async function boot() {
    wireUi();
    try {
        await initDDV();
    } catch (err) {
        console.error(err);
        setViewerLoading(false);
        showViewerError(err);
        return;
    }
    await loadScenario(scenarioById('patient-intake'));
}

boot();
