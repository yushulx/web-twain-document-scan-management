/*
 * Bank Teller & KYC Flatbed document generator.
 *
 * Renders realistic banking KYC documents (ID card front/back, bank cheque,
 * utility bill, passport bio page) onto an A4 flatbed glass canvas with
 * configurable object X/Y position, rotation, half-open lid dark shadow border,
 * and pixel bit-depth simulation. Every item carries known normalized PII
 * bounding boxes so permanent DWT Erase() redaction targets real text areas.
 */

export const DOC_ITEMS = {
    'id-pair': {
        id: 'id-pair',
        label: 'ID Card (Front + Back Side-by-Side)',
        kind: 'id-pair',
        defaultAngle: 3.5,
        defaultX: 0,
        defaultY: -40,
        expectedFields: { holder: 'Daniel Carter', idNo: 'D-482-991-30', ssn: 'XXX-XX-7419', address: '1428 Pinewood Ave' },
        redactionPresets: {
            ssn: { label: 'ID / SSN Number', normRect: [0.42, 0.25, 0.80, 0.31] },
            address: { label: 'Home Address', normRect: [0.42, 0.35, 0.83, 0.41] },
            backBar: { label: 'Back Code Strip', normRect: [0.16, 0.69, 0.84, 0.77] }
        }
    },
    cheque: {
        id: 'cheque',
        label: 'Personal Bank Cheque ($3,450.00)',
        kind: 'cheque',
        defaultAngle: -4.2,
        defaultX: 0,
        defaultY: -60,
        expectedFields: { holder: 'Daniel Carter', account: '004829103844', routing: '121000358', amount: '$3,450.00' },
        redactionPresets: {
            account: { label: 'Account & Routing (MICR)', normRect: [0.12, 0.56, 0.76, 0.64] },
            address: { label: 'Payer Address', normRect: [0.12, 0.28, 0.46, 0.36] }
        }
    },
    utility: {
        id: 'utility',
        label: 'Utility Bill (Proof of Address)',
        kind: 'utility',
        defaultAngle: 2.4,
        defaultX: 0,
        defaultY: 0,
        expectedFields: { holder: 'Daniel Carter', account: 'UB-882104-9', address: '1428 Pinewood Ave', amount: '$184.62' },
        redactionPresets: {
            account: { label: 'Utility Account No.', normRect: [0.56, 0.17, 0.88, 0.24] },
            address: { label: 'Service Address', normRect: [0.10, 0.21, 0.48, 0.30] }
        }
    },
    passport: {
        id: 'passport',
        label: 'Passport Bio Page (MRZ)',
        kind: 'passport',
        defaultAngle: -2.8,
        defaultX: 0,
        defaultY: -30,
        expectedFields: { holder: 'CARTER DANIEL', idNo: 'P88241093', dob: '1989-05-14' },
        redactionPresets: {
            idNo: { label: 'Passport Number', normRect: [0.55, 0.30, 0.86, 0.36] },
            mrz: { label: 'Bottom MRZ Lines', normRect: [0.12, 0.64, 0.88, 0.73] }
        }
    }
};

const DPI_SIZES = {
    150: { w: 680, h: 880 },
    200: { w: 850, h: 1100 },
    300: { w: 1120, h: 1450 },
    600: { w: 1500, h: 1940 }
};

function txt(ctx, s, x, y, size = 18, weight = '400', color = '#0f172a', align = 'left', family = '"Open Sans", Arial, sans-serif') {
    ctx.save();
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(String(s), x, y);
    ctx.restore();
}

function drawBarcode(ctx, bcid, text, x, y, maxW, maxH, opts = {}) {
    const bwip = typeof window !== 'undefined' ? window.bwipjs : null;
    if (!bwip || typeof bwip.toCanvas !== 'function') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x, y, maxW, Math.min(28, maxH));
        return;
    }
    try {
        const c = document.createElement('canvas');
        bwip.toCanvas(c, {
            bcid,
            text,
            scale: opts.scale ?? 3,
            height: opts.height ?? 10,
            includetext: Boolean(opts.includetext),
            textsize: 9,
            backgroundcolor: 'ffffff',
            barcolor: '111827',
            paddingwidth: 4,
            paddingheight: 3
        });
        const r = Math.min(maxW / c.width, maxH / c.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, x, y, c.width * r, c.height * r);
    } catch { /* ignore */ }
}

