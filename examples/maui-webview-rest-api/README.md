# .NET MAUI WebView — DWT 19.5.2 REST API Scanner

Refactored HTML/JavaScript frontend designed for hosting inside a `.NET MAUI` `WebView` control (Windows/macOS), using **Dynamic Web TWAIN 19.5.2** standard `/api/` endpoints instead of legacy `/DWTAPI/` routes.

## Endpoints Used

- `GET /api/device/scanners?type=<mask>`
- `POST /api/device/scanners/jobs` (`DWT-PRODUCT-KEY` header, `autoRun: true`, reads `jobuid`)
- `GET /api/device/scanners/jobs/{jobuid}/next-page?type=image/jpeg`
- `DELETE /api/device/scanners/jobs/{jobuid}` (executed in `finally` to release the scanner lock)

Optional `Authorization: Bearer <token>` is supported for token-protected DWT 19.5+ services.

## Run Locally

```bash
python3 -m http.server 8080
# open http://localhost:8080/
```

## Tutorial

[How to Integrate a JavaScript Document Scanner in .NET MAUI WebView](https://www.dynamsoft.com/codepool/maui-webview-javascript-document-scanner.html)
