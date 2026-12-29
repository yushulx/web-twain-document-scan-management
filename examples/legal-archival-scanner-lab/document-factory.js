/*
 * Procedural Legal Dossier & Archival Book Spread Generator.
 *
 * Generates wide two-page bound book spreads with adjustable spine gutter
 * shadow, paper yellowing/foxing, bright red official court/notary seals,
 * yellow highlighter annotations, and mixed landscape exhibit floor plans.
 */

export const EXHIBITS = {
    'spread-deed': {
        id: 'spread-deed',
        label: 'Bound Contract Spread (2 Pages + Red Seal)',
        tag: 'EXH-A',
        isSpread: true,
        isLandscape: false
    },
    'spread-ledger': {
        id: 'spread-ledger',
        label: 'Historic Property Deed Spread (Faded Text)',
        tag: 'EXH-B',
        isSpread: true,
        isLandscape: false
    },
    'floor-plan': {
        id: 'floor-plan',
        label: 'Landscape Site Plan Exhibit (Needs 90° Rotate)',
        tag: 'EXH-C',
        isSpread: false,
        isLandscape: true
    }
};

function txt(ctx, s, x, y, size = 18, weight = '400', color = '#1e293b', align = 'left', family = 'Georgia, "Times New Roman", serif') {
    ctx.save();
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(String(s), x, y);
    ctx.restore();
}

function wrap(ctx, s, x, y, maxW, lh, font, color) {
    ctx.save();
    ctx.font = font; ctx.fillStyle = color;
    const words = String(s).split(/\s+/);
    let line = '', cy = y;
    for (const w of words) {
        const t = line ? `${line} ${w}` : w;
        if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, cy); line = w; cy += lh; }
        else line = t;
    }
    if (line) ctx.fillText(line, x, cy);
    ctx.restore();
    return cy + lh;
}

function drawRedSeal(ctx, cx, cy, label, contrastPct) {
    const alpha = Math.max(0.18, Math.min(1, contrastPct / 100));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, 74, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 60, 0, Math.PI * 2); ctx.stroke();
    txt(ctx, label, cx, cy - 6, 17, '700', '#dc2626', 'center', 'Arial, sans-serif');
    txt(ctx, 'CERTIFIED SEAL', cx, cy + 16, 13, '700', '#dc2626', 'center', 'Arial, sans-serif');
    txt(ctx, 'REG. 2026-114', cx, cy + 34, 11, '600', '#dc2626', 'center', 'Consolas, monospace');
    ctx.restore();
}

