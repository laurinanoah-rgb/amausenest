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
