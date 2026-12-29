# .NET MAUI Blazor — DWT 19.5.2 REST API JS Interop

Refactored standalone JS interop module for the .NET MAUI Blazor document scanner tutorial, upgraded from legacy `/DWTAPI/` preview routes to the standard **Dynamic Web TWAIN 19.5.2** `/api/` contract:

- `GET /api/server/version` — verify local service health
- `GET /api/device/scanners?type=<mask>` — enumerate TWAIN, WIA, ICA, SANE, and eSCL scanners
- `POST /api/device/scanners/jobs` — create and auto-start scan job (`DWT-PRODUCT-KEY` header, `autoRun: true`, returns `{ jobuid }`)
- `GET /api/device/scanners/jobs/{jobuid}/next-page?type=image/jpeg` — stream pages until `204` / `404` / `410`
- `DELETE /api/device/scanners/jobs/{jobuid}` — always release the scanner lock in `finally`

Supports optional `Authorization: Bearer <token>` for DWT 19.5+ services with token access control enabled.

## Prerequisites

- Dynamic Web TWAIN Service 19.5.2 ([Windows MSI](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.msi), [macOS PKG](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.pkg), [Linux DEB](https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.deb))
- A [30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform)

## Tutorial

[How to Build a Desktop Document Scanner with .NET MAUI Blazor and TWAIN](https://www.dynamsoft.com/codepool/dotnet-maui-blazor-twain-document-scanner.html)
