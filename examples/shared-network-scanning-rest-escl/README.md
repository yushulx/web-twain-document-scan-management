# Shared Network Scanning: Raw eSCL & DWT 19.5.2 REST API

Zero-dependency Node.js 20+ scripts comparing direct eSCL/AirScan acquisition with the **Dynamic Web TWAIN 19.5.2 REST API** (`/api/device/scanners` + `/api/device/scanners/jobs`).

## 1. Direct eSCL (AirScan / Mopria)

```bash
node escl-scan.mjs http://192.168.1.50 ./escl-page.png
```

## 2. Dynamic Web TWAIN 19.5.2 REST API (USB + Network Scanners)

```bash
DWT_LICENSE="YOUR-KEY" DWT_TOKEN="OPTIONAL-BEARER-TOKEN" node dwt-rest-scan.mjs http://127.0.0.1:18622
```

## Article

[How to Scan Documents over a Shared Network: TWAIN, SANE, eSCL, TWAIN Direct, and REST APIs](https://www.dynamsoft.com/codepool/overview-of-scanning-over-shared-network.html)
