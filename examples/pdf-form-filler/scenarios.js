/**
 * Scenario definitions for the PDF Form Filler demo.
 *
 * Field metadata comes from the loaded PDF (type, options, required, readonly).
 * This file adds the human labels, layout groups, conditional rules, computed
 * fields, sample data and visual-signature anchors for the four built-in forms.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function ruleEmail(value) {
  if (!value) return "";
  return EMAIL_RE.test(value.trim()) ? "" : "Enter a valid email address.";
}

export function ruleDate(value) {
  if (!value) return "";
  const v = value.trim();
  if (!DATE_RE.test(v)) return "Use the YYYY-MM-DD format.";
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return "Enter a real calendar date.";
  }
  return "";
}

export function ruleMoney(value, { integer = false } = {}) {
  if (!value) return "";
  const v = String(value).trim().replace(/,/g, "");
  if (integer) {
    return /^\d+$/.test(v) && Number(v) > 0 ? "" : "Enter a whole number of 1 or more.";
  }
  return /^\d+(\.\d{1,2})?$/.test(v) ? "" : "Enter an amount like 125.00.";
}

export function rulePhone(value) {
  if (!value) return "";
  return /^[+()\-.\s\d]{7,20}$/.test(value.trim()) ? "" : "Enter a valid phone number.";
}

export function ruleRange(value, min, max, message) {
  if (!value) return "";
  const v = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(v) || Number(v) < min || Number(v) > max) return message;
  return "";
}

function money(n) {
  if (!Number.isFinite(n)) return "0.00";
  return (Math.round(n * 100) / 100).toFixed(2);
}

function num(v) {
  const n = Number(String(v ?? "").replace(/[$,%\s,]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/* ------------------------------------------------------------------ */
/* Patient intake                                                      */
/* ------------------------------------------------------------------ */

const ruleHeight = (v) => ruleRange(v, 24, 96, "Enter height in inches (24–96).");
const ruleWeight = (v) => ruleRange(v, 30, 700, "Enter weight in pounds (30–700).");