function drawIdFront(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(x, y, w, 66);
    ctx.fillStyle = '#fe8e14';
    ctx.fillRect(x, y + 60, w, 6);
    txt(ctx, 'STATE IDENTIFICATION CARD — SYNTHETIC KYC', x + 18, y + 40, 20, '700', '#ffffff');

    // Photo placeholder
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 20, y + 86, 130, 170);
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.arc(x + 85, y + 148, 28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 85, y + 234, 48, 38, 0, Math.PI, 0); ctx.fill();

    txt(ctx, 'NAME: DANIEL CARTER', x + 174, y + 114, 22, '700', '#0f172a');
    txt(ctx, 'ID NO: D-482-991-30', x + 174, y + 158, 20, '700', '#0f172a', 'left', 'Consolas, monospace');
    txt(ctx, 'SSN: XXX-XX-7419', x + 174, y + 190, 17, '600', '#b91c1c', 'left', 'Consolas, monospace');
    txt(ctx, 'ADDR: 1428 PINEWOOD AVE', x + 174, y + 230, 18, '600', '#1e293b');
    txt(ctx, 'PORTLAND, OR 97209', x + 174, y + 258, 17, '400', '#334155');
    txt(ctx, 'DOB: 1989-05-14   EXP: 05/2031', x + 174, y + 296, 16, '600', '#475569');
    ctx.restore();
}

function drawIdBack(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 20, y + 24, w - 40, 48);
    txt(ctx, 'MAGNETIC STRIPE — BACK SIDE (SYNTHETIC)', x + 36, y + 54, 14, '600', '#cbd5e1', 'left', 'Consolas, monospace');

    txt(ctx, 'CLASS: C   RESTRICTIONS: NONE   ENDORSEMENTS: NONE', x + 26, y + 114, 15, '600', '#334155');
    txt(ctx, 'EMERGENCY CONTACT: 503-555-0194', x + 26, y + 148, 16, '600', '#0f172a');
    drawBarcode(ctx, 'code128', 'ID:D48299130-OR-2031', x + 26, y + 184, w - 52, 86, { scale: 3, height: 12, includetext: true });
    txt(ctx, 'DO NOT DISTRIBUTE WITHOUT KYC CONSENT', x + w / 2, y + 302, 13, '600', '#64748b', 'center');
    ctx.restore();
}

function drawCheque(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#f0fdf9';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    // Subtle guilloche line pattern
    ctx.strokeStyle = 'rgba(15, 118, 110, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 22) {
        ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke();
    }

    txt(ctx, 'DANIEL CARTER', x + 28, y + 48, 21, '700', '#0f172a');
    txt(ctx, '1428 PINEWOOD AVE', x + 28, y + 76, 15, '400', '#334155');
    txt(ctx, 'PORTLAND, OR 97209', x + 28, y + 98, 15, '400', '#334155');
    txt(ctx, 'NO. 4092', x + w - 28, y + 46, 20, '700', '#0f172a', 'right', 'Consolas, monospace');
    txt(ctx, 'DATE: 2026-12-28', x + w - 28, y + 94, 17, '600', '#334155', 'right');

    txt(ctx, 'PAY TO THE ORDER OF:', x + 28, y + 158, 13, '700', '#0f766e');
    txt(ctx, 'Meridian Home Lending Escrow', x + 195, y + 158, 21, '600', '#0f172a');
    ctx.strokeStyle = '#0f766e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 190, y + 168); ctx.lineTo(x + w - 180, y + 168); ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.fillRect(x + w - 166, y + 130, 138, 44);
    ctx.strokeRect(x + w - 166, y + 130, 138, 44);
    txt(ctx, '$3,450.00', x + w - 97, y + 160, 22, '700', '#0f172a', 'center', 'Consolas, monospace');

    txt(ctx, 'Three Thousand Four Hundred Fifty and 00/100 DOLLARS', x + 28, y + 216, 17, '600', '#1e293b');
    ctx.beginPath(); ctx.moveTo(x + 28, y + 226); ctx.lineTo(x + w - 34, y + 226); ctx.stroke();

    txt(ctx, 'PACIFIC HARBOR BANK', x + 28, y + 278, 19, '700', '#0f766e');
    txt(ctx, 'SYNTHETIC DEMO CHEQUE', x + 28, y + 300, 12, '600', '#64748b');

    // Signature line
    ctx.strokeStyle = '#334155';
    ctx.beginPath(); ctx.moveTo(x + w - 250, y + 292); ctx.lineTo(x + w - 30, y + 292); ctx.stroke();
    txt(ctx, 'AUTHORIZED SIGNATURE: D. Carter', x + w - 250, y + 312, 12, '600', '#475569');

    // MICR line
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 16, y + h - 68, w - 32, 48);
    txt(ctx, '⑆121000358⑆  004829103844⑈  4092', x + 36, y + h - 36, 22, '700', '#0f172a', 'left', 'Consolas, monospace');
    ctx.restore();
}

