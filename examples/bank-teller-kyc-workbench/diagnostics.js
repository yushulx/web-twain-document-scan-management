/*
 * DWT environment diagnostics drawer for the Web TWAIN scanner demo.
 *
 * Opened from "Run environment diagnostics" in the settings panel. Checks run
 * in the browser and nothing is uploaded:
 *   - Dynamsoft Service HTTP API 127.0.0.1:18622 (reads /api/server/version)
 *   - HTTPS API 127.0.0.1:18623 (also reveals a rejected service certificate)
 *   - Service setup page 127.0.0.1:18625
 *   - Local Network Access permission states (loopback-network, local-network)
 *   - Page origin / secure context, proxy interception, scanner enumeration
 *
 * The first request to 127.0.0.1 happens only after a click (opening the drawer
 * or "Run again"), which follows Chromium's Local Network Access guidance that
 * permission-triggering requests start from a user gesture. The legacy
 * combined permission name "local-network-access" is never queried: older
 * Chromium renderers crash on it.
 *
 * Every failed check carries a stable code (SVC_HTTP_DOWN, LNA_LOOPBACK_DENIED,
 * …) that links to a fix card with copyable commands, configuration snippets
 * and ADF parameter tips.
 *
 * Exposes window.DwtDiagnostics for app.js:
 *   record('error', { message, code, scope })   last failed SDK action
 *   record('success', { scope })                clears the recorded error
 *   record('connected', { scanners })           scanner count after Connect
 */
