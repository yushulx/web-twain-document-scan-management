/*
 * Procedural insurance-claims mailroom sheet generator.
 *
 * Builds crisp, OCR-friendly synthetic claim documents, separator cover sheets
 * carrying real scannable Code 128 + QR barcodes (rendered by bwip-js),
 * duplex terms backs, and blank backs with physically modelled bleed-through,
 * skew rotation, thermal paper fade, 180-degree flips, and pixel bit depth.
 */

export const CASE_DEFINITIONS = {
    'CLM-1042': {
        id: 'CLM-1042',
        category: 'AUTO',
        label: 'Auto Collision',
        policyholder: 'Elena Vance',
        policyId: 'POL-884210',
        color: '#0f9b8e',
        hex: 0x0f9b8e,
        bgSoft: '#e6f5f3'
    },
    'CLM-2088': {
        id: 'CLM-2088',
        category: 'MEDICAL',
        label: 'Outpatient Medical',
        policyholder: 'Marcus Chen',
        policyId: 'POL-442917',
        color: '#d97706',
        hex: 0xd97706,
        bgSoft: '#fef3e2'
    },
    'CLM-3195': {
        id: 'CLM-3195',
        category: 'PROPERTY',
        label: 'Water Damage',
        policyholder: 'Priya Nair',
        policyId: 'POL-710384',
        color: '#3b82f6',
        hex: 0x3b82f6,
        bgSoft: '#eaf2ff'
    },
    UNCLASSIFIED: {
        id: 'UNCLASSIFIED',
        category: 'EXTRA',
        label: 'Unclassified / Extra',
        policyholder: 'Unknown',
        policyId: '—',
        color: '#64748b',
        hex: 0x64748b,
        bgSoft: '#eef2f6'
    }
};

export const PRESETS = {
    'mixed-claims': {
        id: 'mixed-claims',
        label: 'Mixed Claims Batch — 3 Cases (9 sheets)',
        description: 'Three separator-delimited claim packets (Auto, Medical, Property) with one duplex terms back and an upside-down pharmacy receipt option.',
        defaultSkewJitter: 2.8,
        defaultBleedThrough: 0,
        defaultThermalFade: 20,
        defaultDuplex: true,
        defaultSimulateJam: false
    },
    'bleed-stress': {
        id: 'bleed-stress',
        label: 'Bleed-Through Blank Detection Stress (5 sheets)',
        description: 'Thin-stock batch with heavy 60% front-to-back show-through to probe IsBlankImageAsync thresholds on blank duplex backs.',
        defaultSkewJitter: 2.0,
        defaultBleedThrough: 60,
        defaultThermalFade: 25,
        defaultDuplex: true,
        defaultSimulateJam: false
    },
    'skew-jam': {
        id: 'skew-jam',
        label: 'High-Skew & Mid-Batch Jam Recovery (7 sheets)',
        description: 'Heavy 5.5° feeder skew jitter with a simulated double-feed jam at Sheet #4 to verify DWT buffer persistence and resume.',
        defaultSkewJitter: 5.5,
        defaultBleedThrough: 10,
        defaultThermalFade: 30,
        defaultDuplex: true,
        defaultSimulateJam: true
    }
};

const EXTRA_PEOPLE = [
    { name: 'David Kowalski', category: 'AUTO', label: 'Windshield Claim', amount: '$1,190.00', vendor: 'Apex Auto Glass' },
    { name: 'Sofia Morales', category: 'MEDICAL', label: 'Physical Therapy', amount: '$760.00', vendor: 'Bayview Rehab Clinic' },
    { name: 'Liam O’Connor', category: 'PROPERTY', label: 'Storm Roof Repair', amount: '$9,420.00', vendor: 'Northside Roofing LLC' },
    { name: 'Hannah Brooks', category: 'AUTO', label: 'Rear Bumper Claim', amount: '$2,340.00', vendor: 'Precision Collision' }
];

const DPI_SIZES = {
    150: { w: 680, h: 880 },
    200: { w: 850, h: 1100 },
    300: { w: 1120, h: 1450 }
};

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function round1(value) {
    return Math.round(value * 10) / 10;
}

export function getCaseDefinition(caseId) {
    if (CASE_DEFINITIONS[caseId]) return CASE_DEFINITIONS[caseId];
    return {
        ...CASE_DEFINITIONS.UNCLASSIFIED,
        id: caseId || 'UNCLASSIFIED',
        label: caseId ? `Case ${caseId}` : 'Unclassified / Extra'
    };
}

function pickSkew(rng, jitterDeg, isSeparator) {
    if (jitterDeg <= 0.05) return 0;
    // Keep separator cover sheets flatter under normal jitter so barcode routing works reliably
    // out of the box, while letting high-skew stress tests push separators too.
    const cap = isSeparator && jitterDeg <= 4 ? Math.min(1.4, jitterDeg * 0.5) : jitterDeg;
    const raw = (rng() * 2 - 1) * cap;
    // Ensure noticeable non-zero skew when jitter is active
    if (Math.abs(raw) < cap * 0.25 && cap >= 0.6) {
        return round1((raw >= 0 ? 1 : -1) * cap * 0.45);
    }
    return round1(raw);
}

