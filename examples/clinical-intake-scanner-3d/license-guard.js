/*
 * Shared license guard for Dynamsoft Codepool demos.
 *
 * DBR 11.6.x / DCV 3.6.x bundles read the `lsu<handshakeCode>` record from the
 * shared `dynamdlsinfo` IndexedDB database and treat it as a legacy flag: when
 * present the license worker skips creating or reading the client UUID (`cu`),
 * the /auth request goes out without `cu`, and the license server answers
 * HTTP 400 errorCode 199 "Request message Parse error".
 *
 * Dynamic Web TWAIN 19.5+ writes that record on the same origin: opening any
 * DWT demo on www.dynamsoft.com (web-twain-scanner, document-converter, ...)
 * leaves `lsu200000-101648490` = the DWT machine UUID in `dynamdlsinfo`, which
 * breaks every DBR/DCV demo in the same browser profile.
 *
 * Include this script BEFORE the demo scripts call initLicense(). It removes
 * the stale `lsu<handshakeCode>` records from `dynamdlsinfo` (it never creates
 * the database and never delays start-up) and exposes `window.DemoLicenseGuard`
 * with a `ready` promise. Once the SDK license worker handles `lsu` records
 * correctly this file and its script tags can be removed.
 */
(function () {
    'use strict';
    if (window.DemoLicenseGuard) return;

    var DB_NAME = 'dynamdlsinfo';
    var STORE_NAME = 'keyvaluepairs';
    // DWT's client-UUID records: `lsu` + handshake code (e.g. lsu200000-101648490).
    var LEGACY_KEY = /^lsu\d[\d-]*$/;

    function removeLegacyRecords() {
        return new Promise(function (resolve) {
            if (!window.indexedDB || typeof indexedDB.databases !== 'function') { resolve(0); return; }
            var settled = false;
            var removed = 0;
            var finish = function () {
                if (settled) return;
                settled = true;
                resolve(removed);
            };
            var timer = setTimeout(finish, 1500);
            var done = function () { clearTimeout(timer); finish(); };
            indexedDB.databases().then(function (list) {
                var exists = (list || []).some(function (entry) {
                    return entry && entry.name === DB_NAME;
                });
                if (!exists) { done(); return; }
                var open = indexedDB.open(DB_NAME);
                open.onerror = done;
                open.onblocked = done;
                open.onsuccess = function () {
                    var db = open.result;
                    if (!db.objectStoreNames.contains(STORE_NAME)) { db.close(); done(); return; }
                    try {
                        var tx = db.transaction(STORE_NAME, 'readwrite');
                        var store = tx.objectStore(STORE_NAME);
                        var keysRequest = store.getAllKeys();
                        keysRequest.onsuccess = function () {
                            var keys = keysRequest.result || [];
                            keys.forEach(function (key) {
                                if (typeof key === 'string' && LEGACY_KEY.test(key)) {
                                    store.delete(key);
                                    removed += 1;
                                }
                            });
                        };
                        tx.oncomplete = tx.onerror = tx.onabort = function () { db.close(); done(); };
                    } catch (error) {
                        db.close();
                        done();
                    }
                };
            }).catch(done);
        });
    }

    window.DemoLicenseGuard = {
        ready: removeLegacyRecords(),
        removeLegacyRecords: removeLegacyRecords
    };
})(window);
