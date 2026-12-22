# PDF Form Filler

A browser-based PDF form filler built with [Dynamsoft Document Viewer](https://www.dynamsoft.com/document-viewer/overview) 5.1 and its PDF form APIs. Fill a real AcroForm PDF directly on the page or through a guided side panel, add a handwritten or typed signature, and export an editable or flattened PDF — everything runs in the browser, with no server and no upload.

[Online demo](https://www.dynamsoft.com/codepool/demos/pdf-form-filler/)

## Features

- **Four built-in fillable forms** — a two-page patient intake (healthcare), purchase order, expense claim and job application. Each sample is a real AcroForm PDF with named text fields, checkboxes, radio groups, combo boxes and list boxes.
- **Two-way sync** — type into a PDF widget and the side panel updates; edit a panel control and the PDF field is written with `DDV.formManager.setFieldProps()`.
- **Calculated fields** — line amounts, subtotal, tax, total, amount due and BMI are read-only PDF fields recomputed by the app and written back with `setFieldProps()`.
- **Conditional fields** — `visible` and `required` are toggled per field: ticking “Ship to company HQ” hides the delivery-address fields, choosing “Bank transfer” reveals and requires the bank details, and in the patient intake form choosing “Self-pay” swaps the member and policy holder fields for a payment arrangement while ticking “Currently taking medications” reveals the medication list.
- **Validation** — required fields, date/email/money format rules, half-filled line items and missing signatures are listed as issues; clicking an issue navigates to the field or opens the signature dialog.
- **Signatures** — draw with mouse, touch or stylus, or type a name in a script font. The drawing is trimmed to a transparent PNG and placed on the signature line as a stamp annotation. This is a visual signature, not a PKI digital signature.
- **Open your own PDF** — any fillable PDF gets a generic panel built from the fields `formManager.getFields()` finds, plus a Place signature mode for scanned PDFs.
- **Editable or flattened export** — `saveToPdf({ saveAnnotation: "annotation" })` keeps AcroForm fields and the stamp editable; `"flatten"` bakes both into the page.

## Quick Start

The page uses ES modules, so serve the folder over HTTP:

```bash
cd examples/pdf-form-filler
python -m http.server 8080
# or: npx serve .
```

Open `http://localhost:8080/` in a modern browser with WebAssembly support (Chrome, Edge, Firefox or Safari).

## License

Dynamsoft Document Viewer 5.1 requires a license key. `app.js` contains a public trial key so the demo runs out of the box; replace `LICENSE_KEY` with your own key for production use.

[Get a 30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform)

The CDN script tags and `ENGINE_PATH` are pinned to `dynamsoft-document-viewer@5.1.0`. Register `DDV.AnnotationPlugin` before `DDV.FormPlugin`, and both before `DDV.Core.init()`.

## Project Structure

| File | Description |
| --- | --- |
| `index.html` | Page shell: scenario tabs, custom DDV toolbar, PDF viewer, assistant panel and signature dialog |
| `app.js` | DDV 5.1 integration: FormPlugin, field model, two-way sync, validation, signature stamp and export |
| `scenarios.js` | Field schema, labels, rules, calculations, sample data and signature positions for the four built-in forms |
| `styles.css` | Layout and theme |
| `samples/*.pdf` | The four sample fillable PDFs |
| `samples/generate-samples.cjs` | pdf-lib script that regenerates the sample PDFs |
| `thumbnail.png` | Thumbnail image |

## Regenerate the Sample PDFs

```bash
cd samples
npm install pdf-lib
node generate-samples.cjs .
```

The script writes `purchase-order.pdf`, `expense-claim.pdf`, `job-application.pdf` and `patient-intake.pdf` next to itself. Field names and drawn signature-line coordinates must stay in sync with `scenarios.js`.

## Implementation Notes

- Load `ddv.js`, `ddv-plugin-annotation.js` and `ddv-plugin-form.js` at version **5.1.0**, then call `DDV.use(DDV.AnnotationPlugin)`, `DDV.use(DDV.FormPlugin)` and `await DDV.Core.init()` before creating a viewer or document.
- DDV 5.1 validates `Source.fileData` as a `Blob`; a `File` from `<input type="file">` is rejected. Wrap it: `new Blob([await file.arrayBuffer()], { type: "application/pdf" })`.
- `setFieldProps()` accepts a checkbox option value or `"Off"`, a radio option value or `"Off"`, a combo box value or `null`, and a list box array or `null`. Form changes are not part of DDV's undo stack.
- `DDV.annotationManager.createAnnotation(pageUid, "stamp", { x, y, width, height, stamp: pngBlob, opacity: 1 })` returns a `Promise` — await it before reading `stamp.uid` or saving.
- Form widgets are interactive only in Pan mode. A live `signature` field widget renders above the page, so the demo hides it with `setFieldProps(uid, { visible: false })` before placing the stamp.
- XFA forms and PDF JavaScript actions are not supported by DDV 5.1.

## Blog
[How to Build a PDF Form Filler in JavaScript with Dynamsoft Document Viewer 5.1](https://www.dynamsoft.com/codepool/build-pdf-form-filler-javascript-document-viewer.html)