function buildMixedClaims(rng, opts) {
    const jitter = opts.skewJitterDeg ?? 2.8;
    const upsideDownReceipt = Boolean(opts.upsideDownReceipt);
    const rows = [
        // Case 1: AUTO
        {
            id: 'c1-sep', kind: 'separator', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Separator — CLM-1042 (Auto)', separatorPayload: 'SEP:CLM-1042:AUTO',
            trackingCode: 'SEP:CLM-1042:AUTO', hasBackContent: false,
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        {
            id: 'c1-form', kind: 'form', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Auto Collision Claim Form', separatorPayload: null,
            trackingCode: 'DOC:CLM-1042-01', hasBackContent: true, backTitle: 'Policy Terms & Conditions',
            incidentDate: '2026-12-12', description: 'Rear-end collision at Mercer St intersection; bumper, trunk lid and tail-lamp assembly.',
            lineItems: [['Bumper Cover & Paint', '$1,640.00'], ['Trunk Lid Replacement', '$1,890.00'], ['Sensor Calibration', '$750.00']],
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        {
            id: 'c1-inv', kind: 'invoice', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Repair Estimate Invoice', separatorPayload: null,
            trackingCode: 'DOC:CLM-1042-02', hasBackContent: false,
            vendor: 'Cascade Collision Center', invoiceNo: 'INV-90241', incidentDate: '2026-12-14',
            lineItems: [['OEM Parts Subtotal', '$2,530.00'], ['Body & Paint Labor (14h)', '$1,450.00'], ['Shop Supplies & Tax', '$300.00']],
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        // Case 2: MEDICAL
        {
            id: 'c2-sep', kind: 'separator', caseId: 'CLM-2088', category: 'MEDICAL',
            title: 'Separator — CLM-2088 (Medical)', separatorPayload: 'SEP:CLM-2088:MEDICAL',
            trackingCode: 'SEP:CLM-2088:MEDICAL', hasBackContent: false,
            frontFields: { claimNo: 'CLM-2088', policyholder: 'Marcus Chen', policyId: 'POL-442917', category: 'MEDICAL', totalAmount: '$1,845.50' }
        },
        {
            id: 'c2-form', kind: 'form', caseId: 'CLM-2088', category: 'MEDICAL',
            title: 'Outpatient Medical Claim Form', separatorPayload: null,
            trackingCode: 'DOC:CLM-2088-01', hasBackContent: false,
            incidentDate: '2026-12-16', description: 'Outpatient orthopedic evaluation, X-ray imaging series and wrist stabilization splint.',
            lineItems: [['Specialist Consultation', '$420.00'], ['Digital X-Ray Imaging', '$1,145.50'], ['Stabilization Splint', '$280.00']],
            frontFields: { claimNo: 'CLM-2088', policyholder: 'Marcus Chen', policyId: 'POL-442917', category: 'MEDICAL', totalAmount: '$1,845.50' }
        },
        {
            id: 'c2-rcpt', kind: 'receipt', caseId: 'CLM-2088', category: 'MEDICAL',
            title: 'Pharmacy Thermal Receipt', separatorPayload: null,
            trackingCode: 'DOC:CLM-2088-02', hasBackContent: false, thermal: true, upsideDown: upsideDownReceipt,
            vendor: 'Harborview Pharmacy #114', receiptNo: 'RX-77412', incidentDate: '2026-12-16',
            lineItems: [['Rx Anti-Inflammatory 30ct', '$68.50'], ['Ice Compression Wrap', '$42.25'], ['Co-Pay / Tax', '$32.00']],
            frontFields: { claimNo: 'CLM-2088', policyholder: 'Marcus Chen', policyId: 'POL-442917', category: 'MEDICAL', totalAmount: '$142.75' }
        },
        // Case 3: PROPERTY
        {
            id: 'c3-sep', kind: 'separator', caseId: 'CLM-3195', category: 'PROPERTY',
            title: 'Separator — CLM-3195 (Property)', separatorPayload: 'SEP:CLM-3195:PROPERTY',
            trackingCode: 'SEP:CLM-3195:PROPERTY', hasBackContent: false,
            frontFields: { claimNo: 'CLM-3195', policyholder: 'Priya Nair', policyId: 'POL-710384', category: 'PROPERTY', totalAmount: '$6,950.00' }
        },
        {
            id: 'c3-form', kind: 'form', caseId: 'CLM-3195', category: 'PROPERTY',
            title: 'Water Damage Claim Form', separatorPayload: null,
            trackingCode: 'DOC:CLM-3195-01', hasBackContent: false,
            incidentDate: '2026-12-19', description: 'Burst supply line under kitchen sink caused subfloor saturation and cabinet swelling.',
            lineItems: [['Emergency Water Extraction', '$2,150.00'], ['Subfloor & Drywall Repair', '$3,200.00'], ['Cabinet Refacing', '$1,600.00']],
            frontFields: { claimNo: 'CLM-3195', policyholder: 'Priya Nair', policyId: 'POL-710384', category: 'PROPERTY', totalAmount: '$6,950.00' }
        },
        {
            id: 'c3-id', kind: 'id-copy', caseId: 'CLM-3195', category: 'PROPERTY',
            title: 'Policyholder ID Copy', separatorPayload: null,
            trackingCode: 'DOC:CLM-3195-02', hasBackContent: false,
            frontFields: { claimNo: 'CLM-3195', policyholder: 'Priya Nair', policyId: 'POL-710384', category: 'PROPERTY', totalAmount: '$6,950.00' }
        }
    ];
    return rows.map((row, idx) => ({
        ...row,
        sheetNo: idx + 1,
        injectedSkewDeg: pickSkew(rng, jitter, row.kind === 'separator'),
        upsideDown: Boolean(row.upsideDown),
        thermal: Boolean(row.thermal)
    }));
}

function buildBleedStress(rng, opts) {
    const jitter = opts.skewJitterDeg ?? 2.0;
    const rows = [
        {
            id: 'b-sep1', kind: 'separator', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Separator — CLM-1042 (Auto)', separatorPayload: 'SEP:CLM-1042:AUTO',
            trackingCode: 'SEP:CLM-1042:AUTO', hasBackContent: false,
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        {
            id: 'b-form1', kind: 'form', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Thin-Stock Claim Statement', separatorPayload: null,
            trackingCode: 'DOC:CLM-1042-01', hasBackContent: false,
            incidentDate: '2026-12-12', description: 'Heavy dark-header statement printed on lightweight 60 gsm paper showing strong bleed-through on reverse.',
            lineItems: [['Collision Deductible', '$500.00'], ['Frame Alignment Check', '$1,280.00'], ['Panel Replacement', '$2,500.00']],
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        {
            id: 'b-inv1', kind: 'invoice', caseId: 'CLM-1042', category: 'AUTO',
            title: 'Dark-Banner Shop Invoice', separatorPayload: null,
            trackingCode: 'DOC:CLM-1042-02', hasBackContent: false,
            vendor: 'Cascade Collision Center', invoiceNo: 'INV-90241', incidentDate: '2026-12-14',
            lineItems: [['OEM Parts', '$2,530.00'], ['Paint Labor', '$1,450.00'], ['Tax', '$300.00']],
            frontFields: { claimNo: 'CLM-1042', policyholder: 'Elena Vance', policyId: 'POL-884210', category: 'AUTO', totalAmount: '$4,280.00' }
        },
        {
            id: 'b-sep2', kind: 'separator', caseId: 'CLM-2088', category: 'MEDICAL',
            title: 'Separator — CLM-2088 (Medical)', separatorPayload: 'SEP:CLM-2088:MEDICAL',
            trackingCode: 'SEP:CLM-2088:MEDICAL', hasBackContent: false,
            frontFields: { claimNo: 'CLM-2088', policyholder: 'Marcus Chen', policyId: 'POL-442917', category: 'MEDICAL', totalAmount: '$1,845.50' }
        },
        {
            id: 'b-form2', kind: 'form', caseId: 'CLM-2088', category: 'MEDICAL',
            title: 'Lab Summary (Blank Reverse)', separatorPayload: null,
            trackingCode: 'DOC:CLM-2088-01', hasBackContent: false,
            incidentDate: '2026-12-16', description: 'Diagnostic summary with high-contrast bar chart blocks; tests blank detection margin under bleed-through.',
            lineItems: [['Orthopedic Exam', '$420.00'], ['MRI & X-Ray Panel', '$1,145.50'], ['Brace Fitting', '$280.00']],
            frontFields: { claimNo: 'CLM-2088', policyholder: 'Marcus Chen', policyId: 'POL-442917', category: 'MEDICAL', totalAmount: '$1,845.50' }
        }
    ];
    return rows.map((row, idx) => ({
        ...row,
        sheetNo: idx + 1,
        injectedSkewDeg: pickSkew(rng, jitter, row.kind === 'separator'),
        upsideDown: false,
        thermal: false
    }));
}

function buildSkewJam(rng, opts) {
    const jitter = opts.skewJitterDeg ?? 5.5;
    const rows = buildMixedClaims(rng, { skewJitterDeg: jitter, upsideDownReceipt: false }).slice(0, 7);
    return rows.map((row, idx) => ({
        ...row,
        sheetNo: idx + 1,
        injectedSkewDeg: row.kind === 'separator'
            ? pickSkew(rng, Math.min(3.5, jitter), false)
            : round1((idx % 2 === 0 ? 1 : -1) * Math.max(2.6, Math.abs(pickSkew(rng, jitter, false))))
    }));
}

export function createStackFromPreset(presetId, options = {}) {
    const seed = Number.isFinite(options.seed) ? options.seed : 20261228;
    const rng = mulberry32(seed);
    if (presetId === 'bleed-stress') return buildBleedStress(rng, options);
    if (presetId === 'skew-jam') return buildSkewJam(rng, options);
    return buildMixedClaims(rng, options);
}

export function createExtraClaimCase(caseSeq, startSheetNo, options = {}) {
    const rng = mulberry32(20261228 + caseSeq * 7919);
    const jitter = options.skewJitterDeg ?? 2.8;
    const person = EXTRA_PEOPLE[(caseSeq - 1) % EXTRA_PEOPLE.length];
    const caseId = `CLM-${4000 + caseSeq * 17}`;
    const policyId = `POL-${610000 + caseSeq * 131}`;
    const fields = {
        claimNo: caseId,
        policyholder: person.name,
        policyId,
        category: person.category,
        totalAmount: person.amount
    };
    const sheets = [
        {
            id: `extra-${caseSeq}-sep`, kind: 'separator', caseId, category: person.category,
            title: `Separator — ${caseId} (${person.category})`,
            separatorPayload: `SEP:${caseId}:${person.category}`,
            trackingCode: `SEP:${caseId}:${person.category}`,
            hasBackContent: false, frontFields: fields
        },
        {
            id: `extra-${caseSeq}-form`, kind: 'form', caseId, category: person.category,
            title: `${person.label} Form`, separatorPayload: null,
            trackingCode: `DOC:${caseId}-01`, hasBackContent: false,
            incidentDate: '2026-12-21',
            description: `Supplemental ${person.label.toLowerCase()} submission added to hopper stack during live sorting.`,
            lineItems: [['Primary Assessment', person.amount]],
            frontFields: fields
        },
        {
            id: `extra-${caseSeq}-inv`, kind: 'invoice', caseId, category: person.category,
            title: `${person.vendor} Invoice`, separatorPayload: null,
            trackingCode: `DOC:${caseId}-02`, hasBackContent: false,
            vendor: person.vendor, invoiceNo: `INV-${55000 + caseSeq * 29}`, incidentDate: '2026-12-22',
            lineItems: [['Service Total', person.amount]],
            frontFields: fields
        }
    ];
    return sheets.map((row, idx) => ({
        ...row,
        sheetNo: startSheetNo + idx,
        injectedSkewDeg: pickSkew(rng, jitter, row.kind === 'separator'),
        upsideDown: false,
        thermal: false
    }));
}

/* ----------------------------------------------------- barcode rendering */

function renderBarcodeCanvas(bcid, text, options = {}) {
    const bwip = typeof window !== 'undefined' ? window.bwipjs : null;
    if (!bwip || typeof bwip.toCanvas !== 'function') return null;
    try {
        const c = document.createElement('canvas');
        bwip.toCanvas(c, {
            bcid,
            text,
            scale: options.scale ?? 3,
            height: options.height ?? 14,
            includetext: Boolean(options.includetext),
            textxalign: 'center',
            textsize: options.textsize ?? 10,
            paddingwidth: options.padding ?? 8,
            paddingheight: options.padding ?? 6,
            backgroundcolor: 'ffffff',
            barcolor: '111827'
        });
        return c;
    } catch {
        return null;
    }
}

function drawBarcodeOrFallback(ctx, bcid, text, x, y, maxW, maxH, options = {}) {
    const bc = renderBarcodeCanvas(bcid, text, options);
    ctx.save();
    if (bc) {
        const ratio = Math.min(maxW / bc.width, maxH / bc.height);
        const dw = bc.width * ratio;
        const dh = bc.height * ratio;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, dw, dh);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bc, x, y, dw, dh);
        ctx.restore();
        return { w: dw, h: dh, real: true };
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#94a3b8';
    ctx.fillRect(x, y, maxW, maxH);
    ctx.strokeRect(x, y, maxW, maxH);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + maxW / 2, y + maxH / 2 + 6);
    ctx.restore();
    return { w: maxW, h: maxH, real: false };
}

/* ------------------------------------------------------ drawing helpers */

function txt(ctx, value, x, y, size = 20, weight = '400', color = '#111827', align = 'left', family = '"Open Sans", Arial, sans-serif') {
    ctx.save();
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(String(value), x, y);
    ctx.restore();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, font = '400 18px "Open Sans", Arial, sans-serif', color = '#334155') {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    const words = String(text).split(/\s+/);
    let line = '';
    let cy = y;
    for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
            ctx.fillText(line, x, cy);
            line = word;
            cy += lineHeight;
        } else {
            line = test;
        }
    }
    if (line) ctx.fillText(line, x, cy);
    ctx.restore();
    return cy + lineHeight;
}

function drawSeparatorFront(ctx, sheet) {
    const def = getCaseDefinition(sheet.caseId);
    // Clean white margin for reliable edge & barcode reading
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    // Subtle registration frame
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, 766, 1016);

    // Top color accent header
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(62, 62, 726, 128);
    ctx.fillStyle = def.color;
    ctx.fillRect(62, 178, 726, 12);

    txt(ctx, 'BATCH SEPARATOR COVER SHEET', 94, 116, 26, '700', '#ffffff');
    txt(ctx, 'DO NOT ARCHIVE — SCAN & SPLIT BOUNDARY', 94, 152, 16, '600', '#cbd5e1');
    txt(ctx, sheet.category, 758, 122, 26, '700', def.color, 'right');

    // Case summary box
    ctx.fillStyle = def.bgSoft;
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.fillRect(62, 224, 726, 134);
    ctx.strokeRect(62, 224, 726, 134);

    txt(ctx, `CLAIM NO: ${sheet.caseId}`, 94, 276, 34, '700', '#0f172a');
    txt(ctx, `POLICYHOLDER: ${sheet.frontFields.policyholder}`, 94, 316, 20, '600', '#334155');
    txt(ctx, `POLICY ID: ${sheet.frontFields.policyId}`, 94, 344, 18, '600', '#475569');
    txt(ctx, def.label.toUpperCase(), 758, 274, 18, '700', def.color, 'right');

    // Huge Code 128 separator barcode (easy for DWT Addon.BarcodeReader)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.fillRect(88, 412, 674, 250);
    ctx.strokeRect(88, 412, 674, 250);
    txt(ctx, 'CODE 128 SEPARATOR PAYLOAD', 425, 448, 16, '700', '#64748b', 'center');
    drawBarcodeOrFallback(ctx, 'code128', sheet.separatorPayload, 118, 470, 614, 164, {
        scale: 3, height: 18, includetext: true, textsize: 11, padding: 10
    });

    // Auxiliary QR code
    drawBarcodeOrFallback(ctx, 'qrcode', sheet.separatorPayload, 345, 704, 160, 160, {
        scale: 4, height: 24, padding: 6
    });
    txt(ctx, sheet.separatorPayload, 425, 898, 22, '700', '#0f172a', 'center', 'Consolas, monospace');

    // Routing checklist lines
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(88, 946);
    ctx.lineTo(762, 946);
    ctx.stroke();
    txt(ctx, `MAILROOM ROUTE: TAG="${sheet.caseId}"  ·  EXCLUDE SEPARATOR FROM PDF/A-3b`, 425, 984, 16, '600', '#475569', 'center');
    txt(ctx, `SHEET #${sheet.sheetNo}  ·  SYNTHETIC INSURANCE DEMO DOCUMENT`, 425, 1020, 14, '400', '#94a3b8', 'center');
}

