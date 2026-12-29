# eSCL Network Scanner (Dynamic Web TWAIN 19.5.2)

Side-by-side browser sample showing **eSCL / AirPrint** scanning with both:

- **JavaScript SDK mode** (`dwt@19.5.2`, `GetDevicesAsync(0x200, true)`, `AcquireImageAsync`)
- **REST API mode** (`GET /api/device/scanners?type=0x200`, `POST /api/device/scanners/jobs` with `DWT-PRODUCT-KEY`, `/next-page`, `DELETE`)

## Prerequisites

- Dynamic Web TWAIN Service 19.5.2 ([MSI](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.msi) / [PKG](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.pkg) / [DEB](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.deb))
- A [30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform)

## Quick Smoke Test (Mock eSCL)

```bash
node escl-smoke.mjs http://127.0.0.1:<mock-escl-port>
```

## Tutorial

[Scanning Documents from eSCL Network Scanners with Dynamic Web TWAIN 19.5 (and Windows 2027 Driverless Migration)](https://www.dynamsoft.com/codepool/web-twain-scan-document-escl-scanner.html)
