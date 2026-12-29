/*
 * Shared Dynamsoft Barcode Reader JS fallback for 3D Dynamic Web TWAIN demos.
 *
 * When DWObject.Addon.BarcodeReader.decode fails, is unavailable, or returns
 * license-masked / exception results (e.g. "[Attention(exceptionCode:-10017)]
 * DO**CL*-3195-**"), the demos lazy-load dynamsoft-barcode-reader-bundle@11.6.6000
 * and decode the post-processed page Blob locally in the browser using
 * CaptureVisionRouter.
 */

export const DBR_JS_VERSION = '11.6.6000';
export const DBR_JS_CDN_URL = `https://cdn.jsdelivr.net/npm/dynamsoft-barcode-reader-bundle@${DBR_JS_VERSION}/dist/dbr.bundle.js`;

const LEGACY_LSU_KEY = /^lsu\d[\d-]*$/;
const ATTENTION_RE = /\[Attention\s*\(\s*exceptionCode\s*:\s*(-?\d+)\s*\)\]/i;
const MULTI_ASTERISK_RE = /\*{2,}/;
const LICENSE_ERROR_RE = /license.*(?:invalid|expired|not\s+found|unlicensed)/i;

let _bundlePromise = null;
const _routerPromises = new Map();

export function detectDwtBarcodeIssue(raw, results = []) {
    if (raw && raw.exception && Number(raw.exception) !== 0) {
        const code = Number(raw.exception);
        return {
            issue: true,
            code,
            reason: raw.description || `exceptionCode:${code}`
        };
    }

    if (Array.isArray(raw)) {
        for (const item of raw) {
            if (item && item.exception && Number(item.exception) !== 0) {
                const code = Number(item.exception);
                return {
                    issue: true,
                    code,
                    reason: item.description || `exceptionCode:${code}`
                };
            }
        }
    }

    const texts = [];
    if (Array.isArray(results)) {
        for (const r of results) {
            if (r && typeof r.text === 'string') texts.push(r.text);
            else if (typeof r === 'string') texts.push(r);
        }
    }
    if (Array.isArray(raw)) {
        for (const item of raw) {
            if (item && typeof item.barcodeText === 'string') texts.push(item.barcodeText);
        }
    }

    for (const text of texts) {
        const attn = ATTENTION_RE.exec(text);
        if (attn) {
            const code = Number(attn[1]);
            return {
                issue: true,
                code,
                reason: `Attention(exceptionCode:${code})`
            };
        }
        if (MULTI_ASTERISK_RE.test(text)) {
            return {
                issue: true,
                code: -10017,
                reason: 'Masked barcode text (license restriction)'
            };
        }
        if (LICENSE_ERROR_RE.test(text)) {
            return {
                issue: true,
                code: -10017,
                reason: text
            };
        }
    }

    return { issue: false, code: 0, reason: '' };
}

export function removeLegacyLsuRecords() {
    if (typeof window === 'undefined') return Promise.resolve(0);
    if (window.DemoLicenseGuard && typeof window.DemoLicenseGuard.removeLegacyRecords === 'function') {
        return window.DemoLicenseGuard.removeLegacyRecords();
    }
    return new Promise((resolve) => {
        if (!window.indexedDB || typeof indexedDB.databases !== 'function') {
            resolve(0);
            return;
        }
        let settled = false;
        let removed = 0;
        const finish = () => {
            if (settled) return;
            settled = true;
            resolve(removed);
        };
        const timer = setTimeout(finish, 1500);
        const done = () => {
            clearTimeout(timer);
            finish();
        };
        indexedDB.databases().then((list) => {
            const exists = (list || []).some((entry) => entry && entry.name === 'dynamdlsinfo');
            if (!exists) {
                done();
                return;
            }
            const open = indexedDB.open('dynamdlsinfo');
            open.onerror = done;
            open.onblocked = done;
            open.onsuccess = () => {
                const db = open.result;
                if (!db.objectStoreNames.contains('keyvaluepairs')) {
                    db.close();
                    done();
                    return;
                }
                try {
                    const tx = db.transaction('keyvaluepairs', 'readwrite');
                    const store = tx.objectStore('keyvaluepairs');
                    const keysRequest = store.getAllKeys();
                    keysRequest.onsuccess = () => {
                        const keys = keysRequest.result || [];
                        keys.forEach((key) => {
                            if (typeof key === 'string' && LEGACY_LSU_KEY.test(key)) {
                                store.delete(key);
                                removed += 1;
                            }
                        });
                    };
                    tx.oncomplete = tx.onerror = tx.onabort = () => {
                        db.close();
                        done();
                    };
                } catch {
                    db.close();
                    done();
                }
            };
        }).catch(done);
    });
}

