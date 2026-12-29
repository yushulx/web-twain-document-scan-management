const ScannerType = {
    TWAINSCANNER: 0x10,
    WIASCANNER: 0x20,
    TWAINX64SCANNER: 0x40,
    ICASCANNER: 0x80,
    SANESCANNER: 0x100,
    ESCLSCANNER: 0x200,
};

const ALL_SCANNERS =
    ScannerType.TWAINSCANNER |
    ScannerType.TWAINX64SCANNER |
    ScannerType.WIASCANNER |
    ScannerType.ICASCANNER |
    ScannerType.SANESCANNER |
    ScannerType.ESCLSCANNER;

const hostInput = document.getElementById('serviceHost');
const licenseInput = document.getElementById('licenseKey');
const tokenInput = document.getElementById('accessToken');
const sourcesSelect = document.getElementById('sources');
const statusEl = document.getElementById('status');
const previewImg = document.getElementById('documentImage');
const thumbBox = document.getElementById('thumbBox');
const queryBtn = document.getElementById('queryBtn');
const scanBtn = document.getElementById('scanBtn');

const objectUrls = [];

function getHost() {
    return (hostInput.value.trim() || 'http://127.0.0.1:18622').replace(/\/+$/, '');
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
    statusEl.textContent = message;
    statusEl.style.color = isError ? '#b42318' : '#306877';
}

async function getDevices(host, scannerType = ALL_SCANNERS) {
    const response = await fetch(`${host}/api/device/scanners?type=${scannerType}`, {
        headers: buildHeaders(),
    });
    if (!response.ok) {
        throw new Error(`GET /api/device/scanners failed (${response.status})`);
    }
    return response.json();
}

async function createScanJob(host, license, device, config, timeout = 30) {
    const response = await fetch(`${host}/api/device/scanners/jobs`, {
        method: 'POST',
        headers: buildHeaders({
            'Content-Type': 'application/json',
            'DWT-PRODUCT-KEY': license,
        }),
        body: JSON.stringify({
            autoRun: true,
            device,
            config,
            scannerFailureTimeout: timeout,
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

queryBtn.addEventListener('click', async () => {
    queryBtn.disabled = true;
    try {
        const devices = await getDevices(getHost(), ALL_SCANNERS);
        sourcesSelect.innerHTML = '';
        for (const device of devices) {
            const option = document.createElement('option');
            option.textContent = device.name;
            option.value = device.device;
            sourcesSelect.add(option);
        }
        setStatus(devices.length ? `Found ${devices.length} scanner(s).` : 'Service ready, no scanners found.');
    } catch (error) {
        setStatus(error.message, true);
    } finally {
        queryBtn.disabled = false;
    }
});

scanBtn.addEventListener('click', async () => {
    const device = sourcesSelect.value;
    const license = licenseInput.value.trim();
    if (!device) {
        setStatus('Select a scanner first.', true);
        return;
    }
    if (!license) {
        setStatus('Enter a Dynamic Web TWAIN product key.', true);
        return;
    }

    const useFeeder = document.getElementById('useFeeder').checked;
    const config = {
        IfShowUI: document.getElementById('showUI').checked,
        PixelType: parseInt(document.getElementById('pixelType').value, 10),
        Resolution: parseInt(document.getElementById('resolution').value, 10),
        IfFeederEnabled: useFeeder,
        IfDuplexEnabled: useFeeder && document.getElementById('useDuplex').checked,
    };

    const host = getHost();
    let jobUid = '';
    scanBtn.disabled = true;
    try {
        setStatus('Scanning...');
        const job = await createScanJob(host, license, device, config);
        jobUid = job.jobuid;
        if (!jobUid) {
            throw new Error('The service did not return a jobuid.');
        }

        const images = await getImages(host, jobUid);
        if (!images.length) {
            setStatus('Scan finished with 0 pages.');
            return;
        }

        for (const url of images) {
            previewImg.src = url;
            const thumb = document.createElement('img');
            thumb.src = url;
            thumb.alt = 'Scanned thumbnail';
            thumb.addEventListener('click', () => {
                previewImg.src = url;
                for (const img of thumbBox.querySelectorAll('img')) img.classList.remove('active');
                thumb.classList.add('active');
            });
            thumbBox.insertBefore(thumb, thumbBox.firstChild);
        }
        setStatus(`Scanned ${images.length} page(s).`);
    } catch (error) {
        setStatus(error.message, true);
    } finally {
        await deleteJob(host, jobUid);
        scanBtn.disabled = false;
    }
});

window.addEventListener('beforeunload', () => {
    for (const url of objectUrls) {
        URL.revokeObjectURL(url);
    }
});
