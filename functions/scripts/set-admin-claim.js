// Run only in a trusted local terminal. Never run in the browser or GitHub Pages.
// Usage: GOOGLE_APPLICATION_CREDENTIALS="/secure/path/service-account.json" node scripts/set-admin-claim.js FIREBASE_AUTH_UID
const admin = require('firebase-admin');
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a protected service-account JSON path.');
  process.exit(1);
}
const uid = process.argv[2];
if (!uid) {
  console.error('Usage: node scripts/set-admin-claim.js FIREBASE_AUTH_UID');
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.applicationDefault() });
(async () => {
  const user = await admin.auth().getUser(uid);
  await admin.auth().setCustomUserClaims(uid, { ...(user.customClaims || {}), admin: true });
  console.log(`Granted admin=true to UID ${uid}. Sign out/in again to refresh the ID token.`);
  process.exit(0);
})().catch(err => { console.error(err.message); process.exit(1); });
