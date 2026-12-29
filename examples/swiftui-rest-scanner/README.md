# SwiftUI Scanner — DWT 19.5.2 REST API Reference

Refactored Swift `async/await` REST client for macOS and iOS SwiftUI apps using **Dynamic Web TWAIN 19.5.2** standard `/api/` endpoints:

- `GET /api/device/scanners?type=<mask>`
- `POST /api/device/scanners/jobs` (`DWT-PRODUCT-KEY` header, `autoRun: true`, decodes `{ jobuid }`)
- `GET /api/device/scanners/jobs/{jobuid}/next-page?type=image/jpeg` (stops on `204`, `404`, or `410`)
- `DELETE /api/device/scanners/jobs/{jobuid}` (always called after fetching pages to release the scanner lock)

Supports optional `Authorization: Bearer <token>` for token-protected DWT 19.5+ services. For multi-user production LAN or VDI deployments, front the service with an authenticated HTTPS gateway rather than exposing port `18622` directly.

## Tutorial

[Build a SwiftUI Document Scanner for macOS and iOS Using the Dynamic Web TWAIN REST API](https://www.dynamsoft.com/codepool/swiftui-digitize-document-network-scanner.html)