function drawFormFront(ctx, sheet) {
    const def = getCaseDefinition(sheet.caseId);
    const f = sheet.frontFields;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    // Header band
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(52, 48, 746, 104);
    ctx.fillStyle = def.color;
    ctx.fillRect(52, 144, 746, 8);
    txt(ctx, 'MERIDIAN MUTUAL INSURANCE', 78, 92, 22, '700', '#ffffff');
    txt(ctx, sheet.title.toUpperCase(), 78, 128, 24, '600', '#e2e8f0');

    // Top-right tracking barcode
    drawBarcodeOrFallback(ctx, 'code128', sheet.trackingCode, 540, 62, 242, 68, {
        scale: 2, height: 10, includetext: true, textsize: 8, padding: 4
    });

    // Structured OCR-friendly key-value box
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(52, 178, 746, 178);
    ctx.strokeRect(52, 178, 746, 178);

    txt(ctx, `CLAIM NO: ${f.claimNo}`, 76, 222, 23, '700', '#0f172a');
    txt(ctx, `POLICY ID: ${f.policyId}`, 446, 222, 23, '700', '#0f172a');
    txt(ctx, `POLICYHOLDER: ${f.policyholder}`, 76, 268, 22, '600', '#1e293b');
    txt(ctx, `CATEGORY: ${f.category}`, 446, 268, 22, '600', '#1e293b');
    txt(ctx, `INCIDENT DATE: ${sheet.incidentDate || '2026-12-15'}`, 76, 316, 20, '400', '#334155');
    txt(ctx, `TOTAL CLAIMED: ${f.totalAmount}`, 446, 316, 22, '700', '#0f172a');

    // Incident narrative
    txt(ctx, 'INCIDENT STATEMENT & ADJUSTER NOTES', 52, 404, 17, '700', '#475569');
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(52, 414, 746, 2);
    wrapText(ctx, sheet.description || 'Standard claim documentation attached for review and archival.', 52, 448, 740, 30, '400 19px "Open Sans", Arial, sans-serif', '#1e293b');

    // Line-item table
    let ty = 552;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(52, ty, 746, 44);
    txt(ctx, 'ITEMIZED LOSS DESCRIPTION', 74, ty + 29, 17, '700', '#ffffff');
    txt(ctx, 'AMOUNT (USD)', 774, ty + 29, 17, '700', '#ffffff', 'right');
    ty += 44;

    const items = sheet.lineItems || [['Claimed Total', f.totalAmount]];
    items.forEach(([desc, amt], idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
        ctx.fillRect(52, ty, 746, 52);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(52, ty, 746, 52);
        txt(ctx, desc, 74, ty + 33, 19, '400', '#1e293b');
        txt(ctx, amt, 774, ty + 33, 19, '600', '#0f172a', 'right', 'Consolas, monospace');
        ty += 52;
    });

    // Total bar
    ctx.fillStyle = def.bgSoft;
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.fillRect(52, ty + 14, 746, 58);
    ctx.strokeRect(52, ty + 14, 746, 58);
    txt(ctx, 'TOTAL CLAIMED AMOUNT', 74, ty + 51, 20, '700', '#0f172a');
    txt(ctx, f.totalAmount, 774, ty + 52, 26, '700', '#0f172a', 'right', 'Consolas, monospace');

    // Signature & stamp
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(68, 934);
    ctx.lineTo(420, 934);
    ctx.stroke();
    txt(ctx, `SIGNATURE: ${f.policyholder}`, 68, 962, 16, '600', '#475569');
    txt(ctx, `DATE SIGNED: ${sheet.incidentDate || '2026-12-15'}`, 460, 962, 16, '600', '#475569');

    // Received mailroom stamp
    ctx.save();
    ctx.translate(658, 868);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.strokeRect(-96, -34, 192, 68);
    txt(ctx, 'RECEIVED', 0, -2, 22, '700', '#dc2626', 'center');
    txt(ctx, 'MAILROOM ADF', 0, 22, 13, '700', '#dc2626', 'center');
    ctx.restore();

    // Footer QR & metadata
    drawBarcodeOrFallback(ctx, 'qrcode', sheet.trackingCode, 712, 976, 86, 86, { scale: 3, height: 18, padding: 3 });
    txt(ctx, `PAGE ${sheet.sheetNo} FRONT  ·  ${sheet.trackingCode}  ·  SYNTHETIC DEMO`, 52, 1044, 14, '400', '#64748b');
}