(function () {
  'use strict';

  if (typeof document === 'undefined' || window.DwtDiagnostics) return;
  const trigger = document.getElementById('diagnostics-open');
  if (!trigger) return;

  const SDK_VERSION = '19.5.2'; // keep in sync with VERSION in app.js
  const PROBE_TIMEOUT_MS = 2500;
  const SERVICE = {
    http: 'http://127.0.0.1:18622',
    https: 'https://127.0.0.1:18623',
    config: 'http://127.0.0.1:18625'
  };
  const SERVICE_DOCS = 'https://www.dynamsoft.com/web-twain/docs/faq/service-prompting-to-install-repeatedly.html';
  // Anchors on the hub are the lower-case code with underscores as hyphens.
  const HUB_URL = 'https://www.dynamsoft.com/codepool/guides/troubleshooting/';

  const INSTALLERS = [
    { label: 'Windows (.msi)', href: `https://unpkg.com/dwt@${SDK_VERSION}/dist/dist/DynamicWebTWAINServiceSetup.msi` },
    { label: 'macOS (.pkg)', href: `https://unpkg.com/dwt@${SDK_VERSION}/dist/dist/DynamicWebTWAINServiceSetup.pkg` },
    { label: 'Linux (.deb)', href: `https://unpkg.com/dwt@${SDK_VERSION}/dist/dist/DynamicWebTWAINServiceSetup.deb` },
    { label: 'Linux (.rpm)', href: `https://unpkg.com/dwt@${SDK_VERSION}/dist/dist/DynamicWebTWAINServiceSetup.rpm` }
  ];

  const SNIPPETS = {
    restartWindows: {
      title: 'Windows PowerShell (run as administrator)',
      code: 'Get-Service -DisplayName "Dynamic Web TWAIN Service*" | Restart-Service -Force'
    },
    probeCurl: {
      title: 'Probe the service from a terminal (-k skips the local certificate check)',
      code: 'curl http://127.0.0.1:18622/api/server/version\ncurl -k https://127.0.0.1:18623/api/server/version'
    },
    noProxy: {
      title: 'Start the browser without a proxy',
      code: 'chrome --no-proxy-server\nmsedge --no-proxy-server'
    },
    cors: {
      title: 'DSConfiguration.ini (service folder) — then restart the service',
      code: `[DS]\nAccess-Control-Allow-Origin=https://www.dynamsoft.com`
    },
    enableWebSetup: {
      title: 'DSConfiguration.ini — enable the setup page, then restart the service',
      code: '[DS]\nEnableWebSetup=TRUE'
    },
    firewall: {
      title: 'Windows Firewall rule (PowerShell, run as administrator)',
      code: 'netsh advfirewall firewall add rule name="Dynamic Web TWAIN Service" dir=in action=allow protocol=TCP localport=18622,18623,18625,18626'
    },
    lanClient: {
      title: 'Point a REST API client at the scanner host',
      code: "const host = 'http://192.168.1.20:18622'; // the scanner host's LAN IP"
    },
    serveLocal: {
      title: 'Serve the folder over HTTP',
      code: 'python3 -m http.server 8080\n# or: npx serve . -l 8080'
    },
    scanimage: {
      title: 'Linux — list SANE devices',
      code: 'scanimage -L'
    },
    cdnCurl: {
      title: 'Check the SDK script URL',
      code: `curl -I https://cdn.jsdelivr.net/npm/dwt@${SDK_VERSION}/dist/dynamsoft.webtwain.min.js`
    },
    adf: {
      title: 'The parameters this demo passes to AcquireImageAsync',
      code: [
        'await DWObject.AcquireImageAsync({',
        '  IfShowUI: false,             // true opens the scanner driver\'s own dialog',
        '  IfFeederEnabled: true,       // false scans the flatbed instead',
        '  IfDuplexEnabled: false,      // needs a duplex-capable feeder',
        '  IfCloseSourceAfterAcquire: true,',
        '  Resolution: 200,',
        '  PixelType: 2                 // 0 = B&W, 1 = grayscale, 2 = colour',
        '});'
      ].join('\n')
    }
  };

  const FIXES = {
    SVC_HTTP_DOWN: {
      title: 'Local service did not answer on 127.0.0.1:18622',
      steps: [
        'Check that Dynamic Web TWAIN Service is installed and running. On Windows open Services and look for Dynamic Web TWAIN Service (64-bit); on macOS or Linux look for the service process.',
        { snippet: 'restartWindows' },
        'Probe both API ports from a terminal. curl ignores the local certificate with -k:',
        { snippet: 'probeCurl' },
        { installers: true },
        'If curl answers but this page still fails, the browser blocked the request: allow Local Network Access, bypass any proxy that intercepts 127.0.0.1, or check that security software is not blocking ports 18622, 18623, 18625 and 18626.'
      ],
      links: [{ label: 'Why does the page keep asking to install the service?', href: SERVICE_DOCS }]
    },
    SVC_VERSION_MISMATCH: {
      title: 'Service module does not match the demo SDK (19.5.2)',
      steps: [
        `The demo loads Dynamic Web TWAIN ${SDK_VERSION}. The service answered with a different (or incompatible) core module, so install the ${SDK_VERSION} service for this computer and refresh the page.`,
        { installers: true },
        'Confirm the version the service reports:',
        { snippet: 'probeCurl' }
      ]
    },
    SVC_AUTH: {
      title: 'The service refused the request',
      steps: [
        'The service is running but answered with an HTTP error. Token validation or an origin allow-list is configured on it.',
        'If Access-Control-Allow-Origin is set in DSConfiguration.ini, add this page origin and reload the service:',
        { snippet: 'cors' },
        'If an access token is required, send it with the request or disable token validation for local development.'
      ]
    },
    SVC_HTTPS_DOWN: {
      title: 'HTTPS API did not answer on 127.0.0.1:18623',
      steps: [
        'Restart the service:',
        { snippet: 'restartWindows' },
        'Probe the HTTPS port directly:',
        { snippet: 'probeCurl' },
        'Security software, VPN clients and firewalls can block local ports — make sure 18622, 18623, 18625 and 18626 are allowed.'
      ]
    },
    HTTPS_CERT_UNTRUSTED: {
      title: 'The browser rejected the service HTTPS certificate',
      steps: [
        'HTTP 18622 answered, so the service is running, but this browser did not accept its HTTPS endpoint on 18623. That is usually an untrusted local certificate or a blocked port.',
        'Open https://127.0.0.1:18623/ in this browser once and accept the certificate, then click Run again.',
        'On Linux (Chrome and Firefox) also open https://127.0.0.1:18626/ and accept both certificates.',
        'If it still fails, reinstall the service so its local certificate is restored:',
        { installers: true }
      ],
      links: [
        { label: 'Open https://127.0.0.1:18623/', href: 'https://127.0.0.1:18623/' },
        { label: 'Open https://127.0.0.1:18626/', href: 'https://127.0.0.1:18626/' }
      ]
    },
    SVC_CONFIG_DOWN: {
      title: 'Service setup page did not answer on 127.0.0.1:18625',
      steps: [
        'The status and configuration page is served by the same service on http://127.0.0.1:18625/ (HTTPS: 18626).',
        'If the API ports answer but 18625 does not, restart the service or reinstall it:',
        { snippet: 'restartWindows' },
        { installers: true }
      ],
      links: [{ label: 'Open http://127.0.0.1:18625/', href: 'http://127.0.0.1:18625/' }]
    },
    PROXY_LOOPBACK: {
      title: 'Loopback requests timed out — a proxy may be intercepting 127.0.0.1',
      steps: [
        'Requests to 127.0.0.1 are timing out instead of being refused. A system proxy (Privoxy, a corporate PAC proxy, a VPN client) is usually swallowing loopback traffic.',
        'Start the browser without a proxy:',
        { snippet: 'noProxy' },
        'Or add 127.0.0.1 and localhost to the proxy bypass / exceptions list, then reload this page.',
        'Also check that antivirus or endpoint security software is not blocking ports 18622, 18623, 18625 and 18626.'
      ]
    },
    LNA_LOOPBACK_DENIED: {
      title: 'Local Network Access is blocked for this site',
      steps: [
        'Chromium 142+ (Chrome, Edge, Brave, Opera) and Firefox 153+ gate calls from a public website to 127.0.0.1 behind Local Network Access.',
        'Click the site controls icon (left of the address bar) for this page.',
        'Chrome 145+: set "Apps on device" (loopback-network) to Allow. Chrome 142–144: set "Local network access" to Allow.',
        'Firefox 153+: allow local network access for this site in the permission prompt or site settings.',
        'Reload the page and click Connect / refresh scanners.'
      ]
    },
    LNA_LOCAL_DENIED: {
      title: 'Local Network permission is blocked for this site',
      steps: [
        'This permission only matters when the page calls a scanner service on another machine\'s private IP (for example 192.168.1.20:18622 for LAN or Remote Scan). Scanning through 127.0.0.1 on this computer is unaffected.',
        'To allow LAN calls, set "Local Network" (local-network) to Allow in the site controls menu, then reload.'
      ]
    },
    INSECURE_ORIGIN: {
      title: 'The page is not a secure context',
      steps: [
        'Browsers only let pages call 127.0.0.1 from a secure context. Serve this app over HTTPS; http://localhost and http://127.0.0.1 also count as secure during local development.',
        'Opening index.html directly from the file system (file://) does not work — serve the folder over HTTP instead:',
        { snippet: 'serveLocal' }
      ]
    },
    NO_SCANNERS: {
      title: 'The service connected but reported no scanners',
      steps: [
        'Install the scanner vendor driver so the device exposes TWAIN, WIA, ICA or SANE. A scanner that only works in the vendor utility usually exposes no TWAIN/WIA interface.',
        { snippet: 'scanimage' },
        'No hardware? Install the virtual scanner, then click Connect again. It feeds eleven bundled sample images through the same scanning workflow.'
      ],
      links: [{ label: 'Virtual scanner releases', href: 'https://github.com/yushulx/virtual-scanner/releases' }]
    },
    MOBILE_UNSUPPORTED: {
      title: 'This demo needs a desktop browser',
      steps: [
        'Dynamic Web TWAIN Service and scanner drivers run on Windows, macOS and Linux desktops — phones and tablets cannot install the local service.',
        'To capture paper with a phone camera, use the multi-page document scanner demo instead.'
      ],
      links: [{ label: 'Open the Multi-Page Document Scanner', href: 'https://www.dynamsoft.com/codepool/demos/multi-document-capture/' }]
    },
    LICENSE_INVALID: {
      title: 'The licence key was rejected',
      steps: [
        'On dynamsoft.com this page activates a domain-bound Codepool licence automatically. Other hosts fall back to the public trial key, which expires.',
        'For a self-hosted copy, replace TRIAL_LICENSE_KEY in app.js with your own Dynamic Web TWAIN key.',
        'Get a 30-day trial licence from the Dynamsoft customer portal.'
      ],
      links: [{ label: 'Get a trial licence', href: 'https://www.dynamsoft.com/customer/license/trialLicense/?product=dwt' }]
    },
    SDK_CDN_FAILED: {
      title: 'The scanner SDK script could not load',
      steps: [
        `The page loads Dynamic Web TWAIN ${SDK_VERSION} from cdn.jsdelivr.net. Check that this network can reach it:`,
        { snippet: 'cdnCurl' },
        'Corporate TLS-inspection proxies sometimes block the script — allow cdn.jsdelivr.net, then reload.'
      ]
    },
    SCANNER_BUSY: {
      title: 'The scanner is locked by another application',
      steps: [
        'Another scanning utility, browser tab or service is holding the scanner, or the device is still busy with a previous job.',
        'Close the other scanning application, wait for the current job to finish, then click Scan again.'
      ]
    },
    ADF_PARAMS: {
      title: 'Document feeder (ADF) parameter tips',
      steps: [
        'The demo passes these parameters to AcquireImageAsync:',
        { snippet: 'adf' },
        'Empty feeder: with IfFeederEnabled: true and no paper loaded, the scan finishes with zero new pages. Load paper and scan again.',
        'Flatbed-only scanners can stall or wait when the feeder is requested: clear "Use document feeder", or tick "Show scanner driver settings" so the driver dialog can take over.',
        'Enable "Scan both sides (duplex)" only when the scanner supports duplex scanning through its feeder; the demo sends IfDuplexEnabled only when the feeder is on.'
      ]
    },
    LAN_BINDING: {
      title: 'Scan over the LAN from another device',
      steps: [
        'By default the service only accepts requests from localhost. Enable the setup page in DSConfiguration.ini inside the service install folder, then restart the service:',
        { snippet: 'enableWebSetup' },
        'Open http://127.0.0.1:18625/, go to External Access, set Host to this computer\'s LAN IP and add the firewall exception.',
        'Or add the port rule yourself on Windows:',
        { snippet: 'firewall' },
        'Then point the REST API client at the scanner host:',
        { snippet: 'lanClient' },
        'Devices on another machine also need the browser\'s Local Network permission (local-network) when the page origin is public.'
      ],
      links: [{ label: 'Open http://127.0.0.1:18625/', href: 'http://127.0.0.1:18625/' }]
    }
  };

  const CHECK_DEFS = [
    { id: 'http-api', group: 'service', label: 'HTTP API · 127.0.0.1:18622' },
    { id: 'https-api', group: 'service', label: 'HTTPS API · 127.0.0.1:18623' },
    { id: 'setup-page', group: 'service', label: 'Setup page · 127.0.0.1:18625' },
    { id: 'scanners', group: 'service', label: 'Scanner enumeration' },
    { id: 'page-origin', group: 'browser', label: 'Page origin & secure context' },
    { id: 'lna-loopback', group: 'browser', label: 'Loopback access · Local Network Access' },
    { id: 'lna-local', group: 'browser', label: 'Local network access · LAN IPs' },
    { id: 'proxy-path', group: 'browser', label: 'Proxy & firewall path' },
    { id: 'browser', group: 'browser', label: 'Browser & operating system' }
  ];

  const state = {
    open: false,
    running: false,
    lastFocus: null,
    scanners: null,
    lastError: null,
    results: null,
    checks: null
  };

  // --- DOM helpers -------------------------------------------------------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function track(name, extra) {
    const analytics = window.DemoAnalytics;
    if (analytics && typeof analytics.action === 'function') analytics.action(name, extra || {});
  }

  function fixElementId(code) {
    return 'diag-fix-' + String(code).toLowerCase().replace(/_/g, '-');
  }

  function now() {
    return window.performance && typeof window.performance.now === 'function' ? window.performance.now() : Date.now();
  }

  function buildDrawer() {
    const drawer = el('aside', 'diag');
    drawer.id = 'diagnostics-drawer';
    drawer.hidden = true;
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-labelledby', 'diag-title');

    const backdrop = el('div', 'diag-backdrop');
    backdrop.setAttribute('data-diag-close', '');
    drawer.appendChild(backdrop);

    const panel = el('div', 'diag-panel');
    panel.setAttribute('role', 'document');

    const head = el('header', 'diag-head');
    const headText = el('div', 'diag-head-text');
    headText.appendChild(el('p', 'diag-eyebrow', 'Dynamic Web TWAIN · Web TWAIN scanner demo'));
    const title = el('h2', '', 'Environment diagnostics');
    title.id = 'diag-title';
    headText.appendChild(title);
    headText.appendChild(el('p', 'diag-sub', 'Checks the local service, its ports and this browser\u2019s security state. Everything runs in your browser; nothing is uploaded.'));
    const closeX = el('button', 'diag-close', '\u00d7');
    closeX.type = 'button';
    closeX.setAttribute('aria-label', 'Close diagnostics');
    closeX.setAttribute('data-diag-close', '');
    head.appendChild(headText);
    head.appendChild(closeX);

    const body = el('div', 'diag-body');
    const summary = el('div', 'diag-summary');
    summary.id = 'diag-summary';
    summary.setAttribute('role', 'status');
    summary.setAttribute('aria-live', 'polite');
    summary.textContent = 'Open diagnostics to check the local service and browser permissions.';

    const lastError = el('div', 'diag-last-error');
    lastError.id = 'diag-last-error';
    lastError.hidden = true;

    const serviceSection = el('section', 'diag-section');
    const serviceTitle = el('h3', '', '1 · Local service & ports');
    serviceTitle.id = 'diag-service-title';
    serviceSection.setAttribute('aria-labelledby', 'diag-service-title');
    const serviceList = el('ul', 'diag-checks');
    serviceList.id = 'diag-service';
    serviceSection.appendChild(serviceTitle);
    serviceSection.appendChild(serviceList);

    const browserSection = el('section', 'diag-section');
    const browserTitle = el('h3', '', '2 · Browser & security compliance');
    browserTitle.id = 'diag-browser-title';
    browserSection.setAttribute('aria-labelledby', 'diag-browser-title');
    const browserList = el('ul', 'diag-checks');
    browserList.id = 'diag-browser';
    browserSection.appendChild(browserTitle);
    browserSection.appendChild(browserList);

    const fixesSection = el('section', 'diag-section');
    fixesSection.id = 'diag-fixes-section';
    fixesSection.hidden = true;
    const fixesTitle = el('h3', '', '3 · Fixes for what was found');
    fixesTitle.id = 'diag-fixes-title';
    fixesSection.setAttribute('aria-labelledby', 'diag-fixes-title');
    const fixes = el('div', 'diag-fixes');
    fixes.id = 'diag-fixes';
    fixesSection.appendChild(fixesTitle);
    fixesSection.appendChild(fixes);

    const more = el('details', 'diag-more');
    more.id = 'diag-more';
    more.appendChild(el('summary', '', 'Always useful: ADF parameters, LAN access, service control'));
    const moreBody = el('div', 'diag-more-body');
    moreBody.id = 'diag-more-body';
    more.appendChild(moreBody);

    body.appendChild(summary);
    body.appendChild(lastError);
    body.appendChild(serviceSection);
    body.appendChild(browserSection);
    body.appendChild(fixesSection);
    body.appendChild(more);

    const foot = el('footer', 'diag-foot-bar');
    const runButton = el('button', 'primary', 'Run again');
    runButton.id = 'diag-run';
    runButton.type = 'button';
    const closeButton = el('button', '', 'Close');
    closeButton.type = 'button';
    closeButton.setAttribute('data-diag-close', '');
    const note = el('span', 'diag-note', 'Checks start only when you open this drawer or click Run again.');
    foot.appendChild(runButton);
    foot.appendChild(closeButton);
    foot.appendChild(note);

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    drawer.appendChild(panel);

    const ui = { drawer, panel, summary, lastError, serviceList, browserList, fixesSection, fixes, more, moreBody, runButton };
    moreBody.appendChild(renderFix('ADF_PARAMS'));
    moreBody.appendChild(renderFix('LAN_BINDING'));

    runButton.addEventListener('click', () => { runChecks(); });
    drawer.addEventListener('click', event => {
      const closer = event.target && event.target.closest ? event.target.closest('[data-diag-close]') : null;
      if (closer) closeDrawer();
    });
    drawer.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = panel.querySelectorAll('button:not(:disabled), a[href], summary, [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    return ui;
  }

  // --- Fix cards ---------------------------------------------------------
  function copyWithFeedback(text, button, code) {
    const reset = (ok) => {
      button.textContent = ok ? 'Copied' : 'Press Ctrl+C';
      setTimeout(() => { button.textContent = 'Copy'; }, 1600);
    };
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
      area.remove();
      return ok;
    };
    const done = (ok) => {
      reset(ok);
      if (ok) track('diagnostics_copy', { code: code || '' });
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => done(true), () => done(fallback()));
    } else {
      done(fallback());
    }
  }

  function renderSnippet(key, code) {
    const snippet = SNIPPETS[key];
    const wrap = el('div', 'diag-snippet');
    const head = el('div', 'diag-snippet-head');
    head.appendChild(el('span', 'diag-snippet-title', snippet.title));
    const copy = el('button', 'diag-copy', 'Copy');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copy: ' + snippet.title);
    copy.addEventListener('click', () => copyWithFeedback(snippet.code, copy, code));
    head.appendChild(copy);
    const pre = el('pre');
    pre.appendChild(el('code', '', snippet.code));
    wrap.appendChild(head);
    wrap.appendChild(pre);
    return wrap;
  }

  function renderInstallers() {
    const wrap = el('div', 'diag-installers');
    INSTALLERS.forEach(item => {
      const link = el('a', '', item.label);
      link.href = item.href;
      link.target = '_blank';
      link.rel = 'noopener';
      wrap.appendChild(link);
    });
    return wrap;
  }

  function renderLinks(links) {
    const wrap = el('p', 'diag-links');
    links.forEach(item => {
      const link = el('a', '', item.label);
      link.href = item.href;
      link.target = '_blank';
      link.rel = 'noopener';
      wrap.appendChild(link);
    });
    return wrap;
  }

  function renderFix(code) {
    const fix = FIXES[code];
    if (!fix) return null;
    const card = el('article', 'diag-fix');
    card.id = fixElementId(code);
    const head = el('div', 'diag-fix-head');
    head.appendChild(el('code', 'diag-code', code));
    head.appendChild(el('h4', 'diag-fix-title', fix.title));
    card.appendChild(head);
    const steps = el('div', 'diag-steps');
    fix.steps.forEach(step => {
      if (typeof step === 'string') steps.appendChild(el('p', 'diag-step', step));
      else if (step.snippet) steps.appendChild(renderSnippet(step.snippet, code));
      else if (step.installers) steps.appendChild(renderInstallers());
    });
    card.appendChild(steps);
    if (fix.links && fix.links.length) card.appendChild(renderLinks(fix.links));
    const hub = el('p', 'diag-hub-links');
    const hubLink = el('a', 'diag-hub-link', 'Full troubleshooting guide \u2192');
    hubLink.href = HUB_URL + '#' + code.toLowerCase().replace(/_/g, '-');
    hubLink.target = '_blank';
    hubLink.rel = 'noopener';
    hub.appendChild(hubLink);
    card.appendChild(hub);
    return card;
  }

  function jumpToFix(code) {
    const target = document.getElementById(fixElementId(code));
    if (!target) return;
    const more = document.getElementById('diag-more');
    if (more && more.contains(target)) more.open = true;
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target.classList.add('diag-fix-flash');
    setTimeout(() => target.classList.remove('diag-fix-flash'), 1500);
  }

  // --- Check rendering ---------------------------------------------------
  function renderCheck(check) {
    const li = el('li', 'diag-check');
    li.dataset.check = check.id;
    li.dataset.state = check.state;
    const icon = el('span', 'diag-check-icon', check.state === 'pass' ? '\u2713' : check.state === 'checking' ? '' : check.state === 'info' ? 'i' : '!');
    icon.setAttribute('aria-hidden', 'true');
    const main = el('div', 'diag-check-main');
    const head = el('div', 'diag-check-head');
    head.appendChild(el('strong', 'diag-check-title', check.label));
    head.appendChild(el('span', 'diag-badge', check.badge));
    main.appendChild(head);
    const detail = el('p', 'diag-check-detail', check.detail || '');
    main.appendChild(detail);
    if (check.code) {
      const meta = el('p', 'diag-check-meta');
      meta.appendChild(el('code', 'diag-code', check.code));
      if (FIXES[check.code]) {
        const jump = el('a', 'diag-jump', 'Fix this');
        jump.href = '#' + fixElementId(check.code);
        jump.addEventListener('click', event => {
          event.preventDefault();
          jumpToFix(check.code);
        });
        meta.appendChild(jump);
      }
      main.appendChild(meta);
    }
    li.appendChild(icon);
    li.appendChild(main);
    return li;
  }

  function renderChecks(checks) {
    const service = document.getElementById('diag-service');
    const browser = document.getElementById('diag-browser');
    if (!service || !browser) return;
    service.replaceChildren();
    browser.replaceChildren();
    checks.forEach(check => {
      (check.group === 'service' ? service : browser).appendChild(renderCheck(check));
    });
  }

  function renderLastError() {
    const box = document.getElementById('diag-last-error');
    if (!box) return;
    box.replaceChildren();
    const error = state.lastError;
    if (!error) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const scope = error.scope ? ` · ${error.scope}` : '';
    box.appendChild(el('p', 'diag-last-error-title', 'Last error from this session' + scope));
    const codeText = error.code !== null && error.code !== undefined && error.code !== '' ? ` [code ${error.code}]` : '';
    box.appendChild(el('p', 'diag-last-error-msg', error.message + codeText));
    if (error.fixCode && FIXES[error.fixCode]) {
      const jump = el('a', 'diag-jump', 'Go to fix ' + error.fixCode);
      jump.href = '#' + fixElementId(error.fixCode);
      jump.addEventListener('click', event => {
        event.preventDefault();
        jumpToFix(error.fixCode);
      });
      box.appendChild(jump);
    }
  }

  function collectFixCodes(checks) {
    const codes = [];
    const add = code => {
      if (code && FIXES[code] && codes.indexOf(code) === -1) codes.push(code);
    };
    checks.forEach(check => {
      if ((check.state === 'fail' || check.state === 'warn') && check.code) add(check.code);
    });
    if (state.lastError && state.lastError.fixCode) add(state.lastError.fixCode);
    return codes;
  }

  function renderResults(checks) {
    renderChecks(checks);
    renderLastError();
    const summary = document.getElementById('diag-summary');
    const fixesSection = document.getElementById('diag-fixes-section');
    const fixes = document.getElementById('diag-fixes');
    if (!summary || !fixesSection || !fixes) return;
    const fails = checks.filter(check => check.state === 'fail');
    const warns = checks.filter(check => check.state === 'warn');
    const passed = checks.filter(check => check.state === 'pass').length;
    let tone = 'pass';
    if (fails.length) tone = 'fail';
    else if (warns.length || state.lastError) tone = 'warn';
    summary.className = 'diag-summary diag-summary-' + tone;
    if (fails.length) {
      const issues = `${fails.length} ${fails.length === 1 ? 'issue needs' : 'issues need'} attention`;
      const review = warns.length ? ` and ${warns.length} ${warns.length === 1 ? 'item needs' : 'items need'} review` : '';
      summary.textContent = `${issues}${review}. Apply the fixes below, then click Run again.`;
    } else if (warns.length) {
      summary.textContent = `${warns.length} ${warns.length === 1 ? 'item is' : 'items are'} worth reviewing. See the notes below; scanning may still work.`;
    } else if (state.lastError) {
      summary.textContent = `No issues found now (${passed} passing ${passed === 1 ? 'check' : 'checks'}), but the last action failed. Compare the error above with the fixes below.`;
    } else {
      summary.textContent = `No issues found — the local service and browser are ready (${passed} passing ${passed === 1 ? 'check' : 'checks'}). Click Connect / refresh scanners to start scanning.`;
    }
    const codes = collectFixCodes(checks);
    fixes.replaceChildren();
    codes.forEach(code => {
      const card = renderFix(code);
      if (card) fixes.appendChild(card);
    });
    fixesSection.hidden = codes.length === 0;
  }

  // --- Probes and checks -------------------------------------------------
  function request(url, mode) {
    const started = now();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS) : null;
    const options = { mode, cache: 'no-store', credentials: 'omit' };
    if (controller) options.signal = controller.signal;
    return fetch(url, options).then(response => {
      if (timer) clearTimeout(timer);
      return { ok: true, response, timedOut: false, ms: Math.round(now() - started) };
    }, error => {
      if (timer) clearTimeout(timer);
      return {
        ok: false,
        response: null,
        timedOut: !!(error && error.name === 'AbortError'),
        ms: Math.round(now() - started),
        error: error ? String(error.message || error) : 'Network error'
      };
    });
  }

  async function probeHttp() {
    const result = await request(SERVICE.http + '/api/server/version', 'cors');
    if (result.ok && result.response && result.response.ok) {
      try { result.data = await result.response.json(); } catch (error) { result.data = null; }
    }
    return result;
  }

  async function probeHttps() {
    return request(SERVICE.https + '/api/server/version', 'cors');
  }

  async function probeConfig() {
    return request(SERVICE.config + '/', 'no-cors');
  }

  async function readPermission(name) {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
      return { supported: false, state: 'unknown', name };
    }
    try {
      const status = await navigator.permissions.query({ name });
      return { supported: true, state: status.state, name };
    } catch (error) {
      // Unrecognised permission names (browsers without granular LNA, Safari)
      // throw a TypeError; treat them as "not exposed".
      return { supported: false, state: 'unknown', name };
    }
  }

  function readEnvironment() {
    const ua = navigator.userAgent || '';
    const protocol = window.location.protocol || '';
    const hostname = (window.location.hostname || '').toLowerCase();
    const localHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]' || hostname.endsWith('.localhost');
    const origin = protocol && hostname ? protocol + '//' + (window.location.host || hostname) : (window.location.origin || '');
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    let name = 'This browser';
    let version = '';
    let chromium = false;
    const edge = ua.match(/Edg\/(\d+)/);
    const opera = ua.match(/OPR\/(\d+)/);
    const chrome = ua.match(/Chrome\/(\d+)/);
    const firefox = ua.match(/Firefox\/(\d+)/);
    const safari = ua.match(/Version\/(\d+)[.\d]*.*Safari/);
    if (edge) { name = 'Edge'; version = edge[1]; chromium = true; }
    else if (opera) { name = 'Opera'; version = opera[1]; chromium = true; }
    else if (chrome) { name = 'Chrome'; version = chrome[1]; chromium = true; }
    else if (firefox) { name = 'Firefox'; version = firefox[1]; }
    else if (safari) { name = 'Safari'; version = safari[1]; }
    let os = 'an unknown OS';
    if (/Windows NT/i.test(ua)) os = 'Windows';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Mac OS X/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    const browserLabel = (name + (version ? ' ' + version : '')) + ' on ' + os;
    return {
      ua, protocol, hostname, origin, localHost, mobile, os,
      browser: { name, version, chromium, firefox },
      chromiumVersion: chromium && version ? Number(version) : 0,
      firefoxVersion: firefox ? Number(firefox[1]) : 0,
      browserLabel,
      secureContext: window.isSecureContext !== false
    };
  }

  function lnaLabel(env) {
    if (env.browser.chromium) {
      if (env.chromiumVersion >= 145) return '"Apps on device" (loopback-network)';
      if (env.chromiumVersion >= 142) return '"Local network access" (Chrome 142–144)';
      return 'loopback access';
    }
    if (env.browser.firefox) return 'local network access (Firefox 153+)';
    return 'loopback access';
  }

  function checkHttp(http) {
    const base = { id: 'http-api', group: 'service', label: 'HTTP API · 127.0.0.1:18622' };
    if (http.ok) {
      if (!http.response.ok) {
        return Object.assign(base, {
          state: 'fail', badge: 'Refused', code: 'SVC_AUTH',
          detail: `The service answered HTTP ${http.response.status} on port 18622. Token validation or an origin allow-list is configured on it.`
        });
      }
      const info = http.data;
      if (!info) {
        return Object.assign(base, { state: 'pass', badge: 'Reachable', detail: 'The service answered HTTP 200 on port 18622.' });
      }
      const cores = info.moduleVersions && Array.isArray(info.moduleVersions.core) ? info.moduleVersions.core.map(String) : [];
      const matched = cores.find(item => item.indexOf(SDK_VERSION + '.') === 0);
      const build = info.version ? `Service build ${info.version}` : 'Service answered';
      if (info.compatible === false) {
        return Object.assign(base, {
          state: 'fail', badge: 'Incompatible', code: 'SVC_VERSION_MISMATCH',
          detail: `${build}, core module ${cores.join(', ') || 'unknown'} — the service reports an incompatible module for SDK ${SDK_VERSION}.`
        });
      }
      if (cores.length && !matched) {
        return Object.assign(base, {
          state: 'warn', badge: 'Version mismatch', code: 'SVC_VERSION_MISMATCH',
          detail: `${build} · core module ${cores.join(', ')} — expected the ${SDK_VERSION}.x module that matches the demo SDK ${SDK_VERSION}.`
        });
      }
      if (!cores.length) {
        return Object.assign(base, { state: 'pass', badge: 'Reachable', detail: `${build}. The service did not report module versions.` });
      }
      return Object.assign(base, {
        state: 'pass', badge: 'Reachable',
        detail: `${build} · core module ${matched} matches the demo SDK ${SDK_VERSION}.`
      });
    }
    return Object.assign(base, {
      state: 'fail', badge: http.timedOut ? 'Timed out' : 'No answer', code: 'SVC_HTTP_DOWN',
      detail: http.timedOut
        ? `No answer within ${(PROBE_TIMEOUT_MS / 1000).toFixed(1)} s — the service is stopped, a proxy is swallowing 127.0.0.1, or a Local Network Access prompt is still waiting.`
        : 'Nothing answered on 127.0.0.1:18622. The service is not running, a proxy is intercepting loopback, or the browser blocked the request.'
    });
  }

  function checkHttps(https, http) {
    const base = { id: 'https-api', group: 'service', label: 'HTTPS API · 127.0.0.1:18623' };
    if (https.ok) {
      if (!https.response.ok) {
        return Object.assign(base, {
          state: 'fail', badge: 'Refused', code: 'SVC_HTTPS_DOWN',
          detail: `The HTTPS endpoint answered HTTP ${https.response.status} on port 18623.`
        });
      }
      return Object.assign(base, { state: 'pass', badge: 'Reachable', detail: 'HTTPS API answered and this browser accepted the service certificate.' });
    }
    if (http.ok) {
      return Object.assign(base, {
        state: 'fail', badge: 'Certificate?', code: 'HTTPS_CERT_UNTRUSTED',
        detail: 'HTTP 18622 answered, but HTTPS 18623 did not. The browser most likely rejects the service certificate, or port 18623 is disabled.'
      });
    }
    return Object.assign(base, {
      state: 'fail', badge: https.timedOut ? 'Timed out' : 'No answer', code: 'SVC_HTTPS_DOWN',
      detail: https.timedOut ? 'No answer within 2.5 s on 127.0.0.1:18623.' : 'Nothing answered on 127.0.0.1:18623.'
    });
  }

  function checkConfig(config) {
    const base = { id: 'setup-page', group: 'service', label: 'Setup page · 127.0.0.1:18625' };
    if (config.ok) {
      return Object.assign(base, {
        state: 'pass', badge: 'Reachable',
        detail: 'Setup page answered on 127.0.0.1:18625 (http://127.0.0.1:18625/). Open it to bind a LAN IP or change the service certificate.'
      });
    }
    return Object.assign(base, {
      state: 'fail', badge: config.timedOut ? 'Timed out' : 'No answer', code: 'SVC_CONFIG_DOWN',
      detail: config.timedOut ? 'No answer within 2.5 s on 127.0.0.1:18625.' : 'Nothing answered on 127.0.0.1:18625 — the service is stopped or the port is blocked.'
    });
  }

  function checkScanners() {
    const base = { id: 'scanners', group: 'service', label: 'Scanner enumeration' };
    if (state.scanners === null) {
      return Object.assign(base, {
        state: 'info', badge: 'Not checked',
        detail: 'Click Connect / refresh scanners to enumerate scanners; the count appears here.'
      });
    }
    if (state.scanners > 0) {
      return Object.assign(base, {
        state: 'pass', badge: `${state.scanners} found`,
        detail: `${state.scanners} scanner${state.scanners === 1 ? '' : 's'} reported by the service.`
      });
    }
    return Object.assign(base, {
      state: 'warn', badge: 'None found', code: 'NO_SCANNERS',
      detail: 'The service connected but reported no scanners. Install the scanner driver or a virtual scanner.'
    });
  }

  function checkOrigin(env) {
    const base = { id: 'page-origin', group: 'browser', label: 'Page origin & secure context' };
    if (env.secureContext && env.protocol === 'https:') {
      return Object.assign(base, { state: 'pass', badge: 'HTTPS', detail: `${env.origin} is a secure HTTPS page — browsers allow loopback requests from it.` });
    }
    if (env.secureContext && env.localHost) {
      return Object.assign(base, { state: 'pass', badge: 'Local origin', detail: `${env.origin} is a loopback origin; browsers treat localhost and 127.0.0.1 as secure even over HTTP.` });
    }
    if (!env.secureContext) {
      return Object.assign(base, {
        state: 'fail', badge: 'Insecure', code: 'INSECURE_ORIGIN',
        detail: `${env.origin || env.protocol} is not a secure context. Browsers block loopback requests from public HTTP pages and from file://.`
      });
    }
    return Object.assign(base, { state: 'pass', badge: 'Secure', detail: `${env.origin} is a secure context.` });
  }

  function checkLoopback(perm, env, probes) {
    const base = { id: 'lna-loopback', group: 'browser', label: 'Loopback access · Local Network Access' };
    const label = lnaLabel(env);
    const anyAnswered = probes.some(probe => probe.ok);
    if (perm.supported) {
      if (perm.state === 'granted') {
        return Object.assign(base, { state: 'pass', badge: 'Allowed', detail: `Local Network Access ${label} is allowed for this site, so pages can call 127.0.0.1.` });
      }
      if (perm.state === 'denied') {
        return Object.assign(base, {
          state: 'fail', badge: 'Blocked', code: 'LNA_LOOPBACK_DENIED',
          detail: `The browser blocks this site from calling 127.0.0.1 (${label} is denied), so requests never reach the local service.`
        });
      }
      if (env.localHost) {
        return Object.assign(base, {
          state: 'info', badge: 'Not needed',
          detail: 'This page is served from localhost / 127.0.0.1, so the browser does not gate its loopback requests behind Local Network Access.'
        });
      }
      if (!anyAnswered) {
        return Object.assign(base, {
          state: 'fail', badge: 'Not granted', code: 'LNA_LOOPBACK_DENIED',
          detail: `No loopback request completed while ${label} is still asking for permission. Re-run the checks and choose Allow when the browser asks.`
        });
      }
      return Object.assign(base, {
        state: 'info', badge: 'Asks on connect',
        detail: `This browser will ask for ${label} the first time the page connects to 127.0.0.1. Click Connect and choose Allow.`
      });
    }
    if (!anyAnswered && env.browser.chromium && env.chromiumVersion >= 142 && env.chromiumVersion <= 144) {
      return Object.assign(base, {
        state: 'warn', badge: 'Prompt hidden', code: 'LNA_LOOPBACK_DENIED',
        detail: `Chrome/Edge 142–144 asks for "Local network access" when the page first connects; JavaScript cannot read that state. If you dismissed the prompt, allow it from the site controls icon and re-run.`
      });
    }
    const hint = env.browser.firefox && env.firefoxVersion >= 153
      ? 'Firefox 153+ asks for local network access when a page connects to 127.0.0.1; allow it when prompted.'
      : 'This browser does not report the permission to JavaScript. Allow local network access if the browser prompts when you click Connect.';
    return Object.assign(base, { state: 'info', badge: 'Not exposed', detail: hint });
  }

  function checkLocal(perm, env) {
    const base = { id: 'lna-local', group: 'browser', label: 'Local network access · LAN IPs' };
    if (!perm.supported) {
      return Object.assign(base, { state: 'info', badge: 'Not exposed', detail: 'Not reported separately by this browser. Allow local network access if the browser prompts when calling a LAN IP.' });
    }
    if (perm.state === 'granted') {
      return Object.assign(base, { state: 'pass', badge: 'Allowed', detail: 'Local Network permission (local-network) is allowed. It is needed only for calls to private LAN IPs such as 192.168.x.x.' });
    }
    if (perm.state === 'denied') {
      return Object.assign(base, {
        state: 'warn', badge: 'Blocked', code: 'LNA_LOCAL_DENIED',
        detail: 'Calls to private LAN IPs such as 192.168.x.x are blocked for this site. Loopback scanning on 127.0.0.1 still works.'
      });
    }
    return Object.assign(base, {
      state: 'info', badge: 'Not requested',
      detail: 'Not requested yet. Only needed when a page calls a scanner service on a private LAN IP (LAN / Remote Scan); 127.0.0.1 does not need it.'
    });
  }

  function checkProxy(probes, loopback, env) {
    const base = { id: 'proxy-path', group: 'browser', label: 'Proxy & firewall path' };
    if (probes.some(probe => probe.ok)) {
      return Object.assign(base, { state: 'pass', badge: 'Direct', detail: 'Loopback requests reached the service directly — no proxy interception detected.' });
    }
    if (probes.some(probe => probe.timedOut)) {
      if (!env.localHost && loopback.supported && loopback.state === 'prompt') {
        return Object.assign(base, { state: 'info', badge: 'Waiting', detail: 'No request completed while Local Network Access is still waiting for permission. Choose Allow in the browser prompt, then click Run again.' });
      }
      return Object.assign(base, {
        state: 'fail', badge: 'Timed out', code: 'PROXY_LOOPBACK',
        detail: 'At least one request to 127.0.0.1 timed out. Timeouts instead of instant refusal usually mean a proxy, VPN or firewall is swallowing loopback traffic.'
      });
    }
    return Object.assign(base, { state: 'info', badge: 'Not evaluated', detail: 'Nothing answered on 127.0.0.1, so proxy interception could not be told apart from a stopped service.' });
  }

  function checkBrowser(env) {
    const base = { id: 'browser', group: 'browser', label: 'Browser & operating system' };
    if (env.mobile) {
      return Object.assign(base, {
        state: 'warn', badge: 'Mobile', code: 'MOBILE_UNSUPPORTED',
        detail: `${env.browserLabel} — this demo needs a desktop browser and the local service; phones cannot install it.`
      });
    }
    return Object.assign(base, { state: 'info', badge: 'Detected', detail: `${env.browserLabel}. Permissions and loopback probes were read in this browser.` });
  }

  function buildChecks(results) {
    const probes = [results.http, results.https, results.config];
    return [
      checkHttp(results.http),
      checkHttps(results.https, results.http),
      checkConfig(results.config),
      checkScanners(),
      checkOrigin(results.env),
      checkLoopback(results.loopback, results.env, probes),
      checkLocal(results.local, results.env),
      checkProxy(probes, results.loopback, results.env),
      checkBrowser(results.env)
    ];
  }

  function pendingChecks() {
    return CHECK_DEFS.map(def => Object.assign({}, def, { state: 'checking', badge: 'Checking…', detail: '' }));
  }

  function codeForError(message) {
    const text = String(message || '');
    if (/sdk could not load|could not load/i.test(text)) return 'SDK_CDN_FAILED';
    if (/certificate|\bcert\b|\bssl\b/i.test(text)) return 'HTTPS_CERT_UNTRUSTED';
    if (/permission|local network access|address space|blocked by cors/i.test(text)) return 'LNA_LOOPBACK_DENIED';
    if (/licen[cs]e|product key|productkey/i.test(text)) return 'LICENSE_INVALID';
    if (/maximum supported|connected to (the )?maximum|\b423\b/i.test(text)) return 'SCANNER_BUSY';
    if (/feeder|\badf\b|paper|duplex/i.test(text)) return 'ADF_PARAMS';
    if (/timed out|timeout/i.test(text)) return 'SVC_HTTP_DOWN';
    if (/service|not installed|unavailable|connection|network/i.test(text)) return 'SVC_HTTP_DOWN';
    return null;
  }

  // --- Public lifecycle --------------------------------------------------
  let ui = null;

  async function runChecks() {
    if (!ui || state.running) return;
    state.running = true;
    ui.runButton.disabled = true;
    ui.summary.className = 'diag-summary diag-summary-running';
    ui.summary.textContent = 'Checking the local service and browser permissions…';
    renderChecks(pendingChecks());
    const started = Date.now();
    const [http, https, config, loopback, local] = await Promise.all([
      probeHttp(), probeHttps(), probeConfig(),
      readPermission('loopback-network'), readPermission('local-network')
    ]);
    const results = { http, https, config, loopback, local, env: readEnvironment() };
    const checks = buildChecks(results);
    state.results = results;
    state.checks = checks;
    state.running = false;
    if (!ui) return;
    ui.runButton.disabled = false;
    renderResults(checks);
    const failed = checks.filter(check => check.state === 'fail').length;
    const warnings = checks.filter(check => check.state === 'warn').length;
    track('diagnostics_run', {
      result: failed ? 'fail' : warnings ? 'warn' : 'pass',
      failed,
      warnings,
      service: http.ok ? 'up' : 'down',
      duration_ms: Date.now() - started
    });
  }

  function openDrawer() {
    if (!ui || state.open) return;
    state.open = true;
    state.lastFocus = document.activeElement;
    ui.drawer.hidden = false;
    document.body.classList.add('diag-open');
    trigger.setAttribute('aria-expanded', 'true');
    const closeX = ui.panel.querySelector('.diag-close');
    if (closeX) closeX.focus();
    track('diagnostics_open', {});
    runChecks();
  }

  function closeDrawer() {
    if (!ui || !state.open) return;
    state.open = false;
    ui.drawer.hidden = true;
    document.body.classList.remove('diag-open');
    trigger.setAttribute('aria-expanded', 'false');
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus();
  }

  function record(kind, detail) {
    if (kind === 'connected') {
      const count = Number(detail && detail.scanners);
      state.scanners = Number.isFinite(count) ? count : 0;
      return;
    }
    if (kind === 'success') {
      if (state.lastError) {
        state.lastError = null;
        if (ui && state.open && !state.running && state.checks) renderResults(state.checks);
      }
      return;
    }
    if (kind === 'error') {
      const info = detail && typeof detail === 'object' ? detail : { message: detail };
      const message = String(info.message || info || 'Unknown error');
      state.lastError = {
        message,
        code: info.code !== undefined ? info.code : null,
        scope: info.scope || '',
        fixCode: codeForError(message),
        at: Date.now()
      };
      if (ui && state.open && !state.running) {
        if (state.checks) renderResults(state.checks);
        else renderLastError();
      }
    }
  }

  ui = buildDrawer();
  document.body.appendChild(ui.drawer);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', openDrawer);

  window.DwtDiagnostics = {
    open: openDrawer,
    close: closeDrawer,
    run: runChecks,
    record
  };
})();
