const defaultPort = window.location.protocol === 'https:' ? 18623 : 18622;
const defaultHost = `${window.location.protocol}//127.0.0.1:${defaultPort}`;

const serviceUrlInput = document.getElementById('serviceUrl');
const licenseInput = document.getElementById('inputText');
const tokenInput = document.getElementById('accessToken');
const sourcesSelect = document.getElementById('sources');
const statusEl = document.getElementById('status');
const loadingIndicator = document.getElementById('loading-indicator');
const queryDevicesButton = document.getElementById('query-devices-button');
const scanButton = document.getElementById('scan-button');
const previewImg = document.getElementById('document-image');
const thumbBox = document.getElementById('thumb-box');

serviceUrlInput.value = defaultHost;

const ScannerType = {
    TWAINSCANNER: 0x10,
    WIASCANNER: 0x20,
    TWAINX64SCANNER: 0x40,
    ICASCANNER: 0x80,
    SANESCANNER: 0x100,
    ESCLSCANNER: 0x200,
    WIFIDIRECTSCANNER: 0x400,
    WIATWAINSCANNER: 0x800,
};

const ALL_SCANNERS =
    ScannerType.TWAINSCANNER |
    ScannerType.TWAINX64SCANNER |
    ScannerType.WIASCANNER |
    ScannerType.ICASCANNER |
    ScannerType.SANESCANNER |
    ScannerType.ESCLSCANNER;

const objectUrls = [];

function getHost() {
    return (serviceUrlInput.value.trim() || defaultHost).replace(/\/+$/, '');
}

function buildHeaders(extra = {}) {
    const headers = { ...extra };
    const token = tokenInput.value.trim();
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
}

function setStatus(message, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.style.color = isError ? '#b42318' : '#244c57';
}

function setBusy(busy) {
    queryDevicesButton.disabled = busy;
    scanButton.disabled = busy;
    if (loadingIndicator) {
        loadingIndicator.style.display = busy ? 'flex' : 'none';
    }
}

async function getDevices(host, scannerType = ALL_SCANNERS) {
    const url = `${host}/api/device/scanners?type=${scannerType}`;
    const response = await fetch(url, { headers: buildHeaders() });
    if (!response.ok) {
        throw new Error(`GET /api/device/scanners failed (${response.status})`);
    }
    return response.json();
}

async function createScanJob(host, license, device, config) {
    const url = `${host}/api/device/scanners/jobs`;
    const response = await fetch(url, {
        method: 'POST',
        headers: buildHeaders({
            'Content-Type': 'application/json',
            'DWT-PRODUCT-KEY': license,
        }),
        body: JSON.stringify({
            autoRun: true,
            device,
            config,
            scannerFailureTimeout: 30,
        }),
    });
    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`POST /api/device/scanners/jobs failed (${response.status}) ${detail}`);
    }
    return response.json();
}

async function getImages(host, jobUid) {
    const images = [];
    const url = `${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}/next-page?type=image/jpeg`;
    while (true) {
        const response = await fetch(url, { headers: buildHeaders() });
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
        const imageUrl = URL.createObjectURL(blob);
        objectUrls.push(imageUrl);
        images.push(imageUrl);
    }
    return images;
}

async function deleteJob(host, jobUid) {
    if (!jobUid) return;
    await fetch(`${host}/api/device/scanners/jobs/${encodeURIComponent(jobUid)}`, {
        method: 'DELETE',
        headers: buildHeaders(),
    }).catch(() => {});
}

queryDevicesButton.onclick = async () => {
    setBusy(true);
    try {
        const devices = await getDevices(getHost(), ALL_SCANNERS);
        sourcesSelect.innerHTML = '';
        for (const device of devices) {
            const option = document.createElement('option');
            option.textContent = device.name;
            option.value = device.device;
            sourcesSelect.add(option);
        }
        setStatus(devices.length ? `Found ${devices.length} scanner(s).` : 'Service connected, but no scanners were reported.');
    } catch (error) {
        setStatus(error.message, true);
    } finally {
        setBusy(false);
    }
};

scanButton.onclick = async () => {
    const device = sourcesSelect.value;
    if (!device) {
        setStatus('Please get devices and select a scanner first.', true);
        return;
    }
    const license = licenseInput.value.trim();
    if (!license) {
        setStatus('Please enter a valid Dynamic Web TWAIN product key.', true);
        return;
    }

    const useFeeder = Boolean(document.getElementById('useFeeder')?.checked);
    const useDuplex = useFeeder && Boolean(document.getElementById('useDuplex')?.checked);
    const config = {
        IfShowUI: false,
        PixelType: 2,
        Resolution: 200,
        IfFeederEnabled: useFeeder,
        IfDuplexEnabled: useDuplex,
    };

    const host = getHost();
    let jobUid = '';
    setBusy(true);
    try {
        setStatus('Creating scan job...');
        const job = await createScanJob(host, license, device, config);
        jobUid = job.jobuid;
        if (!jobUid) {
            throw new Error('The service did not return a jobuid.');
        }

        const images = await getImages(host, jobUid);
        if (!images.length) {
            setStatus('Scan finished with 0 pages (check feeder paper or scanner UI setting).');
            return;
        }

        for (const url of images) {
            previewImg.src = url;
            const thumb = document.createElement('img');
            thumb.src = url;
            thumb.alt = 'Scanned page thumbnail';
            thumb.addEventListener('click', () => {
                previewImg.src = url;
            });
            thumbBox.appendChild(thumb);
        }
        setStatus(`Scanned ${images.length} page(s).`);
    } catch (error) {
        setStatus(error.message, true);
    } finally {
        await deleteJob(host, jobUid);
        setBusy(false);
    }
};

window.addEventListener('beforeunload', () => {
    for (const url of objectUrls) {
        URL.revokeObjectURL(url);
    }
});