function drawInvoiceFront(ctx, sheet) {
    const f = sheet.frontFields;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(52, 52, 746, 112);
    txt(ctx, sheet.vendor || 'Authorized Service Provider', 78, 102, 28, '700', '#ffffff');
    txt(ctx, `INVOICE NO: ${sheet.invoiceNo || 'INV-90241'}   ·   DATE: ${sheet.incidentDate || '2026-12-14'}`, 78, 138, 16, '600', '#cbd5e1');

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(52, 192, 746, 144);
    ctx.strokeRect(52, 192, 746, 144);
    txt(ctx, `CLAIM NO: ${f.claimNo}`, 76, 236, 24, '700', '#0f172a');
    txt(ctx, `POLICYHOLDER: ${f.policyholder}`, 76, 278, 21, '600', '#334155');
    txt(ctx, `POLICY ID: ${f.policyId}`, 76, 314, 19, '400', '#475569');
    drawBarcodeOrFallback(ctx, 'qrcode', sheet.trackingCode, 668, 206, 116, 116, { scale: 3, height: 18, padding: 4 });

    let y = 382;
    ctx.fillStyle = '#334155';
    ctx.fillRect(52, y, 746, 44);
    txt(ctx, 'SERVICE / PARTS LINE ITEM', 76, y + 29, 17, '700', '#ffffff');
    txt(ctx, 'CHARGED', 774, y + 29, 17, '700', '#ffffff', 'right');
    y += 44;
    (sheet.lineItems || [['Service Total', f.totalAmount]]).forEach(([desc, amt], idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
        ctx.fillRect(52, y, 746, 62);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(52, y, 746, 62);
        txt(ctx, desc, 76, y + 38, 20, '400', '#0f172a');
        txt(ctx, amt, 774, y + 38, 20, '700', '#0f172a', 'right', 'Consolas, monospace');
        y += 62;
    });

    y += 28;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(420, y, 378, 68);
    txt(ctx, 'TOTAL CLAIMED:', 444, y + 43, 20, '700', '#cbd5e1');
    txt(ctx, f.totalAmount, 774, y + 45, 28, '700', '#ffffff', 'right', 'Consolas, monospace');

    // Footer barcode
    drawBarcodeOrFallback(ctx, 'code128', sheet.trackingCode, 52, 916, 420, 96, {
        scale: 3, height: 12, includetext: true, textsize: 9, padding: 6
    });
    txt(ctx, 'PAYMENT TERMS: NET 30 · VERIFIED ESTIMATE', 52, 1044, 15, '600', '#64748b');
}

