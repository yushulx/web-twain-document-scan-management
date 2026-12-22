/*
 * Generates the four fillable sample PDFs used by the PDF Form Filler demo:
 *   purchase-order.pdf, expense-claim.pdf, job-application.pdf, patient-intake.pdf
 *
 * Usage (from this folder):
 *   npm install pdf-lib
 *   node generate-samples.cjs .
 *
 * The PDFs are AcroForm forms drawn with pdf-lib; field names match the schema
 * in ../scenarios.js. Signature areas are plain drawn lines, not form fields,
 * because the demo places a stamp annotation over them.
 */
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const W = 612, H = 792, ML = 40, MR = 40, CW = W - ML - MR;
const NAVY = rgb(0.08, 0.17, 0.27);
const INK = rgb(0.12, 0.16, 0.21);
const MUTED = rgb(0.38, 0.43, 0.49);
const LINE = rgb(0.80, 0.84, 0.89);
const FIELD_BG = rgb(0.955, 0.970, 0.990);
const FIELD_BORDER = rgb(0.68, 0.75, 0.82);
const RO_BG = rgb(0.915, 0.935, 0.955);
const TINT = rgb(0.925, 0.948, 0.970);
const ACCENT = rgb(0.06, 0.42, 0.42);

const outDir = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

async function makeDoc(meta = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(meta.title || 'Northwind Trading Co. form');
  doc.setAuthor(meta.author || 'Northwind Trading Co.');
  doc.setProducer('Codepool sample generator');
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  return { doc, form: doc.getForm(), fonts };
}

function makeHelpers({ doc, form, fonts }) {
  const ytop = (top, h) => H - top - h;
  function text(page, str, x, top, o = {}) {
    const size = o.size || 10.2;
    const font = o.font || fonts.regular;
    const color = o.color || INK;
    let xx = x;
    if (o.align === 'right') xx = x - font.widthOfTextAtSize(str, size);
    else if (o.align === 'center') xx = x - font.widthOfTextAtSize(str, size) / 2;
    page.drawText(str, { x: xx, y: ytop(top, size * 0.8), size, font, color });
  }
  function rect(page, x, top, w, h, o = {}) {
    page.drawRectangle({
      x, y: ytop(top, h), width: w, height: h,
      color: o.fill,
      borderColor: o.border,
      borderWidth: o.border ? (o.borderWidth ?? 0.6) : undefined,
      opacity: o.opacity,
      borderOpacity: o.borderOpacity,
    });
  }
  function line(page, x1, top1, x2, top2, o = {}) {
    page.drawLine({
      start: { x: x1, y: ytop(top1, 0) }, end: { x: x2, y: ytop(top2, 0) },
      thickness: o.width ?? 0.6, color: o.color ?? LINE,
      dashArray: o.dash,
    });
  }
  function label(page, str, x, top, o = {}) {
    text(page, str, x, top, { size: o.size || 8.4, font: fonts.bold, color: o.color || MUTED });
  }
  function addText(page, name, x, top, w, h, o = {}) {
    const f = form.createTextField(name);
    if (o.multiline) f.enableMultiline();
    if (o.readonly) f.enableReadOnly();
    if (o.required) f.enableRequired();
    if (o.maxLength) f.setMaxLength(o.maxLength);
    f.addToPage(page, {
      x, y: ytop(top, h), width: w, height: h,
      font: fonts.regular,
      backgroundColor: o.invisible ? undefined : (o.bg || (o.readonly ? RO_BG : FIELD_BG)),
      borderColor: o.invisible ? undefined : (o.border || FIELD_BORDER),
      borderWidth: o.invisible ? 0 : (o.borderWidth ?? 0.8),
      textColor: o.invisible ? undefined : (o.textColor || INK),
    });
    f.setFontSize(o.fontSize || 10.2);
    if (o.value !== undefined && o.value !== null) f.setText(String(o.value));
    return f;
  }
  function cell(page, name, lbl, x, top, w, o = {}) {
    if (lbl) label(page, lbl, x, top);
    addText(page, name, x, top + 11, w, o.h || 23, o);
  }
  function addCheckbox(page, name, x, top, o = {}) {
    const s = o.size || 12;
    const box = form.createCheckBox(name);
    if (o.checked) box.check();
    if (o.required) box.enableRequired();
    box.addToPage(page, {
      x, y: ytop(top, s), width: s, height: s,
      borderColor: o.border || FIELD_BORDER, borderWidth: 0.9,
      backgroundColor: rgb(1, 1, 1),
    });
    return box;
  }
  function checkRow(page, name, x, top, lbl, o = {}) {
    addCheckbox(page, name, x, top, o);
    text(page, lbl, x + (o.size || 12) + 7, top + 0.5, { size: o.fontSize || 10, color: INK });
  }
  function addDropdown(page, name, x, top, w, options, o = {}) {
    const d = form.createDropdown(name);
    d.addOptions(options);
    if (o.readonly) d.enableReadOnly();
    if (o.required) d.enableRequired();
    d.addToPage(page, {
      x, y: ytop(top, o.h || 23), width: w, height: o.h || 23,
      font: fonts.regular,
      backgroundColor: o.bg || FIELD_BG, borderColor: FIELD_BORDER,
      borderWidth: 0.8, textColor: INK,
    });
    d.setFontSize(o.fontSize || 9.4);
    if (o.value) d.select(o.value);
    return d;
  }
  function cellDropdown(page, name, lbl, x, top, w, options, o = {}) {
    if (lbl) label(page, lbl, x, top);
    addDropdown(page, name, x, top + 11, w, options, o);
  }
  function addRadio(page, name, options, positions, o = {}) {
    const g = form.createRadioGroup(name);
    const s = o.size || 12;
    options.forEach((opt, i) => {
      const [x, top] = positions[i];
      g.addOptionToPage(opt, page, {
        x, y: ytop(top, s), width: s, height: s,
        borderColor: FIELD_BORDER, borderWidth: 0.9,
        backgroundColor: rgb(1, 1, 1),
      });
      text(page, opt, x + s + 6, top + (o.textOffset ?? 0.5), { size: o.fontSize || 9.4, color: INK });
    });
    if (o.required) g.enableRequired();
    return g;
  }
  function addListbox(page, name, x, top, w, h, options, o = {}) {
    const l = form.createOptionList(name);
    l.addOptions(options);
    if (o.multiselect !== false) l.enableMultiselect();
    if (o.required) l.enableRequired();
    l.addToPage(page, {
      x, y: ytop(top, h), width: w, height: h,
      font: fonts.regular,
      backgroundColor: rgb(1, 1, 1), borderColor: FIELD_BORDER,
      borderWidth: 0.8, textColor: INK,
    });
    l.setFontSize(o.fontSize || 9.6);
    return l;
  }
  function footer(page, leftText, pageNo) {
    line(page, ML, 742, W - MR, 742, { color: LINE, width: 0.5 });
    text(page, leftText, ML, 750, { size: 8, color: MUTED });
    text(page, `Page ${pageNo}`, W - MR, 750, { size: 8, color: MUTED, align: 'right' });
  }
  function header(page, o) {
    rect(page, ML, 26, 34, 34, { fill: NAVY });
    text(page, 'N', ML + 17, 31, { size: 19, font: fonts.bold, color: rgb(1, 1, 1), align: 'center' });
    text(page, o.company || 'NORTHWIND TRADING CO.', ML + 46, 28, { size: 15.5, font: fonts.bold, color: NAVY });
    text(page, o.companyLine || '42 Harbor Street, Suite 300, Seattle, WA 98104  ·  purchasing@northwind.example  ·  +1 206 555 0100', ML + 46, 48, { size: 7.8, color: MUTED });
    if (o.largeTitle) text(page, o.largeTitle, W - MR, 27, { size: 18.5, font: fonts.bold, color: NAVY, align: 'right' });
    if (o.smallHeader) text(page, o.smallHeader, W - MR, 53, { size: 8.2, color: MUTED, align: 'right' });
    line(page, ML, 76, W - MR, 76, { color: NAVY, width: 1.2 });
    if (o.pageNo) footer(page, o.footerLeft || 'Northwind Trading Co.', o.pageNo);
  }
  function sectionTitle(page, str, x, top, w) {
    text(page, str, x, top, { size: 11.2, font: fonts.bold, color: NAVY });
  }
  function pill(page, str, xRight, top, o = {}) {
    const size = 8;
    const tw = fonts.bold.widthOfTextAtSize(str, size);
    const w = tw + 18;
    rect(page, xRight - w, top, w, 20, { fill: TINT });
    text(page, str, xRight - w / 2, top + 5.2, { size, font: fonts.bold, color: ACCENT, align: 'center' });
  }
  return { ytop, text, rect, line, label, addText, cell, addCheckbox, checkRow, addDropdown, cellDropdown, addRadio, addListbox, footer, header, sectionTitle, pill };
}