function drawUtilityBill(ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(46, 46, 758, 1008);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(46, 46, 758, 1008);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(46, 46, 758, 114);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(46, 152, 758, 8);
    txt(ctx, 'CASCADIA POWER & WATER', 76, 104, 28, '700', '#ffffff');
    txt(ctx, 'MONTHLY STATEMENT · PROOF OF ADDRESS', 76, 136, 15, '600', '#cbd5e1');

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(472, 184, 304, 84);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(472, 184, 304, 84);
    txt(ctx, 'ACCOUNT NO: UB-882104-9', 490, 218, 18, '700', '#0f172a', 'left', 'Consolas, monospace');
    txt(ctx, 'DUE DATE: 2027-01-18', 490, 250, 16, '600', '#334155');

    txt(ctx, 'SERVICE ADDRESS:', 76, 214, 14, '700', '#64748b');
    txt(ctx, 'DANIEL CARTER', 76, 246, 22, '700', '#0f172a');
    txt(ctx, '1428 PINEWOOD AVE', 76, 278, 20, '600', '#1e293b');
    txt(ctx, 'PORTLAND, OR 97209', 76, 308, 18, '400', '#334155');

    let y = 390;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(76, y, 700, 44);
    txt(ctx, 'METERED SERVICE', 98, y + 29, 16, '700', '#ffffff');
    txt(ctx, 'CHARGES (USD)', 754, y + 29, 16, '700', '#ffffff', 'right');
    y += 44;
    [['Electric Supply (612 kWh)', '$118.40'], ['Municipal Water & Sewer', '$52.10'], ['Local Taxes & Regulatory Fee', '$14.12']].forEach(([k, v], i) => {
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f8fafc';
        ctx.fillRect(76, y, 700, 56);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(76, y, 700, 56);
        txt(ctx, k, 98, y + 35, 19, '400', '#1e293b');
        txt(ctx, v, 754, y + 35, 19, '700', '#0f172a', 'right', 'Consolas, monospace');
        y += 56;
    });

    ctx.fillStyle = '#eff6ff';
    ctx.strokeStyle = '#3b82f6';
    ctx.fillRect(420, y + 26, 356, 68);
    ctx.strokeRect(420, y + 26, 356, 68);
    txt(ctx, 'TOTAL DUE:', 444, y + 68, 20, '700', '#1e3a8a');
    txt(ctx, '$184.62', 754, y + 69, 26, '700', '#1e3a8a', 'right', 'Consolas, monospace');

    drawBarcode(ctx, 'code128', 'UB:882104-9:18462', 76, 870, 420, 96, { scale: 3, height: 12, includetext: true });
    txt(ctx, 'SYNTHETIC KYC UTILITY BILL — NOT VALID FOR BILLING', 425, 1020, 14, '400', '#64748b', 'center');
}

function drawPassportPage(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#fefce8';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x, y, w, 68);
    txt(ctx, 'PASSPORT · SAMPLE DATA PAGE (SYNTHETIC)', x + 24, y + 42, 20, '700', '#fef08a');

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 28, y + 96, 170, 220);
    ctx.fillStyle = '#475569';
    ctx.beginPath(); ctx.arc(x + 113, y + 178, 38, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 113, y + 286, 64, 50, 0, Math.PI, 0); ctx.fill();

    txt(ctx, 'SURNAME', x + 230, y + 116, 12, '700', '#64748b');
    txt(ctx, 'CARTER', x + 230, y + 144, 24, '700', '#0f172a');
    txt(ctx, 'GIVEN NAMES', x + 230, y + 182, 12, '700', '#64748b');
    txt(ctx, 'DANIEL', x + 230, y + 210, 24, '700', '#0f172a');
    txt(ctx, 'PASSPORT NO.', x + 430, y + 116, 12, '700', '#64748b');
    txt(ctx, 'P88241093', x + 430, y + 144, 24, '700', '#b91c1c', 'left', 'Consolas, monospace');
    txt(ctx, 'DATE OF BIRTH: 14 MAY 1989', x + 230, y + 258, 17, '600', '#1e293b');
    txt(ctx, 'NATIONALITY: USA   EXP: 14 MAY 2033', x + 230, y + 292, 17, '600', '#1e293b');

    // Bottom MRZ block
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 18, y + h - 116, w - 36, 92);
    txt(ctx, 'P<USACARTER<<DANIEL<<<<<<<<<<<<<<<<<<<<<<<<<', x + 30, y + h - 76, 18, '700', '#0f172a', 'left', 'Consolas, monospace');
    txt(ctx, 'P882410937USA8905142M3305148<<<<<<<<<<<<<<06', x + 30, y + h - 42, 18, '700', '#0f172a', 'left', 'Consolas, monospace');
    ctx.restore();
}