function drawReceiptFront(ctx, sheet) {
    const f = sheet.frontFields;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    // Carrier page background so narrow receipt sits inside letter scan frame
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(190, 84, 470, 918);
    ctx.strokeRect(190, 84, 470, 918);
    ctx.setLineDash([]);

    txt(ctx, sheet.vendor || 'HARBORVIEW PHARMACY', 425, 146, 28, '700', '#111827', 'center', 'Consolas, monospace');
    txt(ctx, `RECEIPT: ${sheet.receiptNo || 'RX-77412'}`, 425, 186, 19, '600', '#334155', 'center', 'Consolas, monospace');
    txt(ctx, `DATE: ${sheet.incidentDate || '2026-12-16'}`, 425, 218, 18, '400', '#475569', 'center', 'Consolas, monospace');

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(228, 248);
    ctx.lineTo(622, 248);
    ctx.stroke();

    txt(ctx, `CLAIM NO: ${f.claimNo}`, 232, 294, 21, '700', '#0f172a', 'left', 'Consolas, monospace');
    txt(ctx, `PATIENT: ${f.policyholder}`, 232, 330, 19, '600', '#1e293b', 'left', 'Consolas, monospace');
    txt(ctx, `POLICY ID: ${f.policyId}`, 232, 364, 18, '400', '#334155', 'left', 'Consolas, monospace');

    let y = 434;
    (sheet.lineItems || [['Prescription', f.totalAmount]]).forEach(([item, amt]) => {
        txt(ctx, item, 232, y, 18, '400', '#1e293b', 'left', 'Consolas, monospace');
        txt(ctx, amt, 618, y, 18, '700', '#0f172a', 'right', 'Consolas, monospace');
        y += 46;
    });

    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(228, y + 12);
    ctx.lineTo(622, y + 12);
    ctx.stroke();

    txt(ctx, 'TOTAL CLAIMED:', 232, y + 60, 22, '700', '#0f172a', 'left', 'Consolas, monospace');
    txt(ctx, f.totalAmount, 618, y + 60, 24, '700', '#0f172a', 'right', 'Consolas, monospace');

    drawBarcodeOrFallback(ctx, 'code128', sheet.trackingCode, 250, 770, 350, 118, {
        scale: 3, height: 14, includetext: true, textsize: 9, padding: 6
    });
    txt(ctx, 'THERMAL RECEIPT — RETAIN FOR CLAIMS', 425, 944, 14, '600', '#64748b', 'center', 'Consolas, monospace');
    if (sheet.upsideDown) {
        txt(ctx, 'FED 180° INVERTED', 425, 976, 13, '700', '#d97706', 'center', 'Consolas, monospace');
    }
}