function drawPaperBase(ctx, w, h, agingPct) {
    const a = agingPct / 100;
    const r = Math.round(255 - a * 18);
    const g = Math.round(255 - a * 34);
    const b = Math.round(255 - a * 76);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, w, h);

    if (agingPct > 5) {
        ctx.save();
        for (let i = 0; i < Math.floor(agingPct * 0.9); i++) {
            const x = ((i * 397) % w);
            const y = ((i * 613) % h);
            const rad = 1 + (i % 4);
            ctx.fillStyle = `rgba(146, 102, 54, ${(0.04 + a * 0.14).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }
}

function drawGutterShadow(ctx, w, h, gutterPct) {
    if (gutterPct <= 0) return;
    const strength = (gutterPct / 100) * 0.78;
    const half = w / 2;
    const span = 28 + (gutterPct / 100) * 90;
    const grad = ctx.createLinearGradient(half - span, 0, half + span, 0);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.46, `rgba(15, 23, 42, ${(strength * 0.85).toFixed(3)})`);
    grad.addColorStop(0.50, `rgba(10, 14, 22, ${strength.toFixed(3)})`);
    grad.addColorStop(0.54, `rgba(15, 23, 42, ${(strength * 0.85).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(half - span, 0, span * 2, h);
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
        // Classic 1-bit B&W threshold demonstrates why red seals & yellow highlights vanish!
        for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const v = lum < 128 ? 0 : 255;
            d[i] = d[i + 1] = d[i + 2] = v;
        }
    }
    ctx.putImageData(img, 0, 0);
}

function canvasToBlob(c) {
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'));
}

export async function renderExhibit({ exhibitId = 'spread-deed', gutterPct = 55, agingPct = 35, sealContrastPct = 70, pixelType = 2 }) {
    const meta = EXHIBITS[exhibitId] || EXHIBITS['spread-deed'];
    const baseW = meta.isSpread ? 1400 : 1100;
    const baseH = meta.isSpread ? 980 : 820;
    // Landscape site plan is scanned sideways (90° CCW, 820×1100) so RotateRight() restores it upright.
    const w = meta.isLandscape ? baseH : baseW;
    const h = meta.isLandscape ? baseW : baseH;

    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    drawPaperBase(ctx, w, h, agingPct);

    if (exhibitId === 'spread-deed') {
        // Left page (Page 14)
        txt(ctx, 'EXHIBIT A — MASTER LEASE AGREEMENT', 70, 82, 22, '700', '#0f172a');
        txt(ctx, 'CASE NO. 2026-CV-04182  ·  PAGE 14', 70, 114, 14, '600', '#475569', 'left', 'Consolas, monospace');
        ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.fillRect(68, 250, 520, 32); // Yellow highlighter annotation!
        let y = 166;
        y = wrap(ctx, 'SECTION 4.1 — PREMISES & TERM. Landlord hereby leases to Tenant the commercial archival vault located at 220 Harbor Plaza, Suite 400, for a binding period of ten (10) years commencing January 1, 2027.', 70, y, 540, 30, '18px Georgia, serif', '#1e293b') + 18;
        y = wrap(ctx, 'SECTION 4.2 — INDEMNITY CLAUSE. Tenant shall indemnify and hold harmless Landlord against third-party claims arising directly from negligent handling of physical records stored inside the premises.', 70, y, 540, 30, '18px Georgia, serif', '#1e293b') + 18;
        y = wrap(ctx, 'SECTION 4.3 — ELECTRONIC PRESERVATION. Archival scans must be retained as searchable PDF/A-3b files preserving official red notary seals and yellow marginal highlights without destructive 1-bit binarization.', 70, y, 540, 30, '18px Georgia, serif', '#1e293b') + 26;
        txt(ctx, '— 14 —', 340, h - 52, 16, '600', '#475569', 'center');

        // Right page (Page 15)
        txt(ctx, 'SIGNATURE & NOTARY CERTIFICATION', 765, 82, 22, '700', '#0f172a');
        txt(ctx, 'CASE NO. 2026-CV-04182  ·  PAGE 15', 765, 114, 14, '600', '#475569', 'left', 'Consolas, monospace');
        wrap(ctx, 'IN WITNESS WHEREOF, the parties have executed this Master Lease Agreement as of December 28, 2026. PRIVILEGED SETTLEMENT TERM: Confidential reserve amount $1,250,000 held in escrow.', 765, 166, 550, 30, '18px Georgia, serif', '#1e293b');
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(765, 420); ctx.lineTo(1230, 420); ctx.stroke();
        txt(ctx, 'Authorized Signatory — Eleanor Vance, Esq.', 765, 448, 16, '600', '#334155');
        ctx.beginPath(); ctx.moveTo(765, 535); ctx.lineTo(1230, 535); ctx.stroke();
        txt(ctx, 'Notary Public — Marcus Sterling (Exp. 08/2030)', 765, 563, 16, '600', '#334155');

        drawRedSeal(ctx, 1160, 720, 'COURT NOTARY', sealContrastPct);
        txt(ctx, '— 15 —', 1050, h - 52, 16, '600', '#475569', 'center');

        drawGutterShadow(ctx, w, h, gutterPct);
    } else if (exhibitId === 'spread-ledger') {
        txt(ctx, 'EXHIBIT B — HISTORIC DEED RECORD (1954)', 70, 82, 21, '700', '#1e293b');
        wrap(ctx, 'DEED BOOK 114, FOLIO 88. Recorded pursuant to Municipal Land Registry Act. Boundary begins at the northern stone marker running east 240 feet along Riverfront Road.', 70, 150, 540, 30, '19px Georgia, serif', '#334155');
        wrap(ctx, 'TRANSFEREE: Cascade Maritime Holdings Ltd. CONSIDERATION: Forty-Two Thousand Dollars ($42,000.00). Covenants run permanently with the parcel.', 70, 340, 540, 30, '19px Georgia, serif', '#334155');
        txt(ctx, 'FOLIO 88', 340, h - 52, 16, '600', '#475569', 'center');

        txt(ctx, 'COUNTY RECORDER ENDORSEMENT', 765, 82, 21, '700', '#1e293b');
        wrap(ctx, 'CERTIFIED TRUE COPY. Searchable text layer generated locally in PDF/A-3b format for long-term library preservation and eDiscovery review. Keyword: PARCEL-88-NORTH.', 765, 150, 550, 30, '19px Georgia, serif', '#334155');
        drawRedSeal(ctx, 1080, 560, 'LAND REGISTRY', sealContrastPct);
        txt(ctx, 'FOLIO 89', 1050, h - 52, 16, '600', '#475569', 'center');
        drawGutterShadow(ctx, w, h, gutterPct);
    } else {
        // Landscape exhibit actually rotated 90 deg CCW so user can fix via RotateRight() (90° CW).
        ctx.save();
        ctx.translate(0, baseW);
        ctx.rotate(-Math.PI / 2);
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4; ctx.strokeRect(50, 50, baseW - 100, baseH - 100);
        txt(ctx, 'EXHIBIT C — VAULT FLOOR PLAN (LANDSCAPE)', baseW / 2, 110, 26, '700', '#0f172a', 'center', 'Arial, sans-serif');
        ctx.strokeStyle = '#0f766e'; ctx.lineWidth = 3;
        ctx.strokeRect(120, 170, 400, 440);
        ctx.strokeRect(520, 170, 460, 220);
        ctx.strokeRect(520, 390, 460, 220);
        txt(ctx, 'ROOM A: BOUND DOSSIERS', 320, 395, 20, '700', '#0f766e', 'center', 'Arial, sans-serif');
        txt(ctx, 'ROOM B: MICROFILM', 750, 285, 20, '700', '#0f766e', 'center', 'Arial, sans-serif');
        txt(ctx, 'ROOM C: COLD ARCHIVE', 750, 505, 20, '700', '#0f766e', 'center', 'Arial, sans-serif');
        drawRedSeal(ctx, 920, 680, 'APPROVED PLAN', sealContrastPct);
        ctx.restore();
    }

    applyBitDepth(ctx, w, h, Number(pixelType));
    const blob = await canvasToBlob(c);
    const file = typeof File === 'function' ? new File([blob], `${exhibitId}.png`, { type: 'image/png' }) : blob;
    return { canvas: c, blob, file, previewUrl: URL.createObjectURL(blob), width: w, height: h, meta };
}
