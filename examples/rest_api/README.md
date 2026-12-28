# Dynamic Web TWAIN 19.5 REST API Example (JavaScript)

Plain-JavaScript example using `fetch()` against the **Dynamic Web TWAIN 19.5** standard REST API (`/api/`):

- `GET  /api/device/scanners?type=<mask>` — list TWAIN, WIA, ICA, SANE, and eSCL scanners
- `POST /api/device/scanners/jobs` — create and start a scan job (`DWT-PRODUCT-KEY` header)
- `GET  /api/device/scanners/jobs/{jobuid}/next-page?type=image/jpeg` — stream scanned pages until `204 No Content`
- `DELETE /api/device/scanners/jobs/{jobuid}` — release the scanner lock

Optional Bearer token authentication (`Authorization: Bearer <token>`) is supported for DWT 19.5+ services with access control enabled.

## Prerequisites

1. Install **Dynamic Web TWAIN Service 19.5.2**:
   - Windows: [DynamicWebTWAINServiceSetup.msi](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.msi)
   - macOS: [DynamicWebTWAINServiceSetup.pkg](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.pkg)
   - Linux: [DynamicWebTWAINServiceSetup.deb](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.deb) / [RPM](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.rpm)
2. Get a [30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform).
3. Serve this folder over HTTP/HTTPS (do not open via `file://`):

```bash
python3 -m http.server 8080
# open http://localhost:8080/
```

If calling the service from a different origin, add your page origin to `Access-Control-Allow-Origin` in `DSConfiguration.ini` and restart the service.

## Tutorial

[How to Scan Documents from a Web Page Using the Dynamic Web TWAIN REST API](https://www.dynamsoft.com/codepool/web-twain-rest-api-scan-document.html)