const intakeFields = {
  patient_id: { label: "Patient ID", span: 1, hint: "Assigned by the clinic." },
  intake_date: { label: "Intake date", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  dob: { label: "Date of birth", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  visit_type: { label: "Visit type", span: 1, requiredMessage: "Choose a visit type." },
  department: { label: "Department", span: 1, requiredMessage: "Choose a department." },
  preferred_language: { label: "Preferred language", span: 1 },
  visit_reason: {
    label: "Reason for visit / main concern",
    span: 2,
    multiline: true,
    rows: 2,
    placeholder: "Briefly describe your symptoms or the reason for today's visit.",
  },

  full_name: { label: "Full name", span: 2 },
  phone: { label: "Phone", span: 1, validate: rulePhone },
  email: { label: "Email", span: 1, validate: ruleEmail, placeholder: "name@example.com" },
  address: { label: "Street address", span: 2 },
  city: { label: "City", span: 1 },
  state: { label: "State", span: 1 },
  postal_code: { label: "ZIP code", span: 1 },
  preferred_contact: {
    label: "Preferred contact",
    span: 1,
    chips: true,
    requiredMessage: "Choose how the clinic should contact you.",
  },
  emergency_contact: { label: "Emergency contact", span: 1 },
  emergency_phone: { label: "Emergency contact phone", span: 1, validate: rulePhone },
  emergency_relation: { label: "Relationship", span: 1 },

  conditions: {
    label: "Existing conditions",
    span: 2,
    required: true,
    widget: "chips",
    hint: "Select all that apply, or choose “None of the above”.",
    requiredMessage: "Select at least one condition or None of the above.",
  },
  has_allergies: {
    label: "Allergies to medication, food or latex",
    span: 2,
    hint: "Allergy details are required when this is checked.",
  },
  allergy_details: {
    label: "Allergy details",
    span: 2,
    multiline: true,
    rows: 2,
    visibleWhen: (v) => v.has_allergies === true,
    requiredWhen: (v) => v.has_allergies === true,
    placeholder: "Medication, food or latex allergy and the reaction.",
  },
  taking_medications: {
    label: "Currently taking medications",
    span: 2,
    hint: "Medication details are required when this is checked.",
  },
  medication_list: {
    label: "Current medications & doses",
    span: 2,
    multiline: true,
    rows: 3,
    visibleWhen: (v) => v.taking_medications === true,
    requiredWhen: (v) => v.taking_medications === true,
    placeholder: "Medication, strength and how often you take it.",
  },
  height_in: {
    label: "Height (in)",
    span: 1,
    inputMode: "decimal",
    validate: ruleHeight,
    placeholder: "e.g. 66",
  },
  weight_lb: {
    label: "Weight (lb)",
    span: 1,
    inputMode: "decimal",
    validate: ruleWeight,
    placeholder: "e.g. 148",
  },
  bmi: {
    label: "BMI (calculated)",
    span: 2,
    computed: true,
    hint: "BMI = 703 × weight (lb) ÷ height (in)². Height and weight are optional.",
  },

  payer: {
    label: "Primary insurance / payer",
    span: 2,
    requiredMessage: "Choose an insurance plan or Self-pay.",
  },
  member_id: {
    label: "Member ID",
    span: 1,
    visibleWhen: (v) => !!v.payer && v.payer !== "Self-pay",
    requiredWhen: (v) => !!v.payer && v.payer !== "Self-pay",
  },
  group_number: {
    label: "Group number",
    span: 1,
    visibleWhen: (v) => !!v.payer && v.payer !== "Self-pay",
  },
  policy_holder: {
    label: "Policy holder name",
    span: 2,
    visibleWhen: (v) => !!v.payer && v.payer !== "Self-pay",
    requiredWhen: (v) => !!v.payer && v.payer !== "Self-pay",
  },
  policy_relation: {
    label: "Relationship to patient",
    span: 1,
    chips: true,
    visibleWhen: (v) => !!v.payer && v.payer !== "Self-pay",
    requiredWhen: (v) => !!v.payer && v.payer !== "Self-pay",
    requiredMessage: "Choose the policy holder's relationship to the patient.",
  },
  payment_arrangement: {
    label: "Payment arrangement",
    span: 2,
    visibleWhen: (v) => v.payer === "Self-pay",
    requiredWhen: (v) => v.payer === "Self-pay",
    requiredMessage: "Choose how you will pay for this visit.",
  },
  has_secondary_insurance: {
    label: "Secondary insurance",
    span: 2,
    hint: "Secondary payer and member ID are required when this is checked.",
  },
  secondary_payer: {
    label: "Secondary insurance / payer",
    span: 2,
    visibleWhen: (v) => v.has_secondary_insurance === true,
    requiredWhen: (v) => v.has_secondary_insurance === true,
  },
  secondary_member_id: {
    label: "Secondary member ID",
    span: 1,
    visibleWhen: (v) => v.has_secondary_insurance === true,
    requiredWhen: (v) => v.has_secondary_insurance === true,
  },
  secondary_group: {
    label: "Secondary group number",
    span: 1,
    visibleWhen: (v) => v.has_secondary_insurance === true,
  },

  consent_treatment: {
    label: "I consent to examination, assessment and treatment by Northwind Health Clinic providers.",
    span: 2,
    requiredMessage: "Please give consent for examination and treatment.",
  },
  consent_privacy: {
    label: "I acknowledge the Notice of Privacy Practices and authorize use of my health information.",
    span: 2,
    requiredMessage: "Please acknowledge the Notice of Privacy Practices.",
  },
  consent_communications: {
    label: "I agree to receive appointment reminders and follow-up messages by phone, text or email.",
    span: 2,
  },
  signer_name: { label: "Name of signer (print)", span: 1, requiredMessage: "Add the name of the person signing." },
  patient_signed_date: { label: "Date signed", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  signer_relation: {
    label: "Signer relationship to patient",
    span: 2,
    requiredMessage: "Choose the signer's relationship to the patient.",
  },
};

const intakeSample = {
  intake_date: "2026-12-22",
  dob: "1984-03-17",
  visit_type: "New patient visit",
  department: "Primary care",
  preferred_language: "English",
  visit_reason: "Establish primary care and review recurring migraine headaches over the past three months.",
  full_name: "Elena M. Vasquez",
  phone: "+1 206 555 0173",
  email: "elena.vasquez@example.com",
  address: "718 Alder Street, Apt 4B",
  city: "Seattle",
  state: "WA",
  postal_code: "98109",
  preferred_contact: "Email",
  emergency_contact: "Marco Vasquez",
  emergency_phone: "+1 206 555 0188",
  emergency_relation: "Spouse / partner",
  conditions: ["High blood pressure"],
  has_allergies: true,
  allergy_details: "Penicillin (rash); seasonal pollen.",
  taking_medications: true,
  medication_list: "Lisinopril 10 mg, once daily in the morning.\nIbuprofen 200 mg as needed for headache, up to twice a week.",
  height_in: "66",
  weight_lb: "148",
  payer: "Blue Harbor PPO",
  member_id: "BHP-8841207",
  group_number: "GRP-20418",
  policy_holder: "Elena M. Vasquez",
  policy_relation: "Self",
  payment_arrangement: "",
  has_secondary_insurance: false,
  secondary_payer: "",
  secondary_member_id: "",
  secondary_group: "",
  consent_treatment: true,
  consent_privacy: true,
  consent_communications: true,
  signer_name: "Elena M. Vasquez",
  patient_signed_date: "2026-12-22",
  signer_relation: "Patient",
};

const intakeScenario = {
  id: "patient-intake",
  label: "Patient intake",
  tabLabel: "Patient intake",
  badge: "Healthcare",
  title: "Patient intake",
  description: "Register a new patient, capture insurance and health details, and sign the consent section.",
  pdf: "samples/patient-intake.pdf",
  documentIdField: "patient_id",
  filenameBase: "patient-intake",
  fields: intakeFields,
  sections: [
    { id: "visit", title: "Visit details", layout: "grid", fields: ["patient_id", "intake_date", "dob", "visit_type", "department", "preferred_language", "visit_reason"] },
    {
      id: "patient",
      title: "Patient information",
      layout: "grid",
      fields: ["full_name", "phone", "email", "address", "city", "state", "postal_code", "preferred_contact", "emergency_contact", "emergency_phone", "emergency_relation"],
    },
    {
      id: "health",
      title: "Health information",
      layout: "grid",
      fields: ["conditions", "has_allergies", "allergy_details", "taking_medications", "medication_list", "height_in", "weight_lb", "bmi"],
    },
    {
      id: "insurance",
      title: "Insurance",
      layout: "grid",
      fields: ["payer", "member_id", "group_number", "policy_holder", "policy_relation", "payment_arrangement", "has_secondary_insurance", "secondary_payer", "secondary_member_id", "secondary_group"],
    },
    {
      id: "consent",
      title: "Consent & authorization",
      layout: "grid",
      fields: ["consent_treatment", "consent_privacy", "consent_communications"],
    },
    {
      id: "signature",
      title: "Patient / guardian signature",
      layout: "grid",
      fields: ["signer_name", "patient_signed_date", "signer_relation"],
      signatures: ["signature_patient"],
    },
  ],
  signatures: {
    signature_patient: {
      label: "Patient / guardian signature",
      hint: "Placed on the patient signature line on page 2.",
      pageIndex: 1,
      x: 54,
      y: 536,
      width: 292,
      height: 46,
      nameField: "signer_name",
      sampleName: "Elena M. Vasquez",
      required: true,
    },
  },
  sample: intakeSample,
  sampleSignatures: { signature_patient: "Elena M. Vasquez" },
  compute(values) {
    const height = num(values.height_in);
    const weight = num(values.weight_lb);
    if (!(height > 0) || !(weight > 0)) return { bmi: "" };
    const bmi = (703 * weight) / (height * height);
    return { bmi: Number.isFinite(bmi) && bmi > 0 ? bmi.toFixed(1) : "" };
  },
  validateExtra() {
    return [];
  },
};

/* ------------------------------------------------------------------ */
/* Purchase order                                                      */
/* ------------------------------------------------------------------ */

const poFields = {
  po_number: { label: "PO number", span: 1, hint: "Assigned by purchasing." },
  order_date: { label: "Order date", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  required_date: { label: "Required by", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD", requiredMessage: "Add the date the order is required by." },

  vendor_name: { label: "Vendor name", span: 2, placeholder: "Cascade Office Supply, Inc." },
  vendor_contact: { label: "Contact person", span: 1 },
  vendor_phone: { label: "Phone", span: 1 },
  vendor_email: { label: "Email", span: 2, validate: ruleEmail, placeholder: "orders@vendor.example" },
  vendor_address: { label: "Address", span: 2 },

  ship_same_as_company: {
    label: "Ship to company HQ",
    span: 2,
    hint: "Hide the delivery address fields below and use the Northwind office address.",
    switch: true,
  },
  ship_contact: { label: "Receiving contact", span: 1, visibleWhen: (v) => !v.ship_same_as_company, requiredWhen: (v) => !v.ship_same_as_company },
  ship_address: { label: "Delivery address", span: 2, visibleWhen: (v) => !v.ship_same_as_company, requiredWhen: (v) => !v.ship_same_as_company },
  ship_city: { label: "City", span: 1, visibleWhen: (v) => !v.ship_same_as_company, requiredWhen: (v) => !v.ship_same_as_company },
  ship_postal: { label: "Postal code", span: 1, visibleWhen: (v) => !v.ship_same_as_company, requiredWhen: (v) => !v.ship_same_as_company },

  payment_terms: { label: "Payment terms", span: 1 },
  shipping_method: { label: "Shipping method", span: 2, chips: true },
  notes: { label: "Notes / special instructions", span: 2, multiline: true, rows: 3, placeholder: "Delivery window, packing slip reference, or other instructions." },

  tax_rate: { label: "Tax rate", span: 1 },
  shipping_cost: { label: "Shipping cost", span: 1, prefix: "$", validate: (v) => ruleMoney(v) },
  subtotal: { label: "Subtotal", computed: true, prefix: "$" },
  tax_amount: { label: "Tax", computed: true, prefix: "$" },
  total_amount: { label: "Total", computed: true, prefix: "$", emphasis: true },

  confirm_accurate: {
    label: "The quantities, unit prices and delivery dates on this purchase order are accurate and accepted.",
    span: 2,
    requiredMessage: "Please confirm the order details are accurate.",
  },
  notify_vendor: { label: "Email a copy of this purchase order to the vendor contact", span: 2 },
  print_name: { label: "Authorized by (print name)", span: 2 },
  signer_title: { label: "Title", span: 1 },
  signed_date: { label: "Date signed", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
};

for (let i = 1; i <= 5; i++) {
  poFields[`item_${i}_desc`] = { label: `Line ${i} description`, placeholder: i === 1 ? "Item or service" : "" };
  poFields[`item_${i}_qty`] = { label: `Line ${i} quantity`, validate: (v) => ruleMoney(v, { integer: true }) };
  poFields[`item_${i}_price`] = { label: `Line ${i} unit price`, validate: (v) => ruleMoney(v) };
  poFields[`item_${i}_amount`] = { label: `Line ${i} amount`, computed: true, prefix: "$" };
}

const poSample = {
  order_date: "2026-12-18",
  required_date: "2026-12-28",
  vendor_name: "Cascade Office Supply, Inc.",
  vendor_contact: "Dana Whitfield",
  vendor_phone: "+1 206 555 0142",
  vendor_email: "orders@cascadeoffice.example",
  vendor_address: "880 Rainier Ave S, Seattle, WA 98144",
  ship_same_as_company: false,
  ship_contact: "Alex Rivera",
  ship_address: "42 Harbor Street, Suite 300",
  ship_city: "Seattle",
  ship_postal: "98104",
  item_1_desc: "A4 copy paper, 80 gsm (case of 10)",
  item_1_qty: "12",
  item_1_price: "42.50",
  item_2_desc: "HP 26A toner cartridge",
  item_2_qty: "4",
  item_2_price: "89.00",
  item_3_desc: "Ergonomic gel pens, blue (box of 12)",
  item_3_qty: "3",
  item_3_price: "18.00",
  item_4_desc: "Letter-size file folders (100 pack)",
  item_4_qty: "2",
  item_4_price: "24.50",
  item_5_desc: "Desk organizer, black",
  item_5_qty: "2",
  item_5_price: "32.00",
  payment_terms: "Net 30",
  shipping_method: "Ground",
  notes: "Deliver to the 3rd floor mailroom between 9:00 and 16:00. Reference the PO number on all packing slips.",
  tax_rate: "8.25%",
  shipping_cost: "35.00",
  confirm_accurate: true,
  notify_vendor: true,
  print_name: "Morgan Ellis",
  signer_title: "Procurement Lead",
  signed_date: "2026-12-18",
};

const poScenario = {
  id: "purchase-order",
  label: "Purchase order",
  tabLabel: "Purchase",
  badge: "Procurement",
  title: "Purchase order",
  description: "Fill vendor, delivery and line-item details. Line amounts and totals update as you type.",
  pdf: "samples/purchase-order.pdf",
  documentIdField: "po_number",
  filenameBase: "purchase-order",
  fields: poFields,
  sections: [
    { id: "order", title: "Order details", layout: "grid", fields: ["po_number", "order_date", "required_date"] },
    { id: "vendor", title: "Vendor", layout: "grid", fields: ["vendor_name", "vendor_contact", "vendor_phone", "vendor_email", "vendor_address"] },
    { id: "shipto", title: "Ship to", layout: "grid", fields: ["ship_same_as_company", "ship_contact", "ship_address", "ship_city", "ship_postal"] },
    {
      id: "items",
      title: "Line items",
      layout: "item-grid",
      hint: "Tab through cells or press Enter to move down a column.",
      itemGrid: {
        rowCount: 5,
        prefix: "item_",
        columns: [
          { key: "desc", label: "Description", grid: "minmax(0, 1fr)", type: "text" },
          { key: "qty", label: "Qty", grid: "46px", type: "text", align: "right", inputMode: "numeric" },
          { key: "price", label: "Unit price", grid: "66px", type: "text", align: "right", prefix: "$" },
          { key: "amount", label: "Amount", grid: "78px", readonly: true, align: "right", prefix: "$" },
        ],
      },
    },
    { id: "payment", title: "Payment & delivery", layout: "grid", fields: ["payment_terms", "shipping_method", "notes"] },
    { id: "totals", title: "Totals", layout: "totals", fields: ["subtotal", "tax_rate", "tax_amount", "shipping_cost", "total_amount"] },
    {
      id: "approval",
      title: "Signature & approval",
      layout: "grid",
      fields: ["confirm_accurate", "notify_vendor", "print_name", "signer_title", "signed_date"],
      signatures: ["signature_authorized"],
    },
  ],
  signatures: {
    signature_authorized: {
      label: "Authorized signature",
      hint: "Sign with mouse, touch or stylus. The signature is placed above the signature line on page 2.",
      pageIndex: 1,
      x: 54,
      y: 330,
      width: 232,
      height: 60,
      nameField: "print_name",
      sampleName: "Morgan Ellis",
      required: true,
    },
  },
  sample: poSample,
  sampleSignatures: { signature_authorized: "Morgan Ellis" },
  compute(values) {
    const amounts = [];
    let subtotal = 0;
    for (let i = 1; i <= 5; i++) {
      const q = num(values[`item_${i}_qty`]);
      const p = num(values[`item_${i}_price`]);
      const hasValue = String(values[`item_${i}_qty`] || "").trim() !== "" || String(values[`item_${i}_price`] || "").trim() !== "";
      const amount = hasValue && q > 0 && p >= 0 ? q * p : 0;
      amounts.push(money(amount));
      subtotal += amount;
    }
    const rate = parseFloat(String(values.tax_rate || "0").replace("%", "")) || 0;
    const tax = subtotal * (rate / 100);
    const shipping = num(values.shipping_cost);
    const total = subtotal + tax + shipping;
    const out = {
      subtotal: money(subtotal),
      tax_amount: money(tax),
      total_amount: money(total),
    };
    for (let i = 1; i <= 5; i++) out[`item_${i}_amount`] = amounts[i - 1];
    return out;
  },
  validateExtra(values) {
    const issues = [];
    for (let i = 1; i <= 5; i++) {
      const vals = {
        desc: String(values[`item_${i}_desc`] || "").trim(),
        qty: String(values[`item_${i}_qty`] || "").trim(),
        price: String(values[`item_${i}_price`] || "").trim(),
      };
      const any = vals.desc || vals.qty || vals.price;
      if (!any) continue;
      const missing = ["desc", "qty", "price"].filter((k) => !vals[k]);
      if (missing.length) {
        issues.push({
          field: `item_${i}_${missing[0]}`,
          message: `Line ${i}: add a description, quantity and unit price.`,
        });
      }
    }
    return issues;
  },
};

/* ------------------------------------------------------------------ */
/* Expense claim                                                       */
/* ------------------------------------------------------------------ */

const expFields = {
  claim_id: { label: "Claim ID", span: 1, hint: "Assigned by finance." },
  submit_date: { label: "Submit date", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  claimant_name: { label: "Employee name", span: 1 },
  claimant_email: { label: "Work email", span: 1, validate: ruleEmail },
  employee_id: { label: "Employee ID", span: 1 },
  department: { label: "Department", span: 1 },
  cost_center: { label: "Cost center", span: 1 },
  trip_purpose: { label: "Business purpose", span: 2, placeholder: "What was the trip or purchase for?" },
  payment_method: {
    label: "Payment method",
    span: 2,
    chips: true,
    hint: "Bank details are required when reimbursement is paid by bank transfer.",
    requiredMessage: "Choose how you want to be reimbursed.",
  },
  bank_account_name: { label: "Account holder", span: 2, visibleWhen: (v) => v.payment_method === "Bank transfer", requiredWhen: (v) => v.payment_method === "Bank transfer" },
  bank_iban: { label: "IBAN / account no.", span: 1, visibleWhen: (v) => v.payment_method === "Bank transfer", requiredWhen: (v) => v.payment_method === "Bank transfer" },
  bank_swift: { label: "SWIFT / routing", span: 1, visibleWhen: (v) => v.payment_method === "Bank transfer", requiredWhen: (v) => v.payment_method === "Bank transfer" },
  total_expenses: { label: "Total expenses", computed: true, prefix: "$" },
  advance_received: { label: "Advance received", span: 1, prefix: "$", validate: (v) => ruleMoney(v) },
  amount_due: { label: "Amount due", computed: true, prefix: "$", emphasis: true },
  notes: { label: "Notes for finance", span: 2, multiline: true, rows: 3, placeholder: "Split receipts, tips, or anything the approver should know." },
  attest_accurate: {
    label: "I confirm that these expenses were incurred for Northwind Trading Co. business and are accurate.",
    span: 2,
    requiredMessage: "Please confirm the expense declaration.",
  },
  confirm_receipts: {
    label: "I have attached receipts for all expenses over $25.",
    span: 2,
    requiredMessage: "Please confirm receipts are attached.",
  },
  claimant_signed_date: { label: "Date signed", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  manager_name: { label: "Approved by (print name)", span: 1 },
  manager_title: { label: "Title", span: 1 },
  approver_signed_date: { label: "Date signed", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
};

for (let i = 1; i <= 6; i++) {
  expFields[`item_${i}_date`] = { label: `Line ${i} date`, validate: ruleDate, placeholder: "YYYY-MM-DD" };
  expFields[`item_${i}_category`] = { label: `Line ${i} category` };
  expFields[`item_${i}_desc`] = { label: `Line ${i} description`, placeholder: i === 1 ? "What was purchased?" : "" };
  expFields[`item_${i}_amount`] = { label: `Line ${i} amount`, prefix: "$", validate: (v) => ruleMoney(v) };
  expFields[`item_${i}_receipt`] = { label: `Receipt attached`, checkboxLabel: "Receipt" };
}

const expSample = {
  submit_date: "2026-12-18",
  claimant_name: "Jordan Avery",
  claimant_email: "jordan.avery@northwind.example",
  employee_id: "NT-2048",
  department: "Sales",
  cost_center: "CC-410 Sales West",
  trip_purpose: "Regional customer visits and partner workshop in Portland, OR (Dec 8–11).",
  item_1_date: "2026-12-08",
  item_1_category: "Travel",
  item_1_desc: "Round-trip rail ticket, Seattle–Portland",
  item_1_amount: "96.00",
  item_1_receipt: true,
  item_2_date: "2026-12-08",
  item_2_category: "Lodging",
  item_2_desc: "Hotel, 3 nights (business rate)",
  item_2_amount: "486.00",
  item_2_receipt: true,
  item_3_date: "2026-12-09",
  item_3_category: "Meals",
  item_3_desc: "Team dinner with customer, 4 people",
  item_3_amount: "142.80",
  item_3_receipt: true,
  item_4_date: "2026-12-10",
  item_4_category: "Meals",
  item_4_desc: "Working lunch, 2 people",
  item_4_amount: "38.50",
  item_4_receipt: false,
  item_5_date: "2026-12-11",
  item_5_category: "Travel",
  item_5_desc: "Airport shuttle and parking",
  item_5_amount: "54.00",
  item_5_receipt: true,
  item_6_date: "",
  item_6_category: "",
  item_6_desc: "",
  item_6_amount: "",
  item_6_receipt: false,
  payment_method: "Bank transfer",
  bank_account_name: "Jordan Avery",
  bank_iban: "US64 0001 0002 0003 0004 5678",
  bank_swift: "NWBKUS33",
  advance_received: "200.00",
  notes: "Customer dinner receipt includes a $24.00 tip; itemized receipt attached.",
  attest_accurate: true,
  confirm_receipts: true,
  claimant_signed_date: "2026-12-18",
  manager_name: "Riley Chen",
  manager_title: "Regional Sales Manager",
  approver_signed_date: "2026-12-18",
};

const expRowTemplate = {
  prefix: "item_",
  rowCount: 6,
  fields: [
    { key: "date", span: 1, type: "text" },
    { key: "category", span: 1, type: "combobox" },
    { key: "desc", span: 2 },
    { key: "amount", span: 1, type: "text", align: "right", prefix: "$" },
    { key: "receipt", span: 1, type: "checkbox" },
  ],
};

const expScenario = {
  id: "expense-claim",
  label: "Expense claim",
  tabLabel: "Expense claim",
  badge: "Finance",
  title: "Expense claim",
  description: "Log trip expenses, choose a payment method and collect employee and manager signatures.",
  pdf: "samples/expense-claim.pdf",
  documentIdField: "claim_id",
  filenameBase: "expense-claim",
  fields: expFields,
  sections: [
    { id: "claim", title: "Claim details", layout: "grid", fields: ["claim_id", "submit_date", "claimant_name", "claimant_email", "employee_id", "department", "cost_center", "trip_purpose"] },
    { id: "items", title: "Expense lines", layout: "rows", hint: "Only lines with data are checked. Dates use YYYY-MM-DD.", rows: expRowTemplate },
    { id: "payment", title: "Payment method", layout: "grid", fields: ["payment_method", "bank_account_name", "bank_iban", "bank_swift"] },
    { id: "totals", title: "Reimbursement summary", layout: "totals", fields: ["total_expenses", "advance_received", "amount_due"] },
    { id: "notes", title: "Notes", layout: "grid", fields: ["notes"] },
    { id: "declaration", title: "Declaration", layout: "grid", fields: ["attest_accurate", "confirm_receipts"] },
    {
      id: "claimant-signature",
      title: "Employee signature",
      layout: "grid",
      fields: ["claimant_signed_date"],
      signatures: ["signature_claimant"],
    },
    {
      id: "approval",
      title: "Manager approval",
      layout: "grid",
      fields: ["manager_name", "manager_title", "approver_signed_date"],
      signatures: ["signature_approver"],
    },
  ],
  signatures: {
    signature_claimant: {
      label: "Employee signature",
      hint: "Placed on the employee signature line on page 2.",
      pageIndex: 1,
      x: 54,
      y: 350,
      width: 226,
      height: 48,
      nameField: "claimant_name",
      sampleName: "Jordan Avery",
      required: true,
    },
    signature_approver: {
      label: "Manager signature",
      hint: "Placed on the manager approval line on page 2.",
      pageIndex: 1,
      x: 326,
      y: 430,
      width: 232,
      height: 46,
      nameField: "manager_name",
      sampleName: "Riley Chen",
      required: true,
    },
  },
  sample: expSample,
  sampleSignatures: { signature_claimant: "Jordan Avery", signature_approver: "Riley Chen" },
  compute(values) {
    let total = 0;
    for (let i = 1; i <= 6; i++) total += num(values[`item_${i}_amount`]);
    const advance = num(values.advance_received);
    return {
      total_expenses: money(total),
      amount_due: money(total - advance),
    };
  },
  validateExtra(values) {
    const issues = [];
    let completeRows = 0;
    for (let i = 1; i <= 6; i++) {
      const get = (k) => String(values[`item_${i}_${k}`] || "").trim();
      const parts = {
        date: get("date"),
        category: get("category"),
        desc: get("desc"),
        amount: get("amount"),
      };
      const any = Object.values(parts).some(Boolean) || values[`item_${i}_receipt`] === true;
      if (!any) continue;
      const missing = ["date", "category", "desc", "amount"].filter((k) => !parts[k]);
      if (missing.length) {
        issues.push({
          field: `item_${i}_${missing[0]}`,
          message: `Expense line ${i}: complete the date, category, description and amount.`,
        });
      } else {
        completeRows += 1;
      }
    }
    if (completeRows === 0 && !issues.length) {
      issues.push({ field: "item_1_desc", message: "Add at least one complete expense line." });
    }
    return issues;
  },
};

/* ------------------------------------------------------------------ */
/* Job application                                                     */
/* ------------------------------------------------------------------ */

const jobFields = {
  application_id: { label: "Application ID", span: 1, hint: "Assigned by People & Culture." },
  applied_date: { label: "Application date", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  applicant_name: { label: "Full name", span: 1 },
  applicant_email: { label: "Email", span: 1, validate: ruleEmail },
  applicant_phone: { label: "Phone", span: 1 },
  applicant_city: { label: "City", span: 1 },
  applicant_state: { label: "State / region", span: 1 },
  position: { label: "Position applied for", span: 2 },
  start_date: { label: "Earliest start date", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
  expected_salary: { label: "Expected salary (USD/yr)", span: 1, prefix: "$", validate: (v) => (v && !/^\d{4,7}$/.test(String(v).trim().replace(/,/g, "")) ? "Enter a yearly salary as a number, e.g. 62000." : "") },
  employment_type: { label: "Employment type", span: 1, chips: true, requiredMessage: "Choose an employment type." },
  work_auth: {
    label: "Work authorization",
    span: 1,
    chips: true,
    hint: "Select “Need sponsorship” to provide details.",
    requiredMessage: "Choose your work authorization status.",
  },
  sponsorship_details: { label: "Sponsorship details", span: 2, visibleWhen: (v) => v.work_auth === "Need sponsorship", requiredWhen: (v) => v.work_auth === "Need sponsorship" },
  skills: { label: "Skills", span: 2, required: true, requiredMessage: "Select at least one skill.", widget: "chips", hint: "Select all that apply." },
  referral_source: { label: "How did you hear about us?", span: 1 },
  referral_other: { label: "Please specify", span: 1, visibleWhen: (v) => v.referral_source === "Other", requiredWhen: (v) => v.referral_source === "Other" },
  remote_preference: { label: "Work preference", span: 2, chips: true, requiredMessage: "Choose a work preference." },
  cover_note: { label: "Cover note", span: 2, multiline: true, rows: 4, placeholder: "Tell us why you are a great fit for this role." },
  consent_background: {
    label: "I consent to a background check as part of the hiring process, where permitted by law.",
    span: 2,
    requiredMessage: "Please give your background check consent.",
  },
  consent_privacy: {
    label: "I have read and agree to the Northwind Trading Co. candidate privacy notice.",
    span: 2,
    requiredMessage: "Please accept the candidate privacy notice.",
  },
  applicant_signed_date: { label: "Date signed", span: 1, validate: ruleDate, placeholder: "YYYY-MM-DD" },
};

const jobSample = {
  applied_date: "2026-12-18",
  applicant_name: "Taylor Morgan",
  applicant_email: "taylor.morgan@example.com",
  applicant_phone: "+1 415 555 0187",
  applicant_city: "Oakland",
  applicant_state: "CA",
  position: "Customer Support Specialist",
  start_date: "2027-01-11",
  expected_salary: "62000",
  employment_type: "Full-time",
  work_auth: "Citizen or PR",
  sponsorship_details: "",
  skills: ["Customer service", "CRM tools", "Spreadsheets"],
  referral_source: "Employee referral",
  referral_other: "",
  remote_preference: "Hybrid",
  cover_note: "I have spent three years supporting SaaS customers across chat, email and phone. I enjoy turning a frustrated customer into a confident one and documenting fixes so the next person finds them faster.",
  consent_background: true,
  consent_privacy: true,
  applicant_signed_date: "2026-12-18",
};

const jobScenario = {
  id: "job-application",
  label: "Job application",
  tabLabel: "Job application",
  badge: "People & Culture",
  title: "Job application",
  description: "Complete candidate details, work authorization, skills and consent, then sign the application.",
  pdf: "samples/job-application.pdf",
  documentIdField: "application_id",
  filenameBase: "job-application",
  fields: jobFields,
  sections: [
    { id: "personal", title: "Personal information", layout: "grid", fields: ["application_id", "applied_date", "applicant_name", "applicant_email", "applicant_phone", "applicant_city", "applicant_state"] },
    { id: "position", title: "Position details", layout: "grid", fields: ["position", "start_date", "expected_salary", "employment_type", "work_auth", "sponsorship_details"] },
    { id: "skills", title: "Skills & source", layout: "grid", fields: ["skills", "referral_source", "referral_other", "remote_preference"] },
    { id: "cover", title: "Cover note", layout: "grid", fields: ["cover_note"] },
    { id: "consent", title: "Consent", layout: "grid", fields: ["consent_background", "consent_privacy"] },
    { id: "signature", title: "Applicant signature", layout: "grid", fields: ["applicant_signed_date"], signatures: ["signature_applicant"] },
  ],
  signatures: {
    signature_applicant: {
      label: "Applicant signature",
      hint: "Placed on the applicant signature line on page 2.",
      pageIndex: 1,
      x: 54,
      y: 430,
      width: 286,
      height: 54,
      nameField: "applicant_name",
      sampleName: "Taylor Morgan",
      required: true,
    },
  },
  sample: jobSample,
  sampleSignatures: { signature_applicant: "Taylor Morgan" },
  compute() {
    return {};
  },
  validateExtra() {
    return [];
  },
};

export const SCENARIOS = [intakeScenario, poScenario, expScenario, jobScenario];

export function scenarioById(id) {
  return SCENARIOS.find((s) => s.id === id) || null;
}
