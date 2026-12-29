# 3D ADF Mailroom & Claims Sorting Lab (Dynamic Web TWAIN 19.5.2)

Standalone runnable copy of the interactive 3D high-speed duplex ADF mailroom simulator powered by **Dynamic Web TWAIN 19.5.2**, **Three.js 0.188.0**, and **bwip-js 4.11.4**.

- Live hosted demo: https://www.dynamsoft.com/codepool/demos/adf-mailroom-sorting-simulator/
- Tutorial: https://www.dynamsoft.com/codepool/3d-adf-mailroom-claims-sorting-web-twain.html

## Run Locally

```bash
python -m http.server 8085 --bind 127.0.0.1
# Open http://localhost:8085/
```

## License

Set `window.DWT_LICENSE_KEY` before loading `app.js` or replace `TRIAL_LICENSE_KEY` in `dwt-bridge.js` with your own key. Get a [30-day free trial license](https://www.dynamsoft.com/customer/license/trialLicense/?product=dcv&package=cross-platform).

## Local Service Installers (DWT 19.5.2)

- Windows: https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.msi
- macOS: https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.pkg
- Linux DEB (x64): https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.deb
- Linux RPM (x64): https://unpkg.com/dwt@19.5.2/dist/dist/DynamicWebTWAINServiceSetup.rpm
