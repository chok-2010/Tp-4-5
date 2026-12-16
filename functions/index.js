const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();
const REGION = 'asia-southeast1';

const ALLOWED_ACTIONS = new Set([
  'view_admin_dashboard',
  'view_member_directory',
  'view_support_case_queue',
  'view_support_case_detail',
  'update_support_case_status',
  'export_consent_based_support_cases',
  'export_guardian_consented_cases'
]);

exports.auditAdminAction = functions.region(REGION).https.onCall(async (data, context) => {
  if (!context.auth || context.auth.token.admin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล');
  }
  const action = String(data && data.action || '').slice(0, 60);
  const targetId = String(data && data.targetId || '').slice(0, 120);
  if (!ALLOWED_ACTIONS.has(action)) {
    throw new functions.https.HttpsError('invalid-argument', 'ไม่อนุญาตการดำเนินการนี้');
  }
  await db.collection('adminAuditLogs').add({
    actorUid: context.auth.uid,
    actorEmail: context.auth.token.email || null,
    action,
    targetId: targetId || null,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  return { ok: true };
});