function drawIdCopyFront(ctx, sheet) {
    const f = sheet.frontFields;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    txt(ctx, 'POLICYHOLDER IDENTITY VERIFICATION COPY', 425, 94, 24, '700', '#0f172a', 'center');
    txt(ctx, `CLAIM NO: ${f.claimNo}  ·  POLICY ID: ${f.policyId}`, 425, 132, 19, '600', '#475569', 'center');

    // Simulated photocopied ID card frame
    ctx.fillStyle = '#f1f5f9';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(145, 220, 560, 340);
    ctx.strokeRect(145, 220, 560, 340);
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(145, 220, 560, 70);
    txt(ctx, 'STATE DRIVER LICENSE — SYNTHETIC COPY', 175, 263, 21, '700', '#ffffff');

    // Portrait silhouette
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(175, 320, 136, 174);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(243, 382, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(243, 470, 50, 40, 0, Math.PI, 0);
    ctx.fill();

    txt(ctx, `POLICYHOLDER: ${f.policyholder}`, 340, 356, 22, '700', '#0f172a');
    txt(ctx, 'ID NO: D-994-281-77', 340, 402, 20, '600', '#1e293b', 'left', 'Consolas, monospace');
    txt(ctx, 'CLASS: C   EXP: 08/2030', 340, 444, 19, '400', '#334155');
    txt(ctx, 'VERIFIED FOR FILE ONLY', 340, 488, 17, '700', '#0f766e');

    drawBarcodeOrFallback(ctx, 'code128', sheet.trackingCode, 210, 640, 430, 108, {
        scale: 3, height: 12, includetext: true, textsize: 9, padding: 6
    });
    txt(ctx, 'ZERO-CLOUD LOCAL ARCHIVE COPY  ·  SYNTHETIC DATA', 425, 1020, 15, '400', '#64748b', 'center');
}

function drawTermsBack(ctx, sheet) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 850, 1100);

    ctx.fillStyle = '#334155';
    ctx.fillRect(52, 52, 746, 56);
    txt(ctx, `${(sheet.backTitle || 'POLICY TERMS & CONDITIONS').toUpperCase()} — ${sheet.caseId}`, 76, 88, 20, '700', '#ffffff');

    const paragraphs = [
        '1. NOTICE OF LOSS. The insured shall submit written documentation, itemized repair estimates, medical bills, or receipts within the reporting window specified in the declarations page.',
        '2. DUPLEX CONTENT RETENTION. This reverse side contains binding policy conditions and must NOT be discarded as a blank duplex back page during high-speed ADF batch scanning.',
        '3. SUBROGATION & COOPERATION. Upon claim settlement, Meridian Mutual Insurance assumes recovery rights against liable third parties to the extent of amounts paid under this policy.',
        '4. FRAUD WARNING. Any person who knowingly presents a false or fraudulent claim for payment of a loss or benefit may be subject to criminal prosecution and civil penalties.',
        '5. ELECTRONIC ARCHIVAL. Scanned claim packets are retained in searchable PDF/A-3b format with client-side OCR text layers generated locally without external document transmission.'
    ];
    let cy = 160;
    paragraphs.forEach(p => {
        cy = wrapText(ctx, p, 62, cy, 726, 30, '400 18px "Open Sans", Arial, sans-serif', '#1e293b') + 24;
    });
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 130, 746, 840);
    txt(ctx, `CLAIM NO: ${sheet.caseId}  ·  PAGE ${sheet.sheetNo} REVERSE  ·  NON-BLANK DUPLEX SIDE`, 425, 1020, 15, '600', '#475569', 'center');
}

