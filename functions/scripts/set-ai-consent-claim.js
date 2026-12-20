// Run locally from the functions/ directory after a responsible adult/controller
// has verified the applicable consent or adult self-consent record.
// Never run this from the browser or commit service-account credentials.
//
// Usage:
//   GOOGLE_APPLICATION_CREDENTIALS="/secure/path/service-account.json" node scripts/set-ai-consent-claim.js FIREBASE_AUTH_UID grant
//   GOOGLE_APPLICATION_CREDENTIALS="/secure/path/service-account.json" node scripts/set-ai-consent-claim.js FIREBASE_AUTH_UID revoke
const admin = require('firebase-admin');

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a protected service-account JSON path.');
  process.exit(1);
}

const uid = process.argv[2];
const action = process.argv[3];
if (!uid || !['grant', 'revoke'].includes(action)) {
  console.error('Usage: node scripts/set-ai-consent-claim.js FIREBASE_AUTH_UID grant|revoke');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });

(async () => {
  const user = await admin.auth().getUser(uid);
  const claims = { ...(user.customClaims || {}) };
  if (action === 'grant') {
    claims.aiConsentVerified = true;
  } else {
    delete claims.aiConsentVerified;
  }
  await admin.auth().setCustomUserClaims(uid, claims);
  console.log(action === 'grant'
    ? 'Granted aiConsentVerified=true. Ask the user to sign out and sign back in.'
    : 'Revoked aiConsentVerified. The user's next refreshed token will no longer allow AI chat.');
  process.exit(0);
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