export function loadDbrJsBundle() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return Promise.reject(new Error('DBR JS fallback requires a browser environment.'));
    }
    if (window.Dynamsoft?.CVR?.CaptureVisionRouter && window.Dynamsoft?.License?.LicenseManager) {
        return Promise.resolve(window.Dynamsoft);
    }
    if (_bundlePromise) return _bundlePromise;

    _bundlePromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        let finished = false;
        const fail = (message) => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            script.remove();
            _bundlePromise = null;
            reject(new Error(message));
        };
        const timer = setTimeout(() => fail(`Timed out loading DBR JS ${DBR_JS_VERSION} bundle.`), 45000);
        script.src = DBR_JS_CDN_URL;
        script.async = true;
        script.onload = () => {
            try {
                if (finished) return;
                if (!window.Dynamsoft?.CVR?.CaptureVisionRouter || !window.Dynamsoft?.License?.LicenseManager) {
                    fail(`DBR JS ${DBR_JS_VERSION} bundle loaded without CVR/License globals.`);
                    return;
                }
                finished = true;
                clearTimeout(timer);
                resolve(window.Dynamsoft);
            } catch (err) {
                fail((err && err.message) || String(err));
            }
        };
        script.onerror = () => fail(`Failed to load DBR JS ${DBR_JS_VERSION} from CDN.`);
        document.head.appendChild(script);
    });
    return _bundlePromise;
}

export function getDbrJsRouter(licenseKey) {
    if (!licenseKey) {
        return Promise.reject(new Error('Missing license key for DBR JS fallback.'));
    }
    if (_routerPromises.has(licenseKey)) {
        return _routerPromises.get(licenseKey);
    }
    const promise = (async () => {
        await loadDbrJsBundle();
        await removeLegacyLsuRecords();
        await window.Dynamsoft.License.LicenseManager.initLicense(licenseKey, true);
        if (window.Dynamsoft.Core?.CoreModule?.loadWasm) {
            await window.Dynamsoft.Core.CoreModule.loadWasm(['DBR']);
        }
        return window.Dynamsoft.CVR.CaptureVisionRouter.createInstance();
    })().catch((err) => {
        _routerPromises.delete(licenseKey);
        throw err;
    });
    _routerPromises.set(licenseKey, promise);
    return promise;
}

export async function decodeBlobWithDbrJs(blob, licenseKey, templateName = 'ReadBarcodes_Default') {
    const router = await getDbrJsRouter(licenseKey);
    const captured = await router.capture(blob, templateName);
    if (captured && captured.errorCode && Number(captured.errorCode) !== 0) {
        throw new Error(captured.errorString || `DBR JS error ${captured.errorCode}`);
    }
    const critBarcode = (typeof window !== 'undefined' && window.Dynamsoft?.Core?.EnumCapturedResultItemType?.CRIT_BARCODE) ?? 2;
    const items = (captured && Array.isArray(captured.items)) ? captured.items : [];
    const results = items
        .filter((item) => item && (item.type === critBarcode || (item.type === undefined && typeof item.text === 'string')))
        .map((item) => ({
            text: String(item.text || '').trim(),
            format: String(item.formatString || '')
        }))
        .filter((r) => r.text);
    const issue = detectDwtBarcodeIssue(null, results);
    if (issue.issue) {
        throw new Error(`DBR JS fallback returned masked output (${issue.reason}).`);
    }
    return results;
}
