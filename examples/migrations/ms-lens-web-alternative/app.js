const fileInput = document.getElementById('cameraInput');
const preview = document.getElementById('preview');
const statusEl = document.getElementById('status');

fileInput.addEventListener('change', () => {
  preview.innerHTML = '';
  const files = Array.from(fileInput.files || []);
  files.forEach((file) => {
    if (file.type.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      img.style.maxWidth = '320px';
      preview.appendChild(img);
    } else {
      const p = document.createElement('p');
      p.textContent = `Selected document: ${file.name} (${file.size} bytes)`;
      preview.appendChild(p);
    }
  });
  statusEl.textContent = `Loaded ${files.length} local file(s). 0 bytes uploaded.`;
});
