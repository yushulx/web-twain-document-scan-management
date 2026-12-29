// Refactored DWT 19.5.2 REST API JS interop for .NET MAUI Blazor.
// Uses the standard /api/ endpoints with DWT-PRODUCT-KEY header, autoRun: true,
// optional Bearer token auth, /next-page streaming, and DELETE cleanup.

export const ScannerType = {
    TWAINSCANNER: 0x10,
    WIASCANNER: 0x20,
    TWAINX64SCANNER: 0x40,
    ICASCANNER: 0x80,
    SANESCANNER: 0x100,
    ESCLSCANNER: 0x200,
    WIFIDIRECTSCANNER: 0x400,
    WIATWAINSCANNER: 0x800,
};

function buildHeaders(accessToken, extra = {}) {
    const headers = { ...extra };
    if (accessToken && accessToken.trim()) {
        headers['Authorization'] = `Bearer ${accessToken.trim()}`;
    }
    return headers;
}

export const dwtRestInterop = {
    getServerVersion: async function (host, accessToken = '') {
        const response = await fetch(`${host.replace(/\/+$/, '')}/api/server/version`, {
            headers: buildHeaders(accessToken),
        });
        if (!response.ok) {
            throw new Error(`GET /api/server/version failed (${response.status})`);
        }
        return response.json();
    },

    getDevices: async function (host, scannerType, selectId, accessToken = '') {
        const select = document.getElementById(selectId);
        if (select) select.innerHTML = '';

        let url = `${host.replace(/\/+$/, '')}/api/device/scanners`;
        if (scannerType != null && scannerType !== '') {
            url += `?type=${scannerType}`;
        }

        const response = await fetch(url, { headers: buildHeaders(accessToken) });
        if (!response.ok) {
            throw new Error(`GET /api/device/scanners failed (${response.status})`);
        }

        const devices = await response.json();
        if (select) {
            for (const device of devices) {
                const option = document.createElement('option');
                option.textContent = device.name;
                option.value = device.device;
                select.add(option);
            }
        }
        return devices;
    },

    scanDocument: async function (
        host,
        licenseKey,
        sourceSelectId,
        pixelTypeSelectId,
        resolutionSelectId,
        showUICheckId,
        adfCheckId,
        duplexCheckId,
        timeout = 30,
        accessToken = ''
    ) {
        const baseHost = host.replace(/\/+$/, '');
        const select = document.getElementById(sourceSelectId);
        const device = select ? select.value : '';
        if (!device) {
            throw new Error('Please select a scanner before scanning.');
        }
        if (!licenseKey || !licenseKey.trim()) {
            throw new Error('Please supply a valid Dynamic Web TWAIN product key.');
        }

        const showUICheck = document.getElementById(showUICheckId);
        const pixelTypeSelect = document.getElementById(pixelTypeSelectId);
        const resolutionSelect = document.getElementById(resolutionSelectId);
        const adfCheck = document.getElementById(adfCheckId);
        const duplexCheck = document.getElementById(duplexCheckId);

        const feederEnabled = Boolean(adfCheck && adfCheck.checked);
        const payload = {
            autoRun: true,
            device,
            scannerFailureTimeout: timeout,
            config: {
                IfShowUI: Boolean(showUICheck && showUICheck.checked),
                PixelType: pixelTypeSelect ? pixelTypeSelect.selectedIndex : 2,
                Resolution: resolutionSelect ? parseInt(resolutionSelect.value, 10) : 200,
                IfFeederEnabled: feederEnabled,
                IfDuplexEnabled: feederEnabled && Boolean(duplexCheck && duplexCheck.checked),
            },
        };

        let jobUid = '';
        try {
            const response = await fetch(`${baseHost}/api/device/scanners/jobs`, {
                method: 'POST',
                headers: buildHeaders(accessToken, {
                    'Content-Type': 'application/json',
                    'DWT-PRODUCT-KEY': licenseKey.trim(),
                }),
                body: JSON.stringify(payload),
            });
            if (!response.ok) {
                const detail = await response.text().catch(() => '');
                throw new Error(`POST /api/device/scanners/jobs failed (${response.status}) ${detail}`);
            }

            const job = await response.json();
            jobUid = job.jobuid;
            if (!jobUid) {
                throw new Error('Dynamic Web TWAIN Service did not return a jobuid.');
            }

            return await this.getImages(baseHost, jobUid, accessToken);
        } finally {
            if (jobUid) {
                await this.deleteJob(baseHost, jobUid, accessToken);
            }
        }
    },

    getImages: async function (host, jobUid, accessToken = '') {
        const images = [];
        const url = `${host.replace(/\/+$/, '')}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`;

        while (true) {
            const response = await fetch(url, { headers: buildHeaders(accessToken) });
            if (response.status === 204 || response.status === 404 || response.status === 410) {
                break;
            }
            if (!response.ok) {
                throw new Error(`GET next-page failed (${response.status})`);
            }
            const blob = await response.blob();
            if (!blob.size) {
                break;
            }
            images.push(URL.createObjectURL(blob));
        }
        return images;
    },

    deleteJob: async function (host, jobUid, accessToken = '') {
        if (!jobUid) return;
        await fetch(`${host.replace(/\/+$/, '')}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
            method: 'DELETE',
            headers: buildHeaders(accessToken),
        }).catch(() => {});
    },
};

if (typeof window !== 'undefined') {
    window.dwtRestInterop = dwtRestInterop;
}
