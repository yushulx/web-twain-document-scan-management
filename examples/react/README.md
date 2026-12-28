# React + Vite Document Scanning App with Dynamic Web TWAIN 19.5

Modern **React 19 + Vite + TypeScript** sample for [Dynamic Web TWAIN 19.5.2](https://www.dynamsoft.com/web-twain/overview/), replacing Create React App and `ncp`.

## Features

- Cross-platform scanner discovery (`TWAIN`, `WIA`, `ICA`, `SANE`, and `eSCL`) via `GetDevicesAsync()`
- React `StrictMode`-safe initialization and `Dynamsoft.DWT.Unload()` cleanup
- Local image and PDF import (`Addon.PDF.SetReaderOptions`)
- Cross-platform asset copy script (`scripts/copy-dwt.mjs` using `fs.cpSync`)

## Prerequisites

- Node.js 20+
- [Dynamic Web TWAIN 30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform)
- Dynamic Web TWAIN Service 19.5.2 installed on the desktop (or the [virtual scanner](https://github.com/yushulx/virtual-scanner/releases))

## Getting Started

```bash
npm install
VITE_DWT_LICENSE_KEY="YOUR-TRIAL-LICENSE-KEY" npm run dev
```

For production builds:

```bash
npm run build
```

## Tutorial

[How to Integrate Document Scanning in a React + Vite App with Dynamic Web TWAIN 19.5](https://www.dynamsoft.com/codepool/react-document-scanning-web-twain.html)
