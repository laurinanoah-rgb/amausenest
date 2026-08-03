// ── Gemeinsame Utility-Funktionen für Mäusenest ─────────────
// Wird von eltern-app.html und manager-app.html per <script> eingebunden,
// um doppelte Definitionen zu vermeiden (siehe Phase-1-Analysebericht,
// Priorität 2: Code-Duplikation).

// Escaped Text für sicheres Einfügen in innerHTML (XSS-Schutz).
function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// Komprimiert Bilder client-seitig (max. Kantenlänge + JPEG-Qualität), bevor sie
// als Base64 in Firestore gespeichert werden. Handyfotos sind oft mehrere MB groß
// und würden sonst am Größenlimit scheitern (siehe Phase-2, Performance: Bilder
// optimieren). Nicht-Bild-Dateien (PDF, Word, ...) werden unverändert zurückgegeben.
function compressImageIfNeeded(file, maxDim = 1600, quality = 0.75) {
  return new Promise((resolve) => {
    if (!file.type || !file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      resolve(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) { resolve(file); return; }
          resolve(new File([blob], file.name, { type: 'image/jpeg' }));
        }, 'image/jpeg', quality);
      };
      img.onerror = () => resolve(file);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}
