// scripts/daily-reset.js
//
// Führt den täglichen Mitternachts-Reset serverseitig aus – unabhängig davon,
// ob irgendjemand die Manager- oder Eltern-App öffnet. Wird stündlich per
// GitHub Actions (.github/workflows/daily-reset.yml) ausgeführt.
//
// Nutzt die Firebase Admin SDK mit einem Service-Account-Key. Die Admin SDK
// umgeht die Firestore-Sicherheitsregeln (das ist normal und sicher, solange
// der Key geheim bleibt) und funktioniert im kostenlosen Spark-Tier – es wird
// KEINE Cloud Function und KEIN Blaze-Tarif benötigt.
//
// Logik ist identisch zu checkMidnightReset() in manager-app.html, damit
// beide Wege (App-seitig beim Öffnen + hier automatisch) zum selben Ergebnis
// kommen und sich nicht widersprechen. Beide sind idempotent: Wer zuerst
// "lastReset" auf das heutige Datum setzt, macht die Arbeit – der jeweils
// andere Weg erkennt "schon erledigt" und tut nichts.
//
// WICHTIG: Der Kalender (kinder/{id}/tage/{datum}) wird hier bewusst NICHT
// angefasst – die dort gespeicherten Ankunfts-/Schlaf-/Abholzeiten und
// Notizen bleiben dauerhaft erhalten. Nur die "Live"-Felder auf dem
// kinder-Dokument selbst (status/arrivedAt/sleepAt/goneAt) werden geleert.

const admin = require('firebase-admin');

const keyJson = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!keyJson) {
  console.error('FIREBASE_SERVICE_ACCOUNT Secret fehlt (GitHub Actions Secret nicht gesetzt?).');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(keyJson)),
});

const db = admin.firestore();

// Datum als YYYY-MM-DD in der Zeitzone Europe/Berlin (berücksichtigt Sommer-/
// Winterzeit automatisch) – wichtig, weil der GitHub-Actions-Runner in UTC läuft.
function berlinDateStr(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(d); // en-CA-Format ist bereits YYYY-MM-DD
}

async function main() {
  const todayStr = berlinDateStr();
  const sRef = db.collection('settings').doc('daily');
  const snap = await sRef.get();
  const lastReset = snap.exists ? snap.data().lastReset : null;

  if (lastReset === todayStr) {
    console.log(`Für ${todayStr} bereits resettet (z.B. schon durch geöffnete App) – nichts zu tun.`);
    return;
  }

  // Alle Tage zwischen letztem Reset und heute nachholen (nicht nur "gestern"),
  // damit bei mehrtägiger Abwesenheit keine Fehltage verloren gehen.
  const today = new Date(todayStr + 'T00:00:00');
  const missedDays = [];
  if (lastReset) {
    const d = new Date(lastReset + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    let guard = 0; // Sicherheitsgrenze gegen Endlosschleife bei defektem/altem Datum
    while (d < today && guard < 31) {
      missedDays.push(new Date(d));
      d.setDate(d.getDate() + 1);
      guard++;
    }
  } else {
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    missedDays.push(yesterday);
  }
  const curMonth = today.getMonth();

  const kinderSnap = await db.collection('kinder').get();
  const batch = db.batch();

  kinderSnap.forEach(kd => {
    const data = kd.data();
    let present = Array.isArray(data.present) ? [...data.present] : [];
    let absent = Array.isArray(data.absent) ? [...data.absent] : [];
    let absObj = data.absences && typeof data.absences === 'object' ? { ...data.absences } : {};
    // Nur die Live-Statusfelder werden geleert – der Kalender (tage-Subcollection) bleibt unberührt.
    const upd = { status: 'abwesend', arrivedAt: '', sleepAt: '', goneAt: '' };

    // Monatswechsel: nur temporäre Arrays leeren – attendance & absences bleiben erhalten!
    if (lastReset) {
      const lrd = new Date(lastReset + 'T00:00:00');
      if (lrd.getMonth() !== curMonth) {
        present = [];
        absent = [];
        upd.present = present;
        upd.absent = absent;
      }
    }

    // Jeden verpassten Werktag (Mo-Fr) als abwesend nachtragen
    missedDays.forEach(day => {
      const wd = day.getDay();
      const dNum = day.getDate();
      if (wd >= 1 && wd <= 5 && !present.includes(dNum) && !absent.includes(dNum)) {
        absent = [...absent, dNum];
        upd.absent = absent;
        const abKey = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0');
        if (!Array.isArray(absObj[abKey])) absObj[abKey] = [];
        if (!absObj[abKey].includes(dNum)) {
          absObj[abKey] = [...absObj[abKey], dNum];
          upd.absences = absObj;
        }
      }
    });

    batch.update(kd.ref, upd);
  });

  batch.set(sRef, { lastReset: todayStr }, { merge: true });
  await batch.commit();
  console.log(`Reset für ${todayStr} durchgeführt: ${kinderSnap.size} Kinder aktualisiert, ${missedDays.length} nachgeholte(r) Tag(e).`);
}

main().catch(err => {
  console.error('Reset fehlgeschlagen:', err);
  process.exit(1);
});
