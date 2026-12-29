/*
 * Procedural Freight Dock Waybill, BoL (NCR Carbonless Copy) & POD Generator.
 * Features real bwip-js GS1-128 / Code 128 tracking barcodes, tractor-feed
 * sprocket-hole dark borders (trimmable via DWT CropAsync), faint carbonless
 * NCR blue/pink copy fade, heavy overlapping rubber customs stamps, and blank
 * duplex back pages.
 */

export const FREIGHT_STACK = [
    { id: 's1-sep', kind: 'patch', shipment: 'BOL-78412', title: 'Patch Separator — BOL-78412', barcodeText: 'PATCH:BOL-78412', ncr: null },
    { id: 's1-bol', kind: 'bol', shipment: 'BOL-78412', title: 'Bill of Lading (NCR Blue Copy)', barcodeText: '00106141411234567897', ncr: 'blue', pieces: '24', weight: '1,420 kg', signer: 'M. Rodriguez', hasBlankBack: true },
    { id: 's1-pod', kind: 'pod', shipment: 'BOL-78412', title: 'Signed Proof of Delivery (Stamp)', barcodeText: 'POD:BOL-78412-01', ncr: null, stamp: 'CUSTOMS CLEARED', pieces: '24', weight: '1,420 kg', signer: 'M. Rodriguez' },
    { id: 's2-sep', kind: 'patch', shipment: 'BOL-78495', title: 'Patch Separator — BOL-78495', barcodeText: 'PATCH:BOL-78495', ncr: null },
    { id: 's2-bol', kind: 'bol', shipment: 'BOL-78495', title: 'Air Waybill (NCR Pink Copy)', barcodeText: '00106141419876543210', ncr: 'pink', pieces: '8', weight: '310 kg', signer: 'J. Tanaka', hasBlankBack: true },
    { id: 's2-pod', kind: 'pod', shipment: 'BOL-78495', title: 'Dock Receiving POD (Stamped)', barcodeText: 'POD:BOL-78495-01', ncr: null, stamp: 'SIGNED / DAMAGED', pieces: '8', weight: '310 kg', signer: 'J. Tanaka' }
];