function drawFrontContent(ctx, sheet) {
    if (sheet.kind === 'separator') drawSeparatorFront(ctx, sheet);
    else if (sheet.kind === 'invoice') drawInvoiceFront(ctx, sheet);
    else if (sheet.kind === 'receipt') drawReceiptFront(ctx, sheet);
    else if (sheet.kind === 'id-copy') drawIdCopyFront(ctx, sheet);
    else drawFormFront(ctx, sheet);
}

function applyThermalFade(ctx, w, h, fadePct) {
    if (fadePct <= 0) return;
    const f = Math.min(100, Math.max(0, fadePct)) / 100;
    ctx.save();
    ctx.fillStyle = `rgba(248, 245, 232, ${(f * 0.56).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
}

function applyPaperGrain(ctx, w, h, amount, seed) {
    if (amount <= 0) return;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const rng = mulberry32(seed);
    const amp = amount * 28;
    for (let i = 0; i < d.length; i += 4) {
        const n = (rng() - 0.5) * amp;
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
}

function applyPixelType(ctx, w, h, pixelType) {
    if (pixelType === 2) return; // RGB color
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    if (pixelType === 1) {
        for (let i = 0; i < d.length; i += 4) {
            const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = d[i + 1] = d[i + 2] = lum;
        }
    } else if (pixelType === 0) {
        for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const v = lum < 168 ? 0 : 255;
            d[i] = d[i + 1] = d[i + 2] = v;
        }
    }
    ctx.putImageData(img, 0, 0);
}

function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
        if (typeof canvas.toBlob !== 'function') {
            reject(new Error('Canvas.toBlob is not available in this browser.'));
            return;
        }
        canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error('Failed to encode scanned sheet PNG.'));
        }, 'image/png');
    });
}

export async function renderSheetSide(sheet, side, settings = {}) {
    const dpi = DPI_SIZES[settings.resolution] ? settings.resolution : 200;
    const { w, h } = DPI_SIZES[dpi];
    const pixelType = settings.pixelType !== undefined ? Number(settings.pixelType) : 2;
    const bleedThroughPct = Math.max(0, Math.min(100, Number(settings.bleedThroughPct ?? 0)));
    const thermalFadePct = Math.max(0, Math.min(100, Number(settings.thermalFadePct ?? 0)));
    const skewDeg = Number.isFinite(sheet.injectedSkewDeg) ? sheet.injectedSkewDeg : 0;

    // Render base front content at 850x1100 virtual coordinates scaled to target DPI
    const frontRaw = document.createElement('canvas');
    frontRaw.width = w;
    frontRaw.height = h;
    const fCtx = frontRaw.getContext('2d');
    fCtx.save();
    fCtx.scale(w / 850, h / 1100);
    drawFrontContent(fCtx, sheet);
    fCtx.restore();

    let sourceCanvas;
    let isTrueBlank = false;
    let appliedAngle = side === 'front' ? skewDeg : -skewDeg * 0.85;
    let appliedUpsideDown = false;

    if (side === 'front') {
        sourceCanvas = frontRaw;
        if (sheet.thermal && thermalFadePct > 0) {
            applyThermalFade(fCtx, w, h, thermalFadePct);
        }
        appliedUpsideDown = Boolean(sheet.upsideDown);
    } else {
        sourceCanvas = document.createElement('canvas');
        sourceCanvas.width = w;
        sourceCanvas.height = h;
        const bCtx = sourceCanvas.getContext('2d');
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(0, 0, w, h);

        if (sheet.hasBackContent) {
            bCtx.save();
            bCtx.scale(w / 850, h / 1100);
            drawTermsBack(bCtx, sheet);
            bCtx.restore();
            isTrueBlank = false;
        } else {
            isTrueBlank = true;
            if (bleedThroughPct > 0) {
                bCtx.save();
                bCtx.translate(w, 0);
                bCtx.scale(-1, 1);
                bCtx.globalAlpha = (bleedThroughPct / 100) * 0.36;
                bCtx.drawImage(frontRaw, 0, 0);
                bCtx.restore();
                if (bleedThroughPct > 15) {
                    applyPaperGrain(bCtx, w, h, (bleedThroughPct - 15) / 85, sheet.sheetNo * 97 + 13);
                }
            }
        }
    }

    // Apply physical ADF rotation / upside-down flip onto final scanner output canvas
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const oCtx = out.getContext('2d');
    const shouldRotate = Math.abs(appliedAngle) >= 0.05 || appliedUpsideDown;
    if (shouldRotate && !(isTrueBlank && bleedThroughPct === 0)) {
        // Subtle gray scanner backing strip in corners exposed by sheet skew
        oCtx.fillStyle = '#dfe5ec';
        oCtx.fillRect(0, 0, w, h);
        oCtx.save();
        oCtx.translate(w / 2, h / 2);
        const totalDeg = appliedAngle + (appliedUpsideDown ? 180 : 0);
        oCtx.rotate((totalDeg * Math.PI) / 180);
        // Subtle paper drop edge for realism and clear skew geometry
        oCtx.shadowColor = 'rgba(15, 23, 42, 0.22)';
        oCtx.shadowBlur = 8;
        oCtx.drawImage(sourceCanvas, -w / 2, -h / 2);
        oCtx.restore();
    } else {
        oCtx.drawImage(sourceCanvas, 0, 0);
    }

    // Apply pixel depth (RGB / Gray / B&W)
    if (!(isTrueBlank && bleedThroughPct === 0)) {
        applyPixelType(oCtx, w, h, pixelType);
    }

    const blob = await canvasToBlob(out);
    const fileName = `sheet-${String(sheet.sheetNo).padStart(2, '0')}-${side}.png`;
    const file = typeof File === 'function' ? new File([blob], fileName, { type: 'image/png' }) : blob;
    const previewUrl = URL.createObjectURL(blob);

    return {
        canvas: out,
        blob,
        file,
        previewUrl,
        groundTruth: {
            sheetNo: sheet.sheetNo,
            side,
            title: side === 'front' ? sheet.title : (sheet.hasBackContent ? (sheet.backTitle || 'Policy Terms (Back)') : `${sheet.title} (Blank Back)`),
            isTrueBlank,
            isSeparator: side === 'front' && sheet.kind === 'separator',
            separatorPayload: side === 'front' ? sheet.separatorPayload : null,
            expectedCaseId: sheet.caseId,
            category: sheet.category,
            injectedSkewDeg: isTrueBlank && bleedThroughPct === 0 ? 0 : round1(appliedAngle),
            upsideDown: appliedUpsideDown,
            expectedFields: sheet.frontFields || null
        }
    };
}

export function extractClaimFields(ocrText) {
    const text = String(ocrText || '');
    const pick = (regex) => {
        const m = regex.exec(text);
        return m ? m[1].trim() : null;
    };
    return {
        claimNo: pick(/CLAIM\s*(?:NO|#|NUMBER)\s*[:.]?\s*(CLM-\d{4,6})/i) || pick(/\b(CLM-\d{4,6})\b/i),
        policyId: pick(/POLICY\s*ID\s*[:.]?\s*(POL-\d{5,8})/i) || pick(/\b(POL-\d{5,8})\b/i),
        policyholder: pick(/(?:POLICYHOLDER|PATIENT)\s*[:.]?\s*([A-Z][A-Za-z'’\-]+(?:\s+[A-Z][A-Za-z'’\-]+){1,2})/i),
        totalAmount: pick(/TOTAL\s*(?:CLAIMED(?:\s*AMOUNT)?)?\s*[:.]?\s*(\$[\d,]+\.\d{2})/i) || pick(/(\$\s*[\d,]+\.\d{2})/)
    };
}
