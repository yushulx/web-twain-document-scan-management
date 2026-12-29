const scannersEl = document.getElementById('scanners');
const statusEl = document.getElementById('status');
const pagesEl = document.getElementById('pages');

document.getElementById('listBtn').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/scanners');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    scannersEl.innerHTML = '';
    data.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.device;
      opt.textContent = d.name;
      scannersEl.add(opt);
    });
    statusEl.textContent = `Found ${data.length} scanner(s).`;
  } catch (err) {
    statusEl.textContent = err.message;
  }
});

document.getElementById('scanBtn').addEventListener('click', async () => {
  try {
    if (!scannersEl.value) throw new Error('Select a scanner first.');
    const res = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: scannersEl.value }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    pagesEl.innerHTML = '';
    data.pagesBase64.forEach((b64, i) => {
      const img = document.createElement('img');
      img.src = `data:image/jpeg;base64,${b64}`;
      img.alt = `Scanned page ${i + 1}`;
      img.style.maxWidth = '320px';
      pagesEl.appendChild(img);
    });
    statusEl.textContent = `Received ${data.count} page(s) via hardened proxy.`;
  } catch (err) {
    statusEl.textContent = err.message;
  }
});