function txt(ctx, s, x, y, size = 18, weight = '400', color = '#0f172a', align = 'left', family = 'Consolas, monospace') {
    ctx.save(); ctx.font = `${weight} ${size}px ${family}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(String(s), x, y); ctx.restore();
}

function drawBc(ctx, bcid, text, x, y, maxW, maxH) {
    const bwip = typeof window !== 'undefined' ? window.bwipjs : null;
    if (!bwip || typeof bwip.toCanvas !== 'function') return;
    try {
        const c = document.createElement('canvas');
        bwip.toCanvas(c, { bcid, text, scale: 3, height: 14, includetext: true, textsize: 9, backgroundcolor: 'ffffff', barcolor: '111827', paddingwidth: 6, paddingheight: 4 });
        const r = Math.min(maxW / c.width, maxH / c.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, x, y, c.width * r, c.height * r);
    } catch { /* ignore */ }
}

function drawSprocketBorders(ctx, w, h) {
    // Dark continuous tractor-feed margins on left & right edges (ideal for DWT CropAsync!)
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 52, h);
    ctx.fillRect(w - 52, 0, 52, h);
    ctx.fillStyle = '#0f172a';
    for (let y = 32; y < h; y += 54) {
        ctx.beginPath(); ctx.arc(26, y, 10, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w - 26, y, 10, 0, Math.PI * 2); ctx.fill();
    }
}

function drawRubberStamp(ctx, text, cx, cy, opacityPct, color = '#dc2626') {
    if (opacityPct <= 0) return;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-0.18);
    ctx.globalAlpha = Math.max(0.15, Math.min(0.9, opacityPct / 100));
    ctx.strokeStyle = color; ctx.lineWidth = 6;
    ctx.strokeRect(-185, -42, 370, 84);
    txt(ctx, text, 0, 8, 30, '700', color, 'center', 'Arial, sans-serif');
    txt(ctx, 'DOCK #4 · 2026-12-28', 0, 30, 13, '700', color, 'center', 'Consolas, monospace');
    ctx.restore();
}

function blobOf(c) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('PNG encode failed')), 'image/png')); }

export async function renderFreightPage(spec, opts = {}) {
    const ncrFadePct = Number(opts.ncrFadePct ?? 45);
    const stampPct = Number(opts.stampPct ?? 65);
    const sprocket = opts.sprocket !== false;
    const skew = spec.kind === 'blank' ? 0 : (((spec.idx || 1) % 2 === 0 ? 1 : -1) * Number(opts.skewJitter ?? 2.4));

    const w = 850, h = 1100;
    const raw = document.createElement('canvas'); raw.width = w; raw.height = h;
    const ctx = raw.getContext('2d');

    if (spec.kind === 'blank') {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    } else {
        const bg = spec.ncr === 'blue' ? '#eff6ff' : spec.ncr === 'pink' ? '#fdf2f8' : '#ffffff';
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
        const inkAlpha = spec.ncr ? Math.max(0.32, 1 - (ncrFadePct / 100) * 0.65) : 1;
        ctx.save(); ctx.globalAlpha = inkAlpha;
        const inkColor = spec.ncr === 'blue' ? '#1e3a8a' : spec.ncr === 'pink' ? '#831843' : '#0f172a';

        if (spec.kind === 'patch') {
            ctx.fillStyle = '#0f172a'; ctx.fillRect(72, 60, w - 144, 120);
            ctx.fillStyle = '#f59e0b'; ctx.fillRect(72, 168, w - 144, 12);
            txt(ctx, 'SHIPMENT PATCH SEPARATOR', w / 2, 114, 28, '700', '#ffffff', 'center', 'Arial, sans-serif');
            txt(ctx, spec.shipment, w / 2, 154, 22, '700', '#fde68a', 'center');
            drawBc(ctx, 'code128', spec.barcodeText, 120, 360, w - 240, 190);
            txt(ctx, spec.barcodeText, w / 2, 595, 24, '700', '#0f172a', 'center');
            txt(ctx, 'DO NOT PUSH TO WMS — SPLIT BOUNDARY ONLY', w / 2, 920, 16, '600', '#64748b', 'center', 'Arial, sans-serif');
        } else if (spec.kind === 'bol') {
            ctx.fillStyle = '#1e293b'; ctx.fillRect(72, 56, w - 144, 96);
            txt(ctx, 'CROSS-BORDER BILL OF LADING', 94, 106, 26, '700', '#ffffff', 'left', 'Arial, sans-serif');
            txt(ctx, `SHIPMENT: ${spec.shipment}  ·  ${spec.ncr ? spec.ncr.toUpperCase() + ' NCR COPY' : 'ORIGINAL'}`, 94, 138, 16, '600', '#fde68a');
            drawBc(ctx, 'gs1-128', `(00)${spec.barcodeText.slice(2)}`, 86, 184, w - 172, 112);
            txt(ctx, `BOL NO: ${spec.shipment}`, 88, 360, 24, '700', inkColor);
            txt(ctx, `PIECES: ${spec.pieces} PLT`, 88, 412, 22, '600', inkColor);
            txt(ctx, `GROSS WEIGHT: ${spec.weight}`, 88, 462, 22, '600', inkColor);
            txt(ctx, `SIGNER: ${spec.signer}`, 88, 512, 22, '600', inkColor);
            txt(ctx, 'ORIGIN: PORT OF SHANGHAI  →  DEST: PORT OF SEATTLE', 88, 592, 17, '600', inkColor);
            txt(ctx, 'CONSIGNEE: Pacific Logistics Distribution Hub #4', 88, 636, 18, '400', inkColor, 'left', 'Arial, sans-serif');
            drawRubberStamp(ctx, 'CUSTOMS CLEARED', 520, 740, stampPct * 0.7, '#0f766e');
        } else {
            ctx.fillStyle = '#0f172a'; ctx.fillRect(72, 56, w - 144, 92);
            txt(ctx, 'PROOF OF DELIVERY (POD)', 94, 114, 28, '700', '#ffffff', 'left', 'Arial, sans-serif');
            txt(ctx, `BOL NO: ${spec.shipment}`, 88, 220, 24, '700', '#0f172a');
            txt(ctx, `PIECES: ${spec.pieces} PLT   WEIGHT: ${spec.weight}`, 88, 270, 21, '600', '#1e293b');
            txt(ctx, `SIGNER: ${spec.signer}`, 88, 320, 21, '600', '#1e293b');
            drawBc(ctx, 'code128', spec.barcodeText, 88, 400, 440, 108);
            ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(88, 720); ctx.lineTo(440, 720); ctx.stroke();
            txt(ctx, `DRIVER / RECEIVER SIGNATURE: ${spec.signer}`, 88, 754, 16, '600', '#475569');
            drawRubberStamp(ctx, spec.stamp || 'RECEIVED OK', 430, 560, stampPct, spec.stamp?.includes('DAMAGED') ? '#dc2626' : '#0f766e');
        }
        ctx.restore();
        if (sprocket) drawSprocketBorders(ctx, w, h);
    }

    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const octx = out.getContext('2d');
    if (Math.abs(skew) >= 0.1) {
        octx.fillStyle = '#cbd5e1'; octx.fillRect(0, 0, w, h);
        octx.save(); octx.translate(w / 2, h / 2); octx.rotate((skew * Math.PI) / 180); octx.drawImage(raw, -w / 2, -h / 2); octx.restore();
    } else octx.drawImage(raw, 0, 0);

    const blob = await blobOf(out);
    const file = typeof File === 'function' ? new File([blob], `${spec.id}.png`, { type: 'image/png' }) : blob;
    return { canvas: out, blob, file, previewUrl: URL.createObjectURL(blob), spec, isTrueBlank: spec.kind === 'blank' };
}

export function extractFreightFields(text) {
    const s = String(text || '');
    const pick = (re) => { const m = re.exec(s); return m ? m[1].trim() : null; };
    return {
        bol: pick(/\b(BOL-\d{4,7})\b/i),
        pieces: pick(/PIECES\s*[:.]?\s*(\d+)/i),
        weight: pick(/WEIGHT\s*[:.]?\s*([\d,]+\s*kg)/i),
        signer: pick(/SIGNER\s*[:.]?\s*([A-Z]\.\s*[A-Za-z]+)/i)
    };
}
