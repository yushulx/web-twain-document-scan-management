/*
 * Procedural Zero-Cloud Hospital Patient Intake packet generator.
 * Creates plastic insurance card (front + short-edge flipped back with specular
 * glare), lab requisition (real bwip-js Data Matrix), clinical intake form (real
 * Code 128 MRN), faxed referral (horizontal banding noise), consent form and
 * blank duplex backs.
 */

export const PATIENT_PACKET = [
    { id: 'ins-front', kind: 'insurance-front', tag: 'INSURANCE', title: 'Insurance Card (Front)', slot: 'card', barcodeType: 'code128', barcodeText: 'INS:MB-9942081', hasBack: true },
    { id: 'ins-back', kind: 'insurance-back', tag: 'INSURANCE', title: 'Insurance Card (Back — Short-Edge Flip)', slot: 'card', barcodeType: 'code128', barcodeText: 'RXBIN:004336', flipped180: true },
    { id: 'lab-req', kind: 'lab', tag: 'LAB', title: 'Lab Requisition (Data Matrix)', slot: 'adf', barcodeType: 'datamatrix', barcodeText: 'LAB:ORD-77104:MRN-558210', hasBlankBack: true },
    { id: 'clinical', kind: 'clinical', tag: 'CLINICAL', title: 'Clinical Intake Form (Code 128 MRN)', slot: 'adf', barcodeType: 'code128', barcodeText: 'MRN:558210:CLINICAL', hasBlankBack: true },
    { id: 'fax-ref', kind: 'fax', tag: 'CLINICAL', title: 'Faxed Specialist Referral', slot: 'adf', barcodeType: 'code128', barcodeText: 'REF:88210:CARDIO' },
    { id: 'consent', kind: 'consent', tag: 'CONSENT', title: 'Signed HIPAA Consent & ROI', slot: 'adf', barcodeType: 'code128', barcodeText: 'CONSENT:MRN-558210', hasBlankBack: true }
];

export const PATIENT_GROUND_TRUTH = {
    name: 'Hannah Alvarez',
    mrn: 'MRN-558210',
    memberId: 'MB-9942081',
    plan: 'Cascadia PPO Gold',
    labOrder: 'ORD-77104'
};

function txt(ctx, s, x, y, size = 18, weight = '400', color = '#0f172a', align = 'left', family = '"Open Sans", Arial, sans-serif') {
    ctx.save(); ctx.font = `${weight} ${size}px ${family}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(String(s), x, y); ctx.restore();
}

function drawBc(ctx, bcid, text, x, y, maxW, maxH) {
    const bwip = typeof window !== 'undefined' ? window.bwipjs : null;
    if (!bwip || typeof bwip.toCanvas !== 'function') return;
    try {
        const c = document.createElement('canvas');
        bwip.toCanvas(c, { bcid, text, scale: 3, height: bcid === 'datamatrix' ? 20 : 12, includetext: bcid !== 'datamatrix', textsize: 8, backgroundcolor: 'ffffff', barcolor: '0f172a', paddingwidth: 5, paddingheight: 4 });
        const r = Math.min(maxW / c.width, maxH / c.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, x, y, c.width * r, c.height * r);
    } catch { /* ignore */ }
}

function applyGlare(ctx, w, h, glarePct) {
    if (glarePct <= 0) return;
    const g = ctx.createLinearGradient(w * 0.1, h * 0.05, w * 0.85, h * 0.9);
    const a = (glarePct / 100) * 0.65;
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, `rgba(255,255,255,${a.toFixed(2)})`);
    g.addColorStop(0.55, `rgba(255,255,255,${(a * 0.95).toFixed(2)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

function applyFaxNoise(ctx, w, h, faxPct) {
    if (faxPct <= 0) return;
    const a = (faxPct / 100) * 0.35;
    ctx.fillStyle = `rgba(30, 41, 59, ${a.toFixed(2)})`;
    for (let y = 0; y < h; y += 9) ctx.fillRect(0, y, w, (y % 27 === 0) ? 2 : 1);
    ctx.fillStyle = `rgba(241, 245, 249, ${(faxPct / 100 * 0.32).toFixed(2)})`;
    ctx.fillRect(0, 0, w, h);
}

function blobOf(c) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('PNG error')), 'image/png')); }