async function finish(doc, form, fonts, filename) {
  form.updateFieldAppearances(fonts.regular);
  const bytes = await doc.save({ updateFieldAppearances: false });
  fs.writeFileSync(path.join(outDir, filename), bytes);
  console.log('wrote', filename, bytes.length, 'bytes');
}

/* ================================================================== */
/* 1. PURCHASE ORDER                                                   */
/* ================================================================== */
async function buildPurchaseOrder() {
  const ctx = await makeDoc();
  const h = makeHelpers(ctx);
  const { doc, form, fonts } = ctx;
  const p1 = doc.addPage([W, H]);
  h.header(p1, { largeTitle: 'PURCHASE ORDER', smallHeader: 'Procurement · Standard order', footerLeft: 'Northwind Trading Co.  ·  Purchase Order  ·  Form PO-01 (v2.4)', pageNo: '1 of 2' });

  h.cell(p1, 'po_number', 'PO NUMBER', ML, 86, 130, { value: 'PO-2026-0148', readonly: true, required: true, fontSize: 10.6, textColor: NAVY });
  h.cell(p1, 'order_date', 'ORDER DATE', 186, 86, 112, { value: '2026-12-18', required: true });
  h.cell(p1, 'required_date', 'REQUIRED BY', 314, 86, 112, { required: true });
  h.pill(p1, 'STANDARD ORDER', W - MR, 101);

  h.sectionTitle(p1, 'VENDOR', ML, 136);
  h.cell(p1, 'vendor_name', 'VENDOR NAME', ML, 152, 254, { required: true });
  h.cell(p1, 'vendor_contact', 'CONTACT PERSON', ML, 190, 121, { required: true });
  h.cell(p1, 'vendor_phone', 'PHONE', ML + 133, 190, 121, {});
  h.cell(p1, 'vendor_email', 'EMAIL', ML, 228, 254, { required: true });
  h.cell(p1, 'vendor_address', 'ADDRESS', ML, 266, 254, { required: true });

  const rx = 312;
  h.sectionTitle(p1, 'SHIP TO', rx, 136);
  h.checkRow(p1, 'ship_same_as_company', rx + 128, 136, 'Ship to company HQ', { fontSize: 9.2, size: 11 });
  h.cell(p1, 'ship_contact', 'RECEIVING CONTACT', rx, 152, 260, { required: true });
  h.cell(p1, 'ship_address', 'DELIVERY ADDRESS', rx, 190, 260, { required: true });
  h.cell(p1, 'ship_city', 'CITY', rx, 228, 122, { required: true });
  h.cell(p1, 'ship_postal', 'POSTAL CODE', rx + 134, 228, 126, { required: true });

  h.sectionTitle(p1, 'ORDER LINES', ML, 314);
  h.rect(p1, ML, 330, CW, 24, { fill: NAVY });
  const col = { idx: ML + 6, desc: ML + 26, qty: 338, price: 392, amount: 470 };
  h.text(p1, '#', col.idx, 337, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'DESCRIPTION', col.desc, 337, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'QTY', col.qty, 337, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'UNIT PRICE', col.price, 337, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'AMOUNT', col.amount, 337, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  let rowTop = 354;
  for (let i = 1; i <= 5; i++) {
    if (i % 2 === 0) h.rect(p1, ML, rowTop, CW, 33, { fill: rgb(0.973, 0.98, 0.988) });
    h.text(p1, String(i), col.idx + 1, rowTop + 11, { size: 9.4, color: MUTED });
    h.addText(p1, `item_${i}_desc`, col.desc, rowTop + 5, 268, 23, { required: i === 1, fontSize: 9.8 });
    h.addText(p1, `item_${i}_qty`, col.qty, rowTop + 5, 48, 23, { required: i === 1, fontSize: 9.8 });
    h.addText(p1, `item_${i}_price`, col.price, rowTop + 5, 72, 23, { required: i === 1, fontSize: 9.8 });
    h.addText(p1, `item_${i}_amount`, col.amount, rowTop + 5, 96, 23, { readonly: true, fontSize: 9.8 });
    h.line(p1, ML, rowTop + 33, W - MR, rowTop + 33, { color: LINE, width: 0.5 });
    rowTop += 33;
  }

  h.sectionTitle(p1, 'PAYMENT & DELIVERY', ML, 540);
  h.cellDropdown(p1, 'payment_terms', 'PAYMENT TERMS', ML, 558, 122, ['Net 15', 'Net 30', 'Net 45', 'Due on receipt'], { required: true });
  h.label(p1, 'SHIPPING METHOD', ML, 598);
  h.addRadio(p1, 'shipping_method', ['Ground', 'Express', 'Freight'], [[ML + 4, 614], [ML + 88, 614], [ML + 170, 614]], { required: true });
  h.label(p1, 'NOTES / SPECIAL INSTRUCTIONS', ML, 642);
  h.addText(p1, 'notes', ML, 654, 254, 44, { multiline: true, fontSize: 9.6 });

  const tx = 306;
  h.rect(p1, tx, 534, 266, 176, { fill: TINT, border: LINE, borderWidth: 0.5 });
  h.sectionTitle(p1, 'TOTALS', tx + 10, 546);
  const lx = tx + 12;
  const fx = tx + 158;
  const fw = 96;
  function totalRow(lbl, name, top, o = {}) {
    h.text(p1, lbl, lx, top + 7, { size: 10, font: o.bold ? fonts.bold : fonts.regular, color: o.color || INK });
    h.addText(p1, name, fx, top, fw, 23, {
      readonly: o.readonly !== false,
      fontSize: o.fontSize || 10,
      textColor: o.color || INK,
      bg: o.bg || (o.readonly === false ? FIELD_BG : RO_BG),
    });
  }
  totalRow('Subtotal', 'subtotal', 562);
  h.label(p1, 'TAX RATE', lx, 592, { size: 8.4 });
  h.addDropdown(p1, 'tax_rate', lx, 602, 100, ['0%', '5%', '8.25%', '10%'], { value: '8.25%', h: 23 });
  h.label(p1, 'TAX', fx, 592, { size: 8.4 });
  h.addText(p1, 'tax_amount', fx, 602, fw, 23, { readonly: true, fontSize: 10 });
  totalRow('Shipping', 'shipping_cost', 632, { readonly: false, bg: FIELD_BG });
  h.line(p1, lx, 664, tx + 254, 664, { color: rgb(0.72, 0.79, 0.86), width: 0.8 });
  h.text(p1, 'TOTAL', lx, 680, { size: 11.4, font: fonts.bold, color: NAVY });
  h.addText(p1, 'total_amount', tx + 136, 666, 118, 28, { readonly: true, fontSize: 14, textColor: NAVY, bg: rgb(1, 1, 1) });

  /* ---- page 2 ---- */
  const p2 = doc.addPage([W, H]);
  h.header(p2, { smallHeader: 'Purchase Order  ·  Page 2 of 2', footerLeft: 'Northwind Trading Co.  ·  Purchase Order  ·  Form PO-01 (v2.4)', pageNo: '2 of 2' });

  h.sectionTitle(p2, 'DELIVERY & ACCEPTANCE', ML, 98);
  h.text(p2, 'Delivery is complete when all line items are received in good condition at the ship-to address above.', ML, 120, { size: 10.2, color: INK });
  h.text(p2, 'The vendor must reference the PO number on the packing slip and invoice. Partial shipments require written approval.', ML, 138, { size: 10.2, color: INK });
  h.text(p2, 'Any shortage, damage or price variance must be reported to purchasing@northwind.example within 5 business days.', ML, 156, { size: 10.2, color: INK });
  h.line(p2, ML, 178, W - MR, 178, { color: LINE, width: 0.6 });

  h.sectionTitle(p2, 'VENDOR ACKNOWLEDGMENT', ML, 198);
  h.checkRow(p2, 'confirm_accurate', ML + 2, 222, 'The quantities, unit prices and delivery dates on this order are accurate and accepted.', { fontSize: 10, required: true });
  h.checkRow(p2, 'notify_vendor', ML + 2, 250, 'Email a copy of this purchase order to the vendor contact named on page 1.', { fontSize: 10 });

  h.sectionTitle(p2, 'AUTHORIZATION', ML, 294);
  h.rect(p2, ML, 312, 260, 190, { fill: rgb(0.973, 0.98, 0.988), border: LINE, borderWidth: 0.5 });
  h.text(p2, 'Authorized signature', ML + 14, 326, { size: 9, color: MUTED });
  h.line(p2, ML + 14, 396, ML + 246, 396, { color: INK, width: 0.9 });
  h.text(p2, 'Sign above  ·  Northwind Trading Co. authorized signatory', ML + 14, 404, { size: 8, color: MUTED });
  h.cell(p2, 'print_name', 'PRINT NAME', ML + 14, 424, 232, { required: true });

  h.cell(p2, 'signer_title', 'TITLE', 312, 326, 260, { required: true });
  h.cell(p2, 'signed_date', 'DATE SIGNED', 312, 372, 160, { required: true });

  h.sectionTitle(p2, 'HOW THIS ORDER IS PROCESSED', ML, 534);
  h.text(p2, '1.  Purchasing issues this PDF form with the approved budget and vendor details.', ML, 558, { size: 10.2, color: INK });
  h.text(p2, '2.  The vendor signs, returns the completed form and confirms the ship date by email.', ML, 576, { size: 10.2, color: INK });
  h.text(p2, '3.  Accounts payable matches the signed PO against the invoice and packing slip before payment.', ML, 594, { size: 10.2, color: INK });
  h.rect(p2, ML, 624, CW, 62, { fill: TINT });
  h.text(p2, 'Questions about this order?  Contact the purchasing desk at purchasing@northwind.example or +1 206 555 0100.', ML + 14, 642, { size: 9.4, color: NAVY });
  h.text(p2, 'Retain the signed copy for your records. Form PO-01 rev. 2.4  ·  Northwind Trading Co.', ML + 14, 662, { size: 8.4, color: MUTED });

  await finish(doc, form, fonts, 'purchase-order.pdf');
}

/* ================================================================== */
/* 2. EXPENSE CLAIM                                                    */
/* ================================================================== */
async function buildExpenseClaim() {
  const ctx = await makeDoc();
  const h = makeHelpers(ctx);
  const { doc, form, fonts } = ctx;
  const p1 = doc.addPage([W, H]);
  h.header(p1, { largeTitle: 'EXPENSE CLAIM', smallHeader: 'Finance · Employee reimbursement', footerLeft: 'Northwind Trading Co.  ·  Expense Reimbursement Claim  ·  Form EX-02 (v3.1)', pageNo: '1 of 2' });

  h.cell(p1, 'claim_id', 'CLAIM ID', ML, 86, 130, { value: 'EXP-2026-0391', readonly: true, fontSize: 10.6, textColor: NAVY });
  h.cell(p1, 'submit_date', 'SUBMIT DATE', 186, 86, 112, { value: '2026-12-18', required: true });
  h.pill(p1, 'DRAFT CLAIM', W - MR, 101);

  h.sectionTitle(p1, 'EMPLOYEE', ML, 136);
  h.cell(p1, 'claimant_name', 'EMPLOYEE NAME', ML, 152, 260, { required: true });
  h.cell(p1, 'claimant_email', 'WORK EMAIL', 312, 152, 260, { required: true });
  h.cell(p1, 'employee_id', 'EMPLOYEE ID', ML, 190, 130, { required: true });
  h.cellDropdown(p1, 'department', 'DEPARTMENT', 180, 190, 162, ['Sales', 'Engineering', 'Operations', 'Finance', 'Marketing'], { required: true });
  h.cell(p1, 'cost_center', 'COST CENTER', 356, 190, 216, { required: true });
  h.cell(p1, 'trip_purpose', 'BUSINESS PURPOSE', ML, 228, CW, { required: true });

  h.sectionTitle(p1, 'EXPENSE DETAILS', ML, 274);
  const colX = { date: ML + 4, cat: ML + 84, desc: ML + 202, amt: ML + 390, receipt: ML + 476 };
  h.rect(p1, ML, 290, CW, 24, { fill: NAVY });
  h.text(p1, 'DATE', colX.date, 297, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'CATEGORY', colX.cat, 297, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'DESCRIPTION', colX.desc, 297, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'AMOUNT', colX.amt, 297, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  h.text(p1, 'RECEIPT', colX.receipt - 6, 297, { size: 8.6, font: fonts.bold, color: rgb(1, 1, 1) });
  const cats = ['Travel', 'Meals', 'Lodging', 'Supplies', 'Software', 'Other'];
  let rowTop = 314;
  for (let i = 1; i <= 6; i++) {
    if (i % 2 === 0) h.rect(p1, ML, rowTop, CW, 31, { fill: rgb(0.973, 0.98, 0.988) });
    h.addText(p1, `item_${i}_date`, colX.date, rowTop + 4, 74, 23, { fontSize: 9.4 });
    h.addDropdown(p1, `item_${i}_category`, colX.cat, rowTop + 4, 108, cats, { h: 23, fontSize: 9.2 });
    h.addText(p1, `item_${i}_desc`, colX.desc, rowTop + 4, 176, 23, { fontSize: 9.4 });
    h.addText(p1, `item_${i}_amount`, colX.amt, rowTop + 4, 72, 23, { fontSize: 9.4 });
    h.checkRow(p1, `item_${i}_receipt`, colX.receipt + 2, rowTop + 9, '', { size: 12 });
    h.line(p1, ML, rowTop + 31, W - MR, rowTop + 31, { color: LINE, width: 0.5 });
    rowTop += 31;
  }

  h.sectionTitle(p1, 'PAYMENT METHOD', ML, 528);
  h.addRadio(p1, 'payment_method', ['Bank transfer', 'Payroll'], [[ML + 4, 550], [ML + 124, 550]], { required: true });
  h.cell(p1, 'bank_account_name', 'ACCOUNT HOLDER', ML, 580, 254, {});
  h.cell(p1, 'bank_iban', 'IBAN / ACCOUNT NO.', ML, 618, 160, {});
  h.cell(p1, 'bank_swift', 'SWIFT / ROUTING', ML + 172, 618, 82, {});

  const tx = 304;
  h.rect(p1, tx, 524, 268, 168, { fill: TINT, border: LINE, borderWidth: 0.5 });
  h.sectionTitle(p1, 'SUMMARY', tx + 10, 536);
  const lx = tx + 12;
  const fx = tx + 160;
  const fw = 96;
  h.text(p1, 'Total expenses', lx, 568, { size: 10, color: INK });
  h.addText(p1, 'total_expenses', fx, 562, fw, 23, { readonly: true, fontSize: 10 });
  h.text(p1, 'Advance received', lx, 600, { size: 10, color: INK });
  h.addText(p1, 'advance_received', fx, 594, fw, 23, { fontSize: 10 });
  h.line(p1, lx, 632, tx + 256, 632, { color: rgb(0.72, 0.79, 0.86), width: 0.8 });
  h.text(p1, 'AMOUNT DUE', lx, 652, { size: 11.4, font: fonts.bold, color: NAVY });
  h.addText(p1, 'amount_due', tx + 138, 644, 118, 28, { readonly: true, fontSize: 14, textColor: NAVY, bg: rgb(1, 1, 1) });

  const p2 = doc.addPage([W, H]);
  h.header(p2, { smallHeader: 'Expense Claim  ·  Page 2 of 2', footerLeft: 'Northwind Trading Co.  ·  Expense Reimbursement Claim  ·  Form EX-02 (v3.1)', pageNo: '2 of 2' });

  h.sectionTitle(p2, 'NOTES FOR FINANCE', ML, 98);
  h.addText(p2, 'notes', ML, 114, CW, 70, { multiline: true, fontSize: 9.8 });

  h.sectionTitle(p2, 'DECLARATION', ML, 208);
  h.checkRow(p2, 'attest_accurate', ML + 2, 232, 'I confirm that these expenses were incurred for Northwind Trading Co. business and are accurate.', { fontSize: 10, required: true });
  h.checkRow(p2, 'confirm_receipts', ML + 2, 262, 'I have attached receipts for all expenses over $25 and can provide originals on request.', { fontSize: 10, required: true });

  h.sectionTitle(p2, 'SIGNATURES', ML, 310);
  h.rect(p2, ML, 328, 254, 222, { fill: rgb(0.973, 0.98, 0.988), border: LINE, borderWidth: 0.5 });
  h.text(p2, 'Employee signature', ML + 14, 342, { size: 9, color: MUTED });
  h.line(p2, ML + 14, 402, ML + 240, 402, { color: INK, width: 0.9 });
  h.text(p2, 'Signed by the employee named on page 1', ML + 14, 410, { size: 8, color: MUTED });
  h.cell(p2, 'claimant_signed_date', 'DATE SIGNED', ML + 14, 432, 140, { required: true });

  h.rect(p2, 312, 328, 260, 222, { fill: rgb(0.973, 0.98, 0.988), border: LINE, borderWidth: 0.5 });
  h.cell(p2, 'manager_name', 'APPROVED BY (PRINT NAME)', 326, 340, 232, { required: true });
  h.cell(p2, 'manager_title', 'TITLE', 326, 378, 232, { required: true });
  h.line(p2, 326, 480, 558, 480, { color: INK, width: 0.9 });
  h.text(p2, 'Manager signature', 326, 488, { size: 8, color: MUTED });
  h.cell(p2, 'approver_signed_date', 'DATE SIGNED', 326, 506, 140, { required: true });

  h.rect(p2, ML, 574, CW, 86, { fill: TINT });
  h.text(p2, 'Submission checklist', ML + 14, 590, { size: 10.4, font: fonts.bold, color: NAVY });
  h.text(p2, '·  Complete employee and expense details on page 1.   ·  Attach receipts over $25.', ML + 14, 612, { size: 9.6, color: INK });
  h.text(p2, '·  Sign on page 2 and obtain manager approval before sending to finance@northwind.example.', ML + 14, 630, { size: 9.6, color: INK });
  h.text(p2, 'Claims are reimbursed within two payroll cycles after approval.', ML + 14, 648, { size: 8.8, color: MUTED });

  await finish(doc, form, fonts, 'expense-claim.pdf');
}

/* ================================================================== */
/* 3. JOB APPLICATION                                                  */
/* ================================================================== */
async function buildJobApplication() {
  const ctx = await makeDoc();
  const h = makeHelpers(ctx);
  const { doc, form, fonts } = ctx;
  const p1 = doc.addPage([W, H]);
  h.header(p1, { largeTitle: 'EMPLOYMENT APPLICATION', smallHeader: 'People & Culture · Careers', footerLeft: 'Northwind Trading Co.  ·  Employment Application  ·  Form HR-04 (v1.8)', pageNo: '1 of 2' });

  h.cell(p1, 'application_id', 'APPLICATION ID', ML, 86, 130, { value: 'APP-2026-0472', readonly: true, fontSize: 10.6, textColor: NAVY });
  h.cell(p1, 'applied_date', 'APPLICATION DATE', 186, 86, 112, { value: '2026-12-18', required: true });
  h.pill(p1, 'OPEN POSITION', W - MR, 101);

  h.sectionTitle(p1, 'PERSONAL INFORMATION', ML, 136);
  h.cell(p1, 'applicant_name', 'FULL NAME', ML, 152, 260, { required: true });
  h.cell(p1, 'applicant_email', 'EMAIL', 312, 152, 260, { required: true });
  h.cell(p1, 'applicant_phone', 'PHONE', ML, 190, 162, { required: true });
  h.cell(p1, 'applicant_city', 'CITY', 214, 190, 152, { required: true });
  h.cell(p1, 'applicant_state', 'STATE / REGION', 378, 190, 194, {});

  h.sectionTitle(p1, 'POSITION DETAILS', ML, 242);
  h.cellDropdown(p1, 'position', 'POSITION APPLIED FOR', ML, 258, 232, ['Customer Support Specialist', 'Operations Coordinator', 'Account Executive', 'Software Engineer'], { required: true });
  h.cell(p1, 'start_date', 'EARLIEST START DATE', 284, 258, 126, { required: true });
  h.cell(p1, 'expected_salary', 'EXPECTED SALARY (USD/YR)', 422, 258, 150, { required: true });
  h.label(p1, 'EMPLOYMENT TYPE', ML, 302);
  h.addRadio(p1, 'employment_type', ['Full-time', 'Part-time', 'Contract'], [[ML + 4, 320], [ML + 104, 320], [ML + 208, 320]], { required: true });
  h.label(p1, 'WORK AUTHORIZATION', ML, 352);
  h.addRadio(p1, 'work_auth', ['Citizen or PR', 'Work visa', 'Need sponsorship'], [[ML + 4, 370], [ML + 112, 370], [ML + 214, 370]], { required: true });
  h.cell(p1, 'sponsorship_details', 'SPONSORSHIP DETAILS (IF NEEDED)', ML, 396, 260, {});

  h.sectionTitle(p1, 'SKILLS & SOURCE', ML, 446);
  h.label(p1, 'SKILLS (SELECT ALL THAT APPLY)', ML, 464);
  h.addListbox(p1, 'skills', ML, 476, 254, 94, ['Customer service', 'CRM tools', 'Spreadsheets', 'SQL', 'Project management', 'Technical writing'], {});
  h.text(p1, 'Hold Ctrl / Cmd to select more than one skill.', ML, 578, { size: 8, color: MUTED });
  h.cellDropdown(p1, 'referral_source', 'HOW DID YOU HEAR ABOUT US?', 312, 464, 260, ['LinkedIn', 'Employee referral', 'Company website', 'Job board', 'Other'], { required: true });
  h.cell(p1, 'referral_other', 'PLEASE SPECIFY (IF OTHER)', 312, 502, 260, {});
  h.label(p1, 'WORK PREFERENCE', 312, 552);
  h.addRadio(p1, 'remote_preference', ['On-site', 'Hybrid', 'Remote'], [[316, 570], [402, 570], [478, 570]], { required: true });
  h.rect(p1, ML, 620, CW, 50, { fill: TINT });
  h.text(p1, 'Northwind Trading Co. is an equal opportunity employer. We consider all qualified applicants without regard', ML + 14, 634, { size: 8.8, color: INK });
  h.text(p1, 'to race, color, religion, sex, national origin, disability or veteran status.', ML + 14, 650, { size: 8.8, color: INK });

  const p2 = doc.addPage([W, H]);
  h.header(p2, { smallHeader: 'Employment Application  ·  Page 2 of 2', footerLeft: 'Northwind Trading Co.  ·  Employment Application  ·  Form HR-04 (v1.8)', pageNo: '2 of 2' });

  h.sectionTitle(p2, 'COVER NOTE', ML, 98);
  h.addText(p2, 'cover_note', ML, 114, CW, 140, { multiline: true, fontSize: 9.8 });

  h.sectionTitle(p2, 'CONSENT', ML, 286);
  h.checkRow(p2, 'consent_background', ML + 2, 310, 'I consent to a background check as part of the hiring process, where permitted by law.', { fontSize: 10, required: true });
  h.checkRow(p2, 'consent_privacy', ML + 2, 340, 'I have read and agree to the Northwind Trading Co. candidate privacy notice.', { fontSize: 10, required: true });

  h.sectionTitle(p2, 'APPLICANT SIGNATURE', ML, 400);
  h.rect(p2, ML, 418, 320, 190, { fill: rgb(0.973, 0.98, 0.988), border: LINE, borderWidth: 0.5 });
  h.text(p2, 'Applicant signature', ML + 14, 432, { size: 9, color: MUTED });
  h.line(p2, ML + 14, 490, ML + 306, 490, { color: INK, width: 0.9 });
  h.text(p2, 'Sign above  ·  Applicant named on page 1', ML + 14, 498, { size: 8, color: MUTED });
  h.cell(p2, 'applicant_signed_date', 'DATE SIGNED', ML + 14, 520, 150, { required: true });

  const certX = ML + 338;
  const certWidth = CW - 338;
  const certLines = (() => {
    const statement = 'By signing, I certify that the information in this application is complete and accurate. I understand that false statements may disqualify my application.';
    const lines = [];
    let line = '';
    for (const word of statement.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (!line || fonts.regular.widthOfTextAtSize(next, 9) <= certWidth) line = next;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines;
  })();
  certLines.forEach((line, i) => h.text(p2, line, certX, 432 + i * 15, { size: 9, color: MUTED }));

  h.rect(p2, ML, 628, CW, 86, { fill: TINT });
  h.text(p2, 'What happens next', ML + 14, 644, { size: 10.4, font: fonts.bold, color: NAVY });
  h.text(p2, '1.  People & Culture reviews every completed application within 5 business days.', ML + 14, 666, { size: 9.6, color: INK });
  h.text(p2, '2.  Shortlisted candidates complete a 30-minute intro call, followed by a team interview.', ML + 14, 684, { size: 9.6, color: INK });
  h.text(p2, '3.  We will contact you by email at the address provided on page 1.', ML + 14, 702, { size: 9.6, color: INK });

  await finish(doc, form, fonts, 'job-application.pdf');
}

/* ================================================================== */
/* 4. PATIENT INTAKE                                                   */
/* ================================================================== */
async function buildPatientIntake() {
  const ctx = await makeDoc({ title: 'Northwind Health Clinic patient intake form', author: 'Northwind Health Clinic' });
  const h = makeHelpers(ctx);
  const { doc, form, fonts } = ctx;
  const CLINIC = 'NORTHWIND HEALTH CLINIC';
  const CLINIC_LINE = '1200 Cedar Avenue, Suite 200, Seattle, WA 98101  ·  +1 206 555 0120';
  const FOOTER = 'Northwind Health Clinic  ·  Patient Intake Form  ·  Form PT-01 (v1.0)';

  const p1 = doc.addPage([W, H]);
  h.header(p1, { company: CLINIC, companyLine: CLINIC_LINE, largeTitle: 'PATIENT INTAKE FORM', smallHeader: 'New patient · Adult intake', footerLeft: FOOTER, pageNo: '1 of 2' });

  h.cell(p1, 'patient_id', 'PATIENT ID', ML, 86, 130, { value: 'PT-2026-1048', readonly: true, required: true, fontSize: 10.6, textColor: NAVY });
  h.cell(p1, 'intake_date', 'INTAKE DATE', 186, 86, 112, { value: '2026-12-22', required: true });
  h.cell(p1, 'dob', 'DATE OF BIRTH', 310, 86, 112, { required: true });
  h.pill(p1, 'NEW PATIENT', W - MR, 101);

  h.sectionTitle(p1, 'VISIT DETAILS', ML, 136);
  h.cellDropdown(p1, 'visit_type', 'VISIT TYPE', ML, 152, 170, ['New patient visit', 'Annual physical', 'Follow-up', 'Urgent care', 'Telehealth'], { required: true });
  h.cellDropdown(p1, 'department', 'DEPARTMENT', 222, 152, 180, ['Primary care', 'Cardiology', 'Dermatology', 'Pediatrics', 'Behavioral health'], { required: true });
  h.cellDropdown(p1, 'preferred_language', 'PREFERRED LANGUAGE', 414, 152, 158, ['English', 'Spanish', 'Vietnamese', 'Somali', 'Chinese', 'Other'], {});
  h.label(p1, 'REASON FOR VISIT / MAIN CONCERN', ML, 194);
  h.addText(p1, 'visit_reason', ML, 205, CW, 36, { multiline: true, required: true, fontSize: 9.6 });

  h.sectionTitle(p1, 'PATIENT INFORMATION', ML, 256);
  h.cell(p1, 'full_name', 'FULL NAME', ML, 272, 260, { required: true });
  h.cell(p1, 'phone', 'PHONE', 312, 272, 260, { required: true });
  h.cell(p1, 'email', 'EMAIL', ML, 310, 260, {});
  h.cell(p1, 'address', 'STREET ADDRESS', 312, 310, 260, { required: true });
  h.cell(p1, 'city', 'CITY', ML, 348, 170, { required: true });
  h.cell(p1, 'state', 'STATE', 222, 348, 60, { required: true });
  h.cell(p1, 'postal_code', 'ZIP CODE', 294, 348, 90, { required: true });
  h.label(p1, 'PREFERRED CONTACT', 396, 348);
  h.addRadio(p1, 'preferred_contact', ['Phone', 'Email', 'Text'], [[400, 365], [470, 365], [528, 365]], { required: true });
  h.cell(p1, 'emergency_contact', 'EMERGENCY CONTACT (NAME)', ML, 386, 260, { required: true });
  h.cell(p1, 'emergency_phone', 'EMERGENCY CONTACT PHONE', 312, 386, 260, { required: true });
  h.cellDropdown(p1, 'emergency_relation', 'RELATIONSHIP', ML, 424, 180, ['Spouse / partner', 'Parent', 'Sibling', 'Adult child', 'Friend', 'Other'], { required: true });

  h.sectionTitle(p1, 'HEALTH INFORMATION', ML, 478);
  h.label(p1, 'EXISTING CONDITIONS (SELECT ALL THAT APPLY)', ML, 496);
  h.addListbox(p1, 'conditions', ML, 508, 254, 82, ['Diabetes', 'High blood pressure', 'Asthma', 'Heart disease', 'Thyroid disorder', 'None of the above'], { required: true });
  h.text(p1, 'Hold Ctrl / Cmd to select more than one condition.', ML, 596, { size: 8, color: MUTED });
  h.checkRow(p1, 'has_allergies', ML + 2, 620, 'Allergies to medication, food or latex', { fontSize: 10 });
  h.label(p1, 'ALLERGY DETAILS', ML, 644);
  h.addText(p1, 'allergy_details', ML, 655, 254, 36, { multiline: true, fontSize: 9.4 });

  h.checkRow(p1, 'taking_medications', 314, 496, 'Currently taking medications', { fontSize: 10 });
  h.label(p1, 'CURRENT MEDICATIONS & DOSES', 312, 518);
  h.addText(p1, 'medication_list', 312, 529, 260, 56, { multiline: true, fontSize: 9.4 });
  h.cell(p1, 'height_in', 'HEIGHT (IN)', 312, 598, 78, {});
  h.cell(p1, 'weight_lb', 'WEIGHT (LB)', 400, 598, 78, {});
  h.cell(p1, 'bmi', 'BMI (AUTO)', 488, 598, 84, { readonly: true });
  h.text(p1, 'BMI = 703 × weight (lb) ÷ height (in)²', 312, 634, { size: 8, color: MUTED });
  h.text(p1, 'Height and weight are optional.', 312, 648, { size: 8, color: MUTED });

  const p2 = doc.addPage([W, H]);
  h.header(p2, { company: CLINIC, companyLine: CLINIC_LINE, smallHeader: 'Patient Intake Form  ·  Page 2 of 2', footerLeft: FOOTER, pageNo: '2 of 2' });

  h.sectionTitle(p2, 'INSURANCE', ML, 98);
  h.cellDropdown(p2, 'payer', 'PRIMARY INSURANCE / PAYER', ML, 114, 254, ['Blue Harbor PPO', 'Cascade Mutual', 'Medicare Part B', 'Medicaid', 'Self-pay'], { required: true });
  h.cell(p2, 'member_id', 'MEMBER ID', 306, 114, 130, {});
  h.cell(p2, 'group_number', 'GROUP NUMBER', 448, 114, 124, {});
  h.cell(p2, 'policy_holder', 'POLICY HOLDER NAME', ML, 152, 254, {});
  h.label(p2, 'RELATIONSHIP TO PATIENT', 312, 152);
  h.addRadio(p2, 'policy_relation', ['Self', 'Spouse', 'Dependent'], [[316, 169], [390, 169], [482, 169]], {});
  h.cellDropdown(p2, 'payment_arrangement', 'PAYMENT ARRANGEMENT (SELF-PAY)', ML, 194, 220, ['Pay in full', 'Payment plan', 'Financial assistance'], {});
  h.checkRow(p2, 'has_secondary_insurance', 314, 196, 'Secondary insurance', { fontSize: 10 });
  h.cellDropdown(p2, 'secondary_payer', 'SECONDARY INSURANCE / PAYER', ML, 246, 254, ['Cascade Mutual', 'Medicare Part B', 'Medicaid', 'Other'], {});
  h.cell(p2, 'secondary_member_id', 'SECONDARY MEMBER ID', 306, 246, 130, {});
  h.cell(p2, 'secondary_group', 'SECONDARY GROUP', 448, 246, 124, {});

  h.sectionTitle(p2, 'CONSENT & AUTHORIZATION', ML, 306);
  h.checkRow(p2, 'consent_treatment', ML + 2, 328, 'I consent to examination, assessment and treatment by Northwind Health Clinic providers.', { fontSize: 10, required: true });
  h.checkRow(p2, 'consent_privacy', ML + 2, 354, 'I acknowledge the Notice of Privacy Practices and authorize use of my health information.', { fontSize: 10, required: true });
  h.checkRow(p2, 'consent_communications', ML + 2, 380, 'I agree to receive appointment reminders and follow-up messages by phone, text or email.', { fontSize: 10 });
  h.cell(p2, 'signer_name', 'NAME OF SIGNER (PRINT)', ML, 412, 260, { required: true });
  h.cell(p2, 'patient_signed_date', 'DATE SIGNED', 312, 412, 150, { required: true });
  h.cellDropdown(p2, 'signer_relation', 'SIGNER RELATIONSHIP TO PATIENT', ML, 450, 220, ['Patient', 'Parent / guardian', 'Legal representative', 'Caregiver'], { required: true });

  h.sectionTitle(p2, 'PATIENT / GUARDIAN SIGNATURE', ML, 500);
  h.rect(p2, ML, 518, 320, 158, { fill: rgb(0.973, 0.98, 0.988), border: LINE, borderWidth: 0.5 });
  h.text(p2, 'Patient or guardian signature', ML + 14, 532, { size: 9, color: MUTED });
  h.line(p2, ML + 14, 588, ML + 306, 588, { color: INK, width: 0.9 });
  h.text(p2, 'Sign above  ·  Patient or legally authorized representative', ML + 14, 596, { size: 8, color: MUTED });
  h.text(p2, 'A copy of this signed form is retained in the patient record.', ML + 14, 620, { size: 8.2, color: MUTED });

  const nextX = 376;
  const nextW = W - MR - nextX;
  h.rect(p2, nextX, 518, nextW, 158, { fill: TINT });
  h.text(p2, 'WHAT HAPPENS NEXT', nextX + 12, 532, { size: 9.4, font: fonts.bold, color: NAVY });
  const nextSteps = [
    '1. Front desk verifies your photo ID and insurance card at check-in.',
    '2. A medical assistant reviews medications and allergies before you see the provider.',
    '3. Your signed form is saved to your patient record.',
  ];
  let ny = 552;
  for (const step of nextSteps) {
    let cur = '';
    for (const word of step.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (!cur || fonts.regular.widthOfTextAtSize(next, 8.4) <= nextW - 24) cur = next;
      else { h.text(p2, cur, nextX + 12, ny, { size: 8.4, color: INK }); ny += 12; cur = word; }
    }
    if (cur) { h.text(p2, cur, nextX + 12, ny, { size: 8.4, color: INK }); ny += 12; }
    ny += 4;
  }

  h.rect(p2, ML, 692, CW, 42, { fill: TINT });
  h.text(p2, 'Questions? Call the front desk at +1 206 555 0120 or email frontdesk@northwindhealth.example.', ML + 14, 702, { size: 8.8, color: NAVY });
  h.text(p2, 'Retain a copy for your records. Form PT-01 v1.0  ·  Northwind Health Clinic.', ML + 14, 718, { size: 8, color: MUTED });

  await finish(doc, form, fonts, 'patient-intake.pdf');
}

(async () => {
  await buildPurchaseOrder();
  await buildExpenseClaim();
  await buildJobApplication();
  await buildPatientIntake();
})();
