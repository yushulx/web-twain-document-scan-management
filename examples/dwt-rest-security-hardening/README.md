# DWT 19.5.2 REST Security Hardening

Same-origin proxy keeping `DWT-PRODUCT-KEY` and `Authorization: Bearer <token>` off the browser, emitting a strict CSP header for `wss://127.0.0.1:18623 wss://127.0.0.1:18626`.

```bash
DWT_LICENSE="YOUR_KEY" DWT_TOKEN="YOUR_TOKEN" node server.mjs
```

Guide: https://www.dynamsoft.com/codepool/dynamic-web-twain-19-5-security-token-csp-lna.html