export async function renderClinicalPage(spec, opts = {}) {
    const glarePct = Number(opts.glarePct ?? 35);
    const faxPct = Number(opts.faxPct ?? 45);
    const skewJitter = Number(opts.skewJitter ?? 2.2);
    const shortEdgeFlip = opts.shortEdgeFlip !== false;

    const isCard = spec.slot === 'card';
    const w = 850, h = 1100;
    const raw = document.createElement('canvas'); raw.width = w; raw.height = h;
    const ctx = raw.getContext('2d');
    ctx.fillStyle = isCard ? '#e2e8f0' : '#ffffff'; ctx.fillRect(0, 0, w, h);

    if (spec.kind === 'insurance-front') {
        const cx = 115, cy = 340, cw = 620, ch = 390;
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#0d9488'; ctx.lineWidth = 4;
        ctx.fillRect(cx, cy, cw, ch); ctx.strokeRect(cx, cy, cw, ch);
        ctx.fillStyle = '#0f766e'; ctx.fillRect(cx, cy, cw, 82);
        txt(ctx, 'CASCADIA HEALTH — PPO GOLD', cx + 24, cy + 48, 26, '700', '#ffffff');
        txt(ctx, `MEMBER: ${PATIENT_GROUND_TRUTH.name}`, cx + 26, cy + 132, 22, '700', '#0f172a');
        txt(ctx, `MEMBER ID: ${PATIENT_GROUND_TRUTH.memberId}`, cx + 26, cy + 174, 21, '700', '#0f766e', 'left', 'Consolas, monospace');
        txt(ctx, 'GROUP: GRP-80412   COPAY: $25 PCP', cx + 26, cy + 214, 18, '600', '#334155');
        drawBc(ctx, 'code128', spec.barcodeText, cx + 26, cy + 250, 380, 96);
        applyGlare(ctx, w, h, glarePct);
    } else if (spec.kind === 'insurance-back') {
        const cx = 115, cy = 340, cw = 620, ch = 390;
        ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#0d9488'; ctx.lineWidth = 4;
        ctx.fillRect(cx, cy, cw, ch); ctx.strokeRect(cx, cy, cw, ch);
        ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + 18, cy + 26, cw - 36, 52);
        txt(ctx, 'PHARMACY CLAIMS: RXBIN 004336 · PCN CASC', cx + 28, cy + 124, 19, '700', '#0f172a', 'left', 'Consolas, monospace');
        txt(ctx, 'CLAIMS PO BOX 4410, SEATTLE WA 98104', cx + 28, cy + 162, 17, '400', '#334155');
        txt(ctx, 'PRE-AUTH: 800-555-0148 (24/7 NURSE LINE)', cx + 28, cy + 198, 17, '600', '#0f766e');
        drawBc(ctx, 'code128', spec.barcodeText, cx + 28, cy + 240, 340, 92);
        applyGlare(ctx, w, h, glarePct);
    } else if (spec.kind === 'lab') {
        ctx.fillStyle = '#0f172a'; ctx.fillRect(52, 52, 746, 108);
        txt(ctx, 'DIAGNOSTIC LAB REQUISITION', 78, 104, 28, '700', '#ffffff');
        txt(ctx, `ORDER: ${PATIENT_GROUND_TRUTH.labOrder}   ·   MRN: ${PATIENT_GROUND_TRUTH.mrn}`, 78, 140, 17, '600', '#5eead4', 'left', 'Consolas, monospace');
        drawBc(ctx, 'datamatrix', spec.barcodeText, 646, 200, 146, 146);
        txt(ctx, `PATIENT: ${PATIENT_GROUND_TRUTH.name}`, 68, 224, 23, '700', '#0f172a');
        txt(ctx, `MRN: ${PATIENT_GROUND_TRUTH.mrn}`, 68, 266, 21, '600', '#0f766e', 'left', 'Consolas, monospace');
        txt(ctx, `MEMBER ID: ${PATIENT_GROUND_TRUTH.memberId}`, 68, 306, 20, '600', '#334155', 'left', 'Consolas, monospace');
        txt(ctx, 'ORDERED PANELS: CBC w/ DIFF · CMP · HbA1c · LIPID', 68, 410, 20, '700', '#0f172a');
        txt(ctx, 'FASTING REQUIRED: YES (10 HOURS) · PRIORITY: ROUTINE', 68, 456, 18, '400', '#334155');
        txt(ctx, 'Zero-cloud local intake — Data Matrix decoded in DWT service.', 68, 990, 15, '400', '#64748b');
    } else if (spec.kind === 'clinical') {
        ctx.fillStyle = '#0f766e'; ctx.fillRect(52, 52, 746, 106);
        txt(ctx, 'OUTPATIENT CLINICAL INTAKE FORM', 78, 104, 28, '700', '#ffffff');
        txt(ctx, `MRN: ${PATIENT_GROUND_TRUTH.mrn}   ·   SYNTHETIC HIPAA DEMO`, 78, 138, 16, '600', '#ccfbf1');
        txt(ctx, `PATIENT: ${PATIENT_GROUND_TRUTH.name}`, 72, 220, 23, '700', '#0f172a');
        txt(ctx, `MEMBER ID: ${PATIENT_GROUND_TRUTH.memberId}`, 72, 262, 20, '600', '#334155', 'left', 'Consolas, monospace');
        txt(ctx, `PLAN: ${PATIENT_GROUND_TRUTH.plan}`, 72, 302, 20, '400', '#334155');
        drawBc(ctx, 'code128', spec.barcodeText, 72, 356, 460, 102);
        txt(ctx, 'ALLERGIES: None Known  |  TEMP: 98.4°F  |  BP: 118/76', 72, 540, 19, '600', '#1e293b');
        txt(ctx, 'CHIEF COMPLAINT: Annual preventive wellness screening.', 72, 588, 19, '400', '#334155');
    } else if (spec.kind === 'fax') {
        txt(ctx, 'FACSIMILE TRANSMITTAL — REFERRAL', 72, 92, 26, '700', '#1e293b', 'left', 'Consolas, monospace');
        txt(ctx, `FROM: NORTHWEST CARDIOLOGY · FAX 206-555-0182`, 72, 138, 18, '600', '#334155', 'left', 'Consolas, monospace');
        txt(ctx, `PATIENT: ${PATIENT_GROUND_TRUTH.name}   MRN: ${PATIENT_GROUND_TRUTH.mrn}`, 72, 220, 21, '700', '#0f172a', 'left', 'Consolas, monospace');
        txt(ctx, 'REFERRAL REASON: Baseline EKG & echocardiogram follow-up.', 72, 290, 19, '400', '#1e293b', 'left', 'Consolas, monospace');
        drawBc(ctx, 'code128', spec.barcodeText, 72, 400, 420, 96);
        applyFaxNoise(ctx, w, h, faxPct);
    } else if (spec.kind === 'consent') {
        ctx.fillStyle = '#1e293b'; ctx.fillRect(52, 52, 746, 98);
        txt(ctx, 'HIPAA CONSENT & RELEASE OF INFORMATION', 78, 112, 24, '700', '#ffffff');
        txt(ctx, `PATIENT: ${PATIENT_GROUND_TRUTH.name}   ·   MRN: ${PATIENT_GROUND_TRUTH.mrn}`, 72, 210, 20, '700', '#0f172a');
        txt(ctx, 'I authorize local archival digitization of my intake packet. Zero bytes', 72, 280, 19, '400', '#334155');
        txt(ctx, 'are transmitted to external cloud OCR or storage providers.', 72, 314, 19, '400', '#334155');
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(72, 560); ctx.lineTo(440, 560); ctx.stroke();
        txt(ctx, `SIGNED: ${PATIENT_GROUND_TRUTH.name}   DATE: 2026-12-28`, 72, 592, 17, '600', '#475569');
        drawBc(ctx, 'code128', spec.barcodeText, 72, 690, 440, 96);
    } else if (spec.kind === 'blank') {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    }

    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const octx = out.getContext('2d');
    const flip = Boolean(spec.flipped180 && shortEdgeFlip);
    const skew = spec.kind === 'blank' ? 0 : (((spec.idx || 1) % 2 === 0 ? 1 : -1) * skewJitter);
    if (flip || Math.abs(skew) >= 0.1) {
        octx.fillStyle = '#dbe2ea'; octx.fillRect(0, 0, w, h);
        octx.save(); octx.translate(w / 2, h / 2);
        octx.rotate(((skew + (flip ? 180 : 0)) * Math.PI) / 180);
        octx.drawImage(raw, -w / 2, -h / 2); octx.restore();
    } else {
        octx.drawImage(raw, 0, 0);
    }

    const blob = await blobOf(out);
    const file = typeof File === 'function' ? new File([blob], `${spec.id}.png`, { type: 'image/png' }) : blob;
    return { canvas: out, blob, file, previewUrl: URL.createObjectURL(blob), spec, isTrueBlank: spec.kind === 'blank', flipped180: flip, skew };
}

export function parseEhrFields(text) {
    const s = String(text || '');
    const pick = (re) => { const m = re.exec(s); return m ? m[1].trim() : null; };
    return {
        name: pick(/(?:PATIENT|MEMBER)\s*[:.]?\s*([A-Z][a-z]+\s+[A-Z][a-z]+)/i),
        mrn: pick(/\b(MRN-\d{5,8})\b/i),
        memberId: pick(/\b(MB-\d{6,9})\b/i),
        labOrder: pick(/\b(ORD-\d{4,7})\b/i)
    };
}