function drawDocCanvas(itemId) {
    const c = document.createElement('canvas');
    c.width = 850;
    c.height = 1100;
    const ctx = c.getContext('2d');
    if (itemId === 'id-pair') {
        drawIdFront(ctx, 115, 110, 620, 332);
        drawIdBack(ctx, 115, 490, 620, 332);
    } else if (itemId === 'cheque') {
        drawCheque(ctx, 75, 250, 700, 370);
    } else if (itemId === 'utility') {
        drawUtilityBill(ctx);
    } else if (itemId === 'passport') {
        drawPassportPage(ctx, 85, 230, 680, 480);
    }
    return c;
}

function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
}

function applyBitDepth(ctx, w, h, pixelType) {
    if (pixelType === 2) return;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    if (pixelType === 1) {
        for (let i = 0; i < d.length; i += 4) {
            const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = d[i + 1] = d[i + 2] = lum;
        }
    } else {
        for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const v = lum < 168 ? 0 : 255;
            d[i] = d[i + 1] = d[i + 2] = v;
        }
    }
    ctx.putImageData(img, 0, 0);
}

/**
 * Renders the full A4 flatbed glass platen image with the chosen KYC document
 * placed at (offsetX, offsetY) rotated by angleDeg. When lidOpen is true, a
 * realistic dark ambient border fills the exposed glass outside the document.
 */
export async function renderFlatbedScan({ itemId, resolution = 200, pixelType = 2, offsetX = 0, offsetY = 0, angleDeg = 0, lidOpen = false }) {
    const size = DPI_SIZES[resolution] || DPI_SIZES[200];
    const itemCanvas = drawDocCanvas(itemId);

    const out = document.createElement('canvas');
    out.width = size.w;
    out.height = size.h;
    const ctx = out.getContext('2d');

    // Scanner glass backing: crisp white when lid closed, dark shadow gradient when half-open
    if (lidOpen) {
        const grad = ctx.createRadialGradient(size.w * 0.5, size.h * 0.45, size.w * 0.18, size.w * 0.5, size.h * 0.5, size.h * 0.72);
        grad.addColorStop(0, '#525e6e');
        grad.addColorStop(1, '#18202c');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size.w, size.h);
    } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size.w, size.h);
    }

    const scaleX = size.w / 850;
    const scaleY = size.h / 1100;
    ctx.save();
    ctx.translate(size.w / 2 + offsetX * scaleX, size.h / 2 + offsetY * scaleY);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.scale(scaleX, scaleY);

    // Draw only the document bounds so background shows transparently around small cards/cheques
    if (itemId === 'id-pair') {
        drawIdFront(ctx, -310, -440, 620, 332);
        drawIdBack(ctx, -310, -60, 620, 332);
    } else if (itemId === 'cheque') {
        drawCheque(ctx, -350, -210, 700, 370);
    } else if (itemId === 'utility') {
        ctx.translate(-425, -550);
        drawUtilityBill(ctx);
    } else if (itemId === 'passport') {
        drawPassportPage(ctx, -340, -260, 680, 480);
    }
    ctx.restore();

    applyBitDepth(ctx, size.w, size.h, Number(pixelType));

    const blob = await canvasToBlob(out);
    const fileName = `flatbed-${itemId}-${resolution}dpi.png`;
    const file = typeof File === 'function' ? new File([blob], fileName, { type: 'image/png' }) : blob;
    const previewUrl = URL.createObjectURL(blob);

    return {
        canvas: out,
        blob,
        file,
        previewUrl,
        width: size.w,
        height: size.h,
        item: DOC_ITEMS[itemId]
    };
}

export function extractKycFields(ocrText) {
    const t = String(ocrText || '');
    const pick = (re) => { const m = re.exec(t); return m ? m[1].trim() : null; };
    return {
        holder: pick(/(?:NAME|GIVEN NAMES)\s*[:.]?\s*([A-Z][A-Za-z\s]{2,26})/) || pick(/\b(DANIEL CARTER)\b/i),
        idNo: pick(/ID\s*NO\s*[:.]?\s*([A-Z0-9-]{6,16})/i) || pick(/\b(P\d{8})\b/),
        account: pick(/ACCOUNT\s*NO\s*[:.]?\s*([A-Z0-9-]{6,16})/i) || pick(/\b(\d{10,14})\b/),
        amount: pick(/(\$[\d,]+\.\d{2})/)
    };
}
