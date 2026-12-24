/*
 * Standalone Admin Portal Controller for Jai-Oon (admin.html)
 * Completely decoupled from index.html; syncs live via Firebase Firestore (siteConfig/public,
 * users, supportCases, adminAuditLogs) and shared-origin localStorage.
 */
const STORAGE_KEYS = window.JAIOON_STORAGE_KEYS;
const DEFAULT_CONFIG = window.JAIOON_DEFAULT_CONFIG;
const FIREBASE_CFG = window.JAIOON_FIREBASE_CONFIG || {};
const CLOUD_CONFIGURED = Boolean(
  FIREBASE_CFG.apiKey &&
  FIREBASE_CFG.projectId &&
  FIREBASE_CFG.appId &&
  !String(FIREBASE_CFG.apiKey).includes('PASTE_')
);

const _memStore = {};
function safeGetStorage(key) {
  try { return window.localStorage.getItem(key); }
  catch (e) { return Object.prototype.hasOwnProperty.call(_memStore, key) ? _memStore[key] : null; }
}
function safeSetStorage(key, val) {
  _memStore[key] = String(val);
  try { window.localStorage.setItem(key, String(val)); } catch (e) {}
}

let firebaseApp = null;
let firebaseAuth = null;
let firestore = null;
let adminSessionReady = false;
let siteConfig = loadConfig();
let adminMembersCache = [];
let adminCasesCache = [];
let publishConfigTimer = null;
let unsubscribeSiteConfig = null;
let cloudStatusText = '';
let lastSyncText = '';
let toastTimer = null;

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function getBangkokDateKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = {};
    parts.forEach(p => { values[p.type] = p.value; });
    return `${values.year}-${values.month}-${values.day}`;
  } catch (e) {
    return new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  }
}

function formatCareDate(value) {
  try {
    const d = value?.toDate ? value.toDate() : value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? 'ไม่ระบุวันที่' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  } catch (_) { return 'ไม่ระบุวันที่'; }
}

function statusLabel(status) {
  return ({ new: 'รับเรื่องแล้ว', reviewing: 'กำลังตรวจสอบ', referred: 'ประสานต่อ', closed: 'ปิดเคส' })[status] || 'รับเรื่องแล้ว';
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2900);
}

function openModal(id) {
  document.getElementById(id)?.classList.add('open');
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

function backdropClose(e, id) {
  if (e.target.id === id) closeModal(id);
}

function setAdminTheme(theme) {
  const valid = ['light', 'warm', 'dark'].includes(theme) ? theme : 'warm';
  document.documentElement.setAttribute('data-theme', valid);
  safeSetStorage(STORAGE_KEYS.THEME, valid);
  document.querySelectorAll('[data-theme-btn]').forEach(b => {
    b.classList.toggle('active', b.dataset.themeBtn === valid);
  });
}

function loadConfig() {
  try {
    const saved = JSON.parse(safeGetStorage(STORAGE_KEYS.CONFIG));
    if (saved) return window.jaioonMergeConfig(saved);
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

function setSyncStatus(text, isOk = false) {
  lastSyncText = text;
  const el = document.getElementById('admSyncStatusText');
  if (el) el.textContent = text;
  const chip = document.getElementById('adminCloudChip');
  const chipText = document.getElementById('adminCloudChipText');
  if (chipText) chipText.textContent = isOk ? 'ซิงก์เรียลไทม์แล้ว' : (CLOUD_CONFIGURED ? 'กำลังเชื่อม Firebase' : 'Offline mode');
  if (chip) chip.classList.toggle('ok', isOk);
}

function saveConfig() {
  safeSetStorage(STORAGE_KEYS.CONFIG, JSON.stringify(window.jaioonPublicConfigPayload(siteConfig)));
  schedulePublishSiteConfig();
}

function schedulePublishSiteConfig() {
  if (!adminSessionReady || !firestore || !firebaseAuth?.currentUser) return;
  clearTimeout(publishConfigTimer);
  setSyncStatus('กำลังบันทึกและเผยแพร่ไปยังหน้าเว็บหลัก…', false);
  publishConfigTimer = setTimeout(() => { publishSiteConfig(false); }, 450);
}

async function publishSiteConfig(manual = false) {
  try {
    await requireAdminClaim();
    const config = window.jaioonPublicConfigPayload(siteConfig);
    if (JSON.stringify(config).length > 900000) {
      showToast('การตั้งค่าหรือรูปภาพมีขนาดใหญ่เกินไป จึงเผยแพร่ไม่ได้ — ลดขนาดหรือจำนวนรูป');
      setSyncStatus('เผยแพร่ไม่สำเร็จ: ข้อมูลมีขนาดเกิน 900 KB', false);
      return;
    }
    await firestore.collection('siteConfig').doc('public').set({
      config,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: firebaseAuth.currentUser.uid
    });
    const nowStr = new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setSyncStatus(`เผยแพร่ขึ้น Firestore (siteConfig/public) สำเร็จเมื่อ ${nowStr} น. — หน้าเว็บหลักที่เปิดอยู่จะอัปเดตทันที`, true);
    if (manual) showToast('เผยแพร่การตั้งค่าไปยังหน้าเว็บหลักแล้ว');
  } catch (error) {
    console.error('Publish site config:', error);
    setSyncStatus(`เผยแพร่ไม่สำเร็จ: ${error?.message || 'ตรวจ Firestore Rules'}`, false);
    showToast('เผยแพร่ขึ้น Firebase ไม่สำเร็จ — ตรวจสิทธิ์และ Firestore Rules');
  }
}

function subscribeCloudSiteConfig() {
  if (typeof unsubscribeSiteConfig === 'function') {
    unsubscribeSiteConfig();
    unsubscribeSiteConfig = null;
  }
  if (!firestore) return;
  unsubscribeSiteConfig = firestore.collection('siteConfig').doc('public').onSnapshot(snap => {
    if (!snap.exists) {
      setSyncStatus('ยังไม่มีเอกสาร siteConfig/public บน Firestore — กด "เผยแพร่การตั้งค่าไปยังหน้าเว็บหลักทันที" เพื่อสร้าง', false);
      return;
    }
    const cloud = snap.data()?.config;
    if (!cloud || typeof cloud !== 'object' || Array.isArray(cloud)) return;
    siteConfig = window.jaioonMergeConfig(cloud);
    safeSetStorage(STORAGE_KEYS.CONFIG, JSON.stringify(window.jaioonPublicConfigPayload(siteConfig)));
    populateAdminForm();
    const updatedAt = snap.data()?.updatedAt;
    const when = updatedAt ? formatCareDate(updatedAt) : 'ล่าสุด';
    setSyncStatus(`เชื่อมต่อเรียลไทม์กับ Firestore (siteConfig/public) แล้ว · อัปเดตล่าสุด: ${when}`, true);
  }, err => {
    console.error('Admin siteConfig snapshot:', err);
    setSyncStatus('รับอัปเดตแบบเรียลไทม์ไม่สำเร็จ — ตรวจการเชื่อมต่อ', false);
  });
}

function getAdminLockState() {
  try { return JSON.parse(safeGetStorage(STORAGE_KEYS.ADMIN_LOCK)) || { fails: 0, until: 0 }; }
  catch (e) { return { fails: 0, until: 0 }; }
}
function saveAdminLockState(st) { safeSetStorage(STORAGE_KEYS.ADMIN_LOCK, JSON.stringify(st)); }

function updateAdminLockNotice() {
  const st = getAdminLockState();
  const notice = document.getElementById('adminLockNotice');
  const btn = document.getElementById('adminLoginSubmitBtn');
  const now = Date.now();
  if (st.until > now) {
    const sec = Math.ceil((st.until - now) / 1000);
    if (notice) { notice.style.display = 'block'; notice.textContent = `กรอกผิดหลายครั้ง กรุณารอ ${sec} วินาทีแล้วลองใหม่อีกครั้ง`; }
    if (btn) { btn.disabled = true; btn.style.opacity = '0.55'; }
    return true;
  }
  if (notice) notice.style.display = 'none';
  if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
  return false;
}

function hasAdminClaim(tokenResult = null) {
  return Boolean(tokenResult && tokenResult.claims && tokenResult.claims.admin === true);
}

async function requireAdminClaim() {
  if (!firebaseAuth?.currentUser || !firestore) throw new Error('กรุณาเข้าสู่ระบบผู้ดูแลก่อน');
  const token = await firebaseAuth.currentUser.getIdTokenResult(true);
  if (!hasAdminClaim(token)) throw new Error('บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล');
  adminSessionReady = true;
  return firebaseAuth.currentUser;
}

async function writeAdminAudit(action, targetId = '') {
  await requireAdminClaim();
  const allowedActions = new Set([
    'view_admin_dashboard',
    'view_member_directory',
    'view_support_case_queue',
    'view_support_case_detail',
    'update_support_case_status',
    'export_consent_based_support_cases',
    'export_guardian_consented_cases'
  ]);
  const safeAction = String(action).slice(0, 60);
  if (!allowedActions.has(safeAction)) throw new Error('ไม่อนุญาตการบันทึกการดำเนินการนี้');
  await firestore.collection('adminAuditLogs').add({
    actorUid: firebaseAuth.currentUser.uid,
    actorEmail: firebaseAuth.currentUser.email || null,
    action: safeAction,
    targetId: String(targetId).slice(0, 120) || null,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}

function showAdminAuthScreen(wrongRoleUser = null) {
  adminSessionReady = false;
  if (typeof unsubscribeSiteConfig === 'function') {
    unsubscribeSiteConfig();
    unsubscribeSiteConfig = null;
  }
  const authScreen = document.getElementById('adminAuthScreen');
  const workspace = document.getElementById('adminWorkspace');
  const wrongRole = document.getElementById('adminWrongRoleNotice');
  const wrongRoleText = document.getElementById('adminWrongRoleText');
  if (authScreen) authScreen.style.display = 'flex';
  if (workspace) workspace.style.display = 'none';
  if (wrongRole) {
    if (wrongRoleUser) {
      wrongRole.style.display = 'grid';
      if (wrongRoleText) {
        wrongRoleText.textContent = `บัญชีปัจจุบัน (${wrongRoleUser.email || wrongRoleUser.uid}) ไม่มีสิทธิ์ admin: true — กรุณาออกจากบัญชีทั่วไปแล้วเข้าสู่ระบบด้วยบัญชีผู้ดูแล`;
      }
    } else {
      wrongRole.style.display = 'none';
    }
  }
  updateAdminLockNotice();
}

function unlockAdminWorkspace(user) {
  adminSessionReady = true;
  const authScreen = document.getElementById('adminAuthScreen');
  const workspace = document.getElementById('adminWorkspace');
  const wrongRole = document.getElementById('adminWrongRoleNotice');
  const badge = document.getElementById('adminUserBadge');
  if (authScreen) authScreen.style.display = 'none';
  if (workspace) workspace.style.display = 'block';
  if (wrongRole) wrongRole.style.display = 'none';
  if (badge) badge.textContent = user.email || user.uid;
  populateAdminForm();
  switchAdminTab('dashboard');
  subscribeCloudSiteConfig();
  loadAdminOverview();
}

async function verifyAdminPin() {
  if (updateAdminLockNotice()) return;
  const rawUser = (document.getElementById('adminUserInput')?.value || '').trim().toLowerCase();
  const pass = document.getElementById('adminPinInput')?.value || '';
  if (!CLOUD_CONFIGURED || !firebaseAuth || !firestore) {
    return showToast('ต้องตั้งค่า Firebase Authentication และ Firestore ใน firebase-config.js ก่อน');
  }
  const validUser = /^[a-z0-9._-]{3,24}$/.test(rawUser) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawUser);
  if (!validUser || !pass) {
    return showToast('กรุณากรอกชื่อผู้ใช้/อีเมลแอดมิน และรหัสผ่านให้ครบถ้วน');
  }
  const submit = document.getElementById('adminLoginSubmitBtn');
  if (submit) { submit.disabled = true; submit.textContent = 'กำลังตรวจสิทธิ์…'; }
  try {
    const email = window.jaioonUsernameToAuthEmail(rawUser);
    const credential = await firebaseAuth.signInWithEmailAndPassword(email, pass);
    const token = await credential.user.getIdTokenResult(true);
    if (!hasAdminClaim(token)) {
      await firebaseAuth.signOut();
      throw new Error('บัญชีนี้ยังไม่ได้รับสิทธิ์ผู้ดูแล (admin: true) จาก Firebase');
    }
    saveAdminLockState({ fails: 0, until: 0 });
    const pinEl = document.getElementById('adminPinInput');
    if (pinEl) pinEl.value = '';
    showToast('เข้าสู่ระบบผู้ดูแลสำเร็จ');
  } catch (error) {
    const st = getAdminLockState();
    st.fails = (st.fails || 0) + 1;
    if (st.fails >= 5) { st.until = Date.now() + 30000; st.fails = 0; }
    saveAdminLockState(st);
    updateAdminLockNotice();
    const errCode = error?.code || '';
    const friendlyMsg = (errCode === 'auth/invalid-credential' || errCode === 'auth/user-not-found' || errCode === 'auth/wrong-password' || errCode === 'auth/invalid-email')
      ? 'ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง'
      : errCode === 'auth/too-many-requests'
        ? 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่'
        : (error?.message || 'ไม่สามารถยืนยันสิทธิ์ผู้ดูแลได้');
    showToast(friendlyMsg);
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = 'เข้าสู่ระบบผู้ดูแล'; }
  }
}

async function logoutAdmin() {
  if (typeof unsubscribeSiteConfig === 'function') {
    unsubscribeSiteConfig();
    unsubscribeSiteConfig = null;
  }
  adminMembersCache = [];
  adminCasesCache = [];
  adminSessionReady = false;
  if (firebaseAuth?.currentUser) {
    try { await firebaseAuth.signOut(); }
    catch (error) { return showToast('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง'); }
  }
  showAdminAuthScreen(null);
  showToast('ออกจากระบบผู้ดูแลแล้ว');
}

function initAdminFirebase() {
  if (!CLOUD_CONFIGURED) {
    cloudStatusText = 'ยังไม่ได้ตั้งค่า Firebase Web Config';
    showAdminAuthScreen(null);
    return;
  }
  if (!window.firebase?.initializeApp) {
    cloudStatusText = 'โหลด Firebase SDK ไม่สำเร็จ';
    showAdminAuthScreen(null);
    return;
  }
  try {
    firebaseApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CFG);
    firebaseAuth = firebase.auth(firebaseApp);
    firestore = firebase.firestore(firebaseApp);
    cloudStatusText = 'เชื่อมต่อ Firebase แล้ว';
    firebaseAuth.onAuthStateChanged(async user => {
      if (!user) {
        showAdminAuthScreen(null);
        return;
      }
      try {
        const token = await user.getIdTokenResult(true);
        if (hasAdminClaim(token)) {
          unlockAdminWorkspace(user);
        } else {
          showAdminAuthScreen(user);
        }
      } catch (err) {
        console.error('Admin claim check:', err);
        showAdminAuthScreen(user);
      }
    });
  } catch (error) {
    console.error('Admin Firebase init:', error);
    cloudStatusText = 'เชื่อม Firebase ไม่สำเร็จ';
    showAdminAuthScreen(null);
  }
}

async function loadAdminOverview() {
  try {
    await requireAdminClaim();
    await writeAdminAudit('view_admin_dashboard');
    const [usersSnap, casesSnap] = await Promise.all([
      firestore.collection('users').limit(1000).get(),
      firestore.collection('supportCases').where('shareWithCareTeam', '==', true).limit(1000).get().catch(() => null)
    ]);
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = String(value); };
    set('admStatMembers', usersSnap.size);
    set('admStatCases', casesSnap ? casesSnap.size : 'ดูในหมวดคำขอ');
    const cloudText = `Firebase เชื่อมต่อแล้ว · สมาชิก ${usersSnap.size} บัญชี${casesSnap ? ` · คำขอที่แชร์ ${casesSnap.size} เคส` : ''}`;
    cloudStatusText = cloudText;
    set('admDashboardCloud', cloudText);
    set('admSecurityCloudStatus', cloudText);
  } catch (error) {
    console.error('Admin overview:', error);
    const el = document.getElementById('admDashboardCloud');
    if (el) el.textContent = error.message || 'โหลดภาพรวมไม่ได้';
  }
}

async function loadAdminMembers() {
  const list = document.getElementById('adminMembersList');
  const status = document.getElementById('adminMembersStatus');
  if (!list) return;
  list.innerHTML = '';
  try {
    await writeAdminAudit('view_member_directory');
    const snap = await firestore.collection('users').orderBy('createdAt', 'desc').limit(300).get();
    adminMembersCache = snap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
    if (status) status.textContent = `สมาชิก ${snap.size} บัญชี · แสดงได้สูงสุด 300 รายการต่อครั้ง`;
    filterAdminMembers();
  } catch (error) {
    if (status) status.textContent = error.message || 'ไม่สามารถโหลดรายชื่อสมาชิกได้';
  }
}

function filterAdminMembers() {
  const list = document.getElementById('adminMembersList');
  const q = String(document.getElementById('adminMemberSearch')?.value || '').trim().toLowerCase();
  if (!list) return;
  const filtered = adminMembersCache.filter(m => `${m.name || ''} ${m.username || ''}`.toLowerCase().includes(q));
  list.innerHTML = filtered.length
    ? filtered.map(m => `<div class="admin-record-item"><div class="admin-record-main"><strong>${escapeHtml(m.name || 'ไม่ระบุชื่อ')}</strong><small>@${escapeHtml(m.username || 'unknown')} · สมัคร ${escapeHtml(formatCareDate(m.createdAt))}</small></div><span class="case-status">สมาชิก</span></div>`).join('')
    : '<p class="section-desc">ไม่พบสมาชิกที่ตรงกับคำค้น</p>';
}

async function loadAdminCases() {
  const list = document.getElementById('adminCasesList');
  const status = document.getElementById('adminCasesStatus');
  if (!list) return;
  list.innerHTML = '';
  if (status) status.textContent = 'กำลังโหลดคำขอที่ผู้ใช้ยินยอมแชร์…';
  try {
    await writeAdminAudit('view_support_case_queue');
    const snap = await firestore.collection('supportCases').where('shareWithCareTeam', '==', true)
      .orderBy('createdAt', 'desc').limit(1000).get();
    adminCasesCache = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    if (status) status.textContent = `คำขอที่แชร์กับทีม ${adminCasesCache.length} เคส · สูงสุด 1,000 รายการต่อครั้ง`;
    filterAdminCases();
  } catch (error) {
    if (status) status.textContent = error.message || 'ไม่สามารถโหลดคำขอได้ กรุณาตรวจสิทธิ์และ Firestore Rules';
  }
}

function filterAdminCases() {
  const list = document.getElementById('adminCasesList');
  const filter = document.getElementById('adminCaseFilter')?.value || 'all';
  if (!list) return;
  const rows = adminCasesCache.filter(c => filter === 'all' || c.status === filter);
  list.innerHTML = rows.length
    ? rows.map(c => `<div class="admin-record-item"><div class="admin-record-main"><strong>${escapeHtml(c.caseNumber || c.id)} · ${escapeHtml(c.summary || c.category || 'คำขอ')}</strong><small>${escapeHtml(c.ownerName || 'สมาชิก')} · ${escapeHtml(c.category || '')} · ${escapeHtml(formatCareDate(c.createdAt))}</small></div><span class="case-status ${escapeHtml(c.status || 'new')}">${escapeHtml(statusLabel(c.status))}</span><button type="button" class="btn btn-soft btn-sm" onclick="openAdminCase('${escapeHtml(c.id)}')">เปิดเคส</button></div>`).join('')
    : '<p class="section-desc">ไม่มีคำขอในสถานะนี้</p>';
}

async function openAdminCase(caseId) {
  try {
    await writeAdminAudit('view_support_case_detail', caseId);
    const snap = await firestore.collection('supportCases').doc(caseId).get();
    if (!snap.exists) return showToast('ไม่พบคำขอนี้');
    const d = snap.data();
    if (d.shareWithCareTeam !== true) return showToast('คำขอนี้ไม่ได้รับอนุญาตให้แชร์กับทีม');
    window.activeAdminCaseId = caseId;
    document.getElementById('adminCaseTitle').textContent = `รายละเอียด ${d.caseNumber || caseId}`;
    document.getElementById('adminCaseMeta').innerHTML = [
      ['ชื่อที่ใช้ในเว็บ', d.ownerName || 'ไม่ระบุ'], ['ชื่อผู้ใช้', d.ownerUsername || 'ไม่ระบุ'],
      ['หมวด', d.category || 'อื่น ๆ'], ['วันที่ส่ง', formatCareDate(d.createdAt)],
      ['ขอให้คุยเรื่องผู้ปกครอง', d.consentDiscussGuardian ? 'ยินยอมให้ติดต่อกลับเพื่อพูดคุย' : 'ไม่ได้เลือก'],
      ['อนุญาตให้แชร์กับผู้ปกครอง', d.consentShareWithGuardian ? 'ยินยอมเฉพาะเคสนี้' : 'ไม่อนุญาต'],
      ['เลขที่เคส', d.caseNumber || caseId]
    ].map(([k, v]) => `<div class="detail-box"><small>${escapeHtml(k)}</small><br><strong>${escapeHtml(v)}</strong></div>`).join('');
    document.getElementById('adminCaseMessage').textContent = `${d.summary || ''}\n\n${d.message || ''}`;
    document.getElementById('adminCaseStatusSelect').value = d.status || 'new';
    openModal('adminCaseModal');
  } catch (error) {
    showToast(error.message || 'ไม่สามารถเปิดรายละเอียดเคสได้');
  }
}

async function saveAdminCaseStatus() {
  const id = window.activeAdminCaseId;
  if (!id) return;
  const status = document.getElementById('adminCaseStatusSelect')?.value;
  if (!['new', 'reviewing', 'referred', 'closed'].includes(status)) return showToast('สถานะไม่ถูกต้อง');
  try {
    await requireAdminClaim();
    await writeAdminAudit('update_support_case_status', id);
    await firestore.collection('supportCases').doc(id).update({
      status,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    closeModal('adminCaseModal');
    showToast('บันทึกสถานะคำขอแล้ว');
    await loadAdminCases();
  } catch (error) {
    showToast(error.message || 'บันทึกสถานะไม่สำเร็จ');
  }
}

async function exportCareCasesExcel() {
  if (!window.XLSX) return showToast('โหลดเครื่องมือ Excel ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ');
  try {
    await writeAdminAudit('export_consent_based_support_cases');
    const fresh = await firestore.collection('supportCases').where('shareWithCareTeam', '==', true)
      .orderBy('createdAt', 'desc').limit(1000).get();
    const permitted = fresh.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(c => c.shareWithCareTeam === true);
    if (!permitted.length) return showToast('ไม่มีคำขอที่ได้รับอนุญาตให้ส่งออก');
    const rows = permitted.map(c => ({
      'เลขที่เคส': c.caseNumber || c.id,
      'ชื่อที่ใช้ในเว็บ': c.ownerName || '',
      'ชื่อผู้ใช้': c.ownerUsername || '',
      'หมวด': c.category || '',
      'สรุป': c.summary || '',
      'รายละเอียดที่ยินยอมแชร์': c.message || '',
      'วันที่ส่ง': formatCareDate(c.createdAt),
      'สถานะ': statusLabel(c.status),
      'ยินยอมให้ทีมติดต่อกลับเพื่อพูดคุยเรื่องผู้ปกครอง': c.consentDiscussGuardian ? 'ยินยอม' : 'ไม่ได้เลือก',
      'ยินยอมให้แชร์เคสนี้กับผู้ปกครอง': c.consentShareWithGuardian ? 'ยินยอม' : 'ไม่ยินยอม'
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 22 }, { wch: 34 }, { wch: 70 }, { wch: 22 }, { wch: 18 }, { wch: 42 }, { wch: 34 }];
    XLSX.utils.book_append_sheet(wb, ws, 'คำขอที่ยินยอมแชร์');
    XLSX.writeFile(wb, `Jai-Oon_Care-Cases_${getBangkokDateKey()}.xlsx`);
    showToast('ส่งออกเฉพาะคำขอที่ยินยอมแชร์แล้ว');
  } catch (error) {
    showToast(error.message || 'ส่งออก Excel ไม่สำเร็จ');
  }
}

async function exportGuardianCasesExcel() {
  if (!window.XLSX) return showToast('โหลดเครื่องมือ Excel ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ');
  if (!confirm('ไฟล์นี้มีข้อมูลส่วนตัวของสมาชิก จะส่งออกเฉพาะเคสที่ผู้ใช้ยินยอมให้แชร์กับผู้ปกครองโดยชัดแจ้งเท่านั้น และต้องตรวจความเหมาะสมก่อนส่งต่อ ยืนยันหรือไม่?')) return;
  try {
    await writeAdminAudit('export_guardian_consented_cases');
    const fresh = await firestore.collection('supportCases').where('shareWithCareTeam', '==', true)
      .where('consentShareWithGuardian', '==', true).orderBy('createdAt', 'desc').limit(1000).get();
    const permitted = fresh.docs.map(doc => ({ id: doc.id, ...doc.data() }))
      .filter(c => c.shareWithCareTeam === true && c.consentShareWithGuardian === true);
    if (!permitted.length) return showToast('ไม่มีเคสที่ผู้ใช้ยินยอมให้แชร์กับผู้ปกครอง');
    const rows = permitted.map(c => ({
      'เลขที่เคส': c.caseNumber || c.id,
      'ชื่อที่ใช้ในเว็บ': c.ownerName || '',
      'ชื่อผู้ใช้': c.ownerUsername || '',
      'หมวด': c.category || '',
      'สรุป': c.summary || '',
      'รายละเอียดที่ผู้ใช้ยินยอมให้แชร์': c.message || '',
      'วันที่ส่ง': formatCareDate(c.createdAt),
      'สถานะ': statusLabel(c.status)
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 22 }, { wch: 34 }, { wch: 70 }, { wch: 22 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'อนุญาตให้ปรึกษาผู้ปกครอง');
    XLSX.writeFile(wb, `Jai-Oon_Guardian-Consented_${getBangkokDateKey()}.xlsx`);
    showToast('ส่งออกเฉพาะเคสที่ยินยอมให้แชร์กับผู้ปกครองแล้ว');
  } catch (error) {
    showToast(error.message || 'ส่งออก Excel ไม่สำเร็จ');
  }
}

const ADMIN_TAB_META = {
  dashboard: ['แดชบอร์ด', 'สถานะระบบและภาพรวมสิ่งที่จัดการได้'],
  appearance: ['หน้าตาและธีม', 'ปรับชื่อ สี รูปแบบการ์ด และภาพประกอบของเว็บไซต์'],
  layout: ['จัดการหน้าแรก', 'ควบคุมประกาศและส่วนที่แสดงบนหน้าแรก'],
  content: ['บทความและคำคม', 'จัดการบทความดูแลใจและข้อความกำลังใจที่แสดงบนเว็บไซต์'],
  games: ['เกมและการ์ด', 'จัดการกิจกรรม เกม และการ์ดเพิ่มเติม'],
  ai: ['ผู้ช่วย AI', 'ตั้งค่าบุคลิกและเชื่อมต่อ AI Backend ที่โรงเรียนอนุมัติ'],
  data: ['ข้อมูลและสำรอง', 'ส่งออกหรือนำเข้าการตั้งค่าเว็บไซต์'],
  members: ['สมาชิก', 'ดูเฉพาะข้อมูลโปรไฟล์พื้นฐานของสมาชิก ไม่เห็นบันทึกส่วนตัว'],
  care: ['คำขอช่วยเหลือ', 'ตรวจสอบเฉพาะคำขอที่สมาชิกยินยอมแชร์กับทีมดูแล'],
  security: ['บัญชีและความปลอดภัย', 'จัดการสิทธิ์ผู้ดูแลและตรวจข้อจำกัดด้านความปลอดภัย']
};

function switchAdminTab(tab) {
  if (!ADMIN_TAB_META[tab]) tab = 'dashboard';
  document.querySelectorAll('.admin-side-link[data-admin-tab]').forEach(b => b.classList.toggle('active', b.dataset.adminTab === tab));
  document.querySelectorAll('#adminWorkspace .admin-panel').forEach(p => p.classList.remove('active'));
  const panel = document.getElementById(`admin-tab-${tab}`);
  if (panel) panel.classList.add('active');
  const meta = ADMIN_TAB_META[tab];
  const title = document.getElementById('adminCurrentTitle');
  const pageTitle = document.getElementById('adminPageTitle');
  const pageDesc = document.getElementById('adminPageDesc');
  if (title) title.textContent = meta[0];
  if (pageTitle) pageTitle.textContent = tab === 'dashboard' ? 'ภาพรวมเว็บไซต์' : meta[0];
  if (pageDesc) pageDesc.textContent = meta[1];
  document.getElementById('adminShell')?.classList.remove('sidebar-open');
  if (tab === 'dashboard') renderAdminDashboard();
  if (tab === 'content') renderAdminContentLists();
  if (tab === 'security') updateAdminSecurityStatus();
  if (tab === 'members') loadAdminMembers();
  if (tab === 'care') loadAdminCases();
}

function toggleAdminSidebar() {
  document.getElementById('adminShell')?.classList.toggle('sidebar-open');
}

function renderAdminDashboard() {
  const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = String(value); };
  set('admStatArticles', (siteConfig.customArticles || []).length);
  set('admStatQuotes', (siteConfig.customQuotes || []).length);
  set('admStatGames', (siteConfig.customGames || []).length);
  set('admStatCards', (siteConfig.customMemoryCards || []).length);
  const cloudText = cloudStatusText || (CLOUD_CONFIGURED ? 'ตั้งค่า Firebase Web Config แล้ว' : 'ยังไม่ได้ใส่ Firebase Web Config');
  set('admDashboardCloud', cloudText);
  set('admSecurityCloudStatus', cloudText);
  const connected = /^https:\/\//i.test(String(siteConfig.aiProxyUrl || '').trim());
  set('admDashboardAi', `สถานะ AI: ${connected ? 'AI Backend URL ถูกกำหนดแล้ว (ควรกดทดสอบการเชื่อมต่อก่อนใช้งาน)' : 'ยังไม่ได้เชื่อมต่อ AI Backend'}`);
  if (lastSyncText) setSyncStatus(lastSyncText, lastSyncText.includes('สำเร็จ') || lastSyncText.includes('แล้ว'));
}

function renderAdminContentLists() {
  const articlesEl = document.getElementById('adminArticleList');
  const quotesEl = document.getElementById('adminQuoteList');
  if (articlesEl) {
    const list = siteConfig.customArticles || [];
    articlesEl.innerHTML = list.length ? list.map(a => `
      <div class="admin-list-item">
        <div class="admin-list-item-main"><strong>${escapeHtml(a.emoji || '🌿')} ${escapeHtml(a.title || 'ไม่มีชื่อ')}</strong><small>${escapeHtml(a.cat || 'ทั่วไป')} · ${escapeHtml(a.time || '3 นาที')}</small></div>
        <div class="admin-list-actions"><button type="button" class="admin-mini-btn" onclick="editAdminArticle('${escapeHtml(a.id)}')">แก้ไข</button><button type="button" class="admin-mini-btn danger" onclick="deleteAdminArticle('${escapeHtml(a.id)}')">ลบ</button></div>
      </div>`).join('') : '<p class="section-desc">ยังไม่มีบทความ</p>';
  }
  if (quotesEl) {
    const list = siteConfig.customQuotes || [];
    quotesEl.innerHTML = list.length ? list.map((q, i) => `
      <div class="admin-list-item">
        <div class="admin-list-item-main"><strong>${escapeHtml(q)}</strong><small>ข้อความกำลังใจ #${i + 1}</small></div>
        <div class="admin-list-actions"><button type="button" class="admin-mini-btn" onclick="editAdminQuote(${i})">แก้ไข</button><button type="button" class="admin-mini-btn danger" onclick="deleteAdminQuote(${i})">ลบ</button></div>
      </div>`).join('') : '<p class="section-desc">ยังไม่มีข้อความกำลังใจ</p>';
  }
}

function editAdminArticle(id) {
  const art = (siteConfig.customArticles || []).find(a => String(a.id) === String(id));
  if (!art) return showToast('ไม่พบบทความนี้');
  const title = prompt('แก้ไขชื่อบทความ', art.title || ''); if (title === null) return;
  const cat = prompt('แก้ไขหมวดหมู่', art.cat || 'ดูแลใจ'); if (cat === null) return;
  const emoji = prompt('แก้ไขสัญลักษณ์', art.emoji || '🌿'); if (emoji === null) return;
  const time = prompt('เวลาอ่าน', art.time || '3 นาที'); if (time === null) return;
  const body = prompt('แก้ไขเนื้อหาบทความ', art.body || ''); if (body === null) return;
  if (!title.trim() || !body.trim()) return showToast('ชื่อและเนื้อหาบทความต้องไม่ว่าง');
  Object.assign(art, { title: title.trim(), cat: cat.trim() || 'ดูแลใจ', emoji: emoji.trim() || '🌿', time: time.trim() || '3 นาที', body: body.trim() });
  saveConfig(); renderAdminContentLists(); renderAdminDashboard(); showToast('บันทึกการแก้ไขบทความแล้ว');
}

function deleteAdminArticle(id) {
  if (!confirm('ลบบทความนี้ออกจากเว็บไซต์ใช่ไหม?')) return;
  siteConfig.customArticles = (siteConfig.customArticles || []).filter(a => String(a.id) !== String(id));
  saveConfig(); renderAdminContentLists(); renderAdminDashboard(); showToast('ลบบทความแล้ว');
}

function editAdminQuote(index) {
  const current = (siteConfig.customQuotes || [])[index]; if (current === undefined) return;
  const next = prompt('แก้ไขข้อความกำลังใจ', current); if (next === null) return;
  if (!next.trim()) return showToast('ข้อความกำลังใจต้องไม่ว่าง');
  siteConfig.customQuotes[index] = next.trim(); saveConfig(); renderAdminContentLists(); renderAdminDashboard(); showToast('แก้ไขข้อความกำลังใจแล้ว');
}

function deleteAdminQuote(index) {
  if (!confirm('ลบข้อความกำลังใจนี้ใช่ไหม?')) return;
  siteConfig.customQuotes.splice(index, 1); saveConfig(); renderAdminContentLists(); renderAdminDashboard(); showToast('ลบข้อความกำลังใจแล้ว');
}

async function testAiConnection() {
  const input = document.getElementById('admGeminiKey');
  const status = document.getElementById('admAiConnectionStatus');
  const url = String(input?.value || '').trim();
  const setStatus = (message, error = false) => { if (status) { status.textContent = message; status.classList.toggle('error', error); } };
  if (!/^https:\/\//i.test(url)) return setStatus('กรุณากรอก URL ของ Backend ที่ขึ้นต้นด้วย https://', true);
  setStatus('กำลังทดสอบ Backend…');
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ action: 'health' }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || `HTTP ${response.status}`);
    setStatus(`เชื่อมต่อ Backend สำเร็จ${data.model ? ` · โมเดล ${data.model}` : ''}`);
    showToast('ทดสอบ AI Backend สำเร็จ');
  } catch (error) {
    setStatus(`เชื่อมต่อไม่สำเร็จ: ${error.message || 'ตรวจ URL, CORS และการตั้งค่าฝั่งเซิร์ฟเวอร์'}`, true);
  }
}

function exportAdminBackup() {
  const config = window.jaioonPublicConfigPayload(siteConfig);
  const payload = { app: 'Jai-Oon', backupVersion: 1, exportedAt: new Date().toISOString(), config };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `jai-oon-site-backup-${getBangkokDateKey()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  showToast('ส่งออกไฟล์สำรองการตั้งค่าแล้ว');
}

async function importAdminBackup() {
  const input = document.getElementById('adminBackupFile');
  const file = input?.files?.[0];
  if (!file) return showToast('กรุณาเลือกไฟล์สำรอง JSON ก่อน');
  if (file.size > 2_000_000) return showToast('ไฟล์ใหญ่เกิน 2 MB');
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = parsed?.app === 'Jai-Oon' ? parsed.config : parsed;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
    const merged = window.jaioonMergeConfig(incoming);
    if (!Array.isArray(merged.customArticles) || !Array.isArray(merged.customQuotes) || !Array.isArray(merged.customGames) || !Array.isArray(merged.customMemoryCards)) {
      throw new Error('ข้อมูลรายการในไฟล์ไม่ครบหรือไม่ใช่ Array');
    }
    if (!confirm('นำเข้าการตั้งค่าจากไฟล์นี้แทนค่าปัจจุบันและเผยแพร่ไปยังหน้าเว็บหลักใช่ไหม?')) return;
    siteConfig = merged;
    saveConfig();
    populateAdminForm();
    if (input) input.value = '';
    showToast('นำเข้าและซิงก์การตั้งค่าเว็บไซต์สำเร็จ');
  } catch (error) {
    showToast(`นำเข้าไม่สำเร็จ: ${error.message || 'ตรวจสอบไฟล์ JSON'}`);
  }
}

function updateAdminSecurityStatus() {
  const el = document.getElementById('admSecurityCloudStatus');
  if (el) el.textContent = !CLOUD_CONFIGURED ? 'ยังไม่ได้ตั้งค่า Firebase' : (firestore ? 'Firebase Spark mode · หน้าแอดมินแยกอิสระ · ตรวจสิทธิ์ admin: true ผ่าน Custom Claims' : 'Firestore ยังไม่พร้อมใช้งาน');
}

function handleAdminImageUpload(event, targetInputId) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 5000000) return showToast('ไฟล์รูปใหญ่เกินไป กรุณาเลือกไฟล์ไม่เกิน 5 MB');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/webp', 0.85);
      document.getElementById(targetInputId).value = dataUrl;
      if (targetInputId === 'admCloudImgUrl') document.getElementById('admCloudStyle').value = 'custom';
      showToast('อัปโหลดและย่อขนาดรูปแล้ว กด "บันทึกการตกแต่ง" เพื่อซิงก์หน้าเว็บ');
    };
    img.onerror = () => {
      const raw = String(reader.result || '');
      if (raw.length <= 300000) {
        document.getElementById(targetInputId).value = raw;
        if (targetInputId === 'admCloudImgUrl') document.getElementById('admCloudStyle').value = 'custom';
        showToast('อัปโหลดรูปแล้ว กด "บันทึกการตกแต่ง" เพื่อซิงก์หน้าเว็บ');
      } else {
        showToast('ไม่สามารถใช้รูปนี้ได้ กรุณาเลือกรูปอื่นหรือลดขนาดไฟล์');
      }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function populateAdminForm() {
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };
  setVal('admSiteTitle', siteConfig.siteTitle);
  setVal('admSiteSub', siteConfig.siteSubtitle);
  setVal('admBrandLogo', siteConfig.brandLogo || '');
  setVal('admHeroHeading', siteConfig.heroHeading);
  setVal('admPrimaryColor', siteConfig.primaryColor);
  setVal('admSecondaryColor', siteConfig.secondaryColor);
  setVal('admRadius', siteConfig.radius);
  const rv = document.getElementById('admRadiusVal'); if (rv) rv.textContent = siteConfig.radius;
  setVal('admCardStyle', siteConfig.cardStyle);
  setVal('admCloudStyle', siteConfig.cloudStyle || 'cute');
  setVal('admCloudOpacity', siteConfig.cloudOpacity || 80);
  setVal('admCloudImgUrl', siteConfig.cloudImgUrl || '');
  setVal('admMascotImgUrl', siteConfig.mascotImgUrl || '');

  setVal('admAnnouncement', siteConfig.announcement);
  setChk('visHero', siteConfig.sections.hero);
  setChk('visMood', siteConfig.sections.mood);
  setChk('visSound', siteConfig.sections.sound);
  setChk('visCard', siteConfig.sections.dailyCard);
  setChk('visQuick', siteConfig.sections.quickTests);

  setVal('admAiName', siteConfig.aiName);
  setVal('admAiPersona', siteConfig.aiPersona);
  setVal('admAiSafetyEmail', siteConfig.aiSafetyEmail || '');
  setVal('admGeminiKey', siteConfig.aiProxyUrl || '');
  const aiStatus = document.getElementById('admAiConnectionStatus');
  if (aiStatus) {
    aiStatus.textContent = siteConfig.aiProxyUrl ? 'กำหนด URL แล้ว — กรุณากดทดสอบการเชื่อมต่อ' : 'ยังไม่ได้กำหนด AI Backend';
    aiStatus.classList.remove('error');
  }

  renderAdminGameList();
  renderAdminMemoryCardList();
  renderAdminContentLists();
  renderAdminDashboard();
}

function saveAdminAppearance() {
  siteConfig.siteTitle = document.getElementById('admSiteTitle').value.trim() || DEFAULT_CONFIG.siteTitle;
  siteConfig.siteSubtitle = document.getElementById('admSiteSub').value.trim() || DEFAULT_CONFIG.siteSubtitle;
  siteConfig.brandLogo = document.getElementById('admBrandLogo').value.trim() || '☁️';
  siteConfig.heroHeading = document.getElementById('admHeroHeading').value.trim() || DEFAULT_CONFIG.heroHeading;
  siteConfig.primaryColor = document.getElementById('admPrimaryColor').value;
  siteConfig.secondaryColor = document.getElementById('admSecondaryColor').value;
  siteConfig.radius = parseInt(document.getElementById('admRadius').value, 10);
  siteConfig.cardStyle = document.getElementById('admCardStyle').value;
  siteConfig.cloudStyle = document.getElementById('admCloudStyle').value;
  siteConfig.cloudOpacity = parseInt(document.getElementById('admCloudOpacity').value, 10) || 80;
  siteConfig.cloudImgUrl = document.getElementById('admCloudImgUrl').value.trim();
  siteConfig.mascotImgUrl = document.getElementById('admMascotImgUrl').value.trim();
  saveConfig();
  showToast('บันทึกและกำลังซิงก์การตกแต่งไปยังหน้าเว็บหลัก');
}

function saveAdminLayout() {
  siteConfig.announcement = document.getElementById('admAnnouncement').value.trim();
  siteConfig.sections = {
    hero: document.getElementById('visHero').checked,
    mood: document.getElementById('visMood').checked,
    sound: document.getElementById('visSound').checked,
    dailyCard: document.getElementById('visCard').checked,
    quickTests: document.getElementById('visQuick').checked
  };
  saveConfig();
  showToast('อัปเดตและกำลังซิงก์โครงสร้างหน้าแรก');
}

function addAdminArticle() {
  const title = document.getElementById('newArtTitle').value.trim();
  const body = document.getElementById('newArtBody').value.trim();
  if (!title || !body) return showToast('กรุณากรอกชื่อบทความและเนื้อหา');
  siteConfig.customArticles.unshift({
    id: 'art_' + Date.now(),
    title,
    cat: document.getElementById('newArtCat').value.trim() || 'ดูแลใจ',
    emoji: document.getElementById('newArtEmoji').value.trim() || '🌿',
    time: document.getElementById('newArtTime').value.trim() || '3 นาที',
    body
  });
  saveConfig();
  document.getElementById('newArtTitle').value = '';
  document.getElementById('newArtBody').value = '';
  renderAdminContentLists(); renderAdminDashboard();
  showToast('เพิ่มบทความใหม่และกำลังซิงก์ขึ้นหน้าเว็บแล้ว');
}

function addAdminQuote() {
  const val = document.getElementById('newQuoteInput').value.trim();
  if (!val) return;
  siteConfig.customQuotes.push(val);
  saveConfig();
  document.getElementById('newQuoteInput').value = '';
  renderAdminContentLists(); renderAdminDashboard();
  showToast('เพิ่มข้อความกำลังใจใหม่และกำลังซิงก์แล้ว');
}

function addAdminGame() {
  const title = document.getElementById('newGameTitle').value.trim();
  const type = document.getElementById('newGameType').value;
  const desc = document.getElementById('newGameDesc').value.trim() || 'กิจกรรมพักใจเบาๆ';
  if (!title) return showToast('กรุณาตั้งชื่อเกมหรือกิจกรรม');
  siteConfig.customGames.push({ id: 'g_' + Date.now(), title, type, desc });
  saveConfig();
  document.getElementById('newGameTitle').value = '';
  document.getElementById('newGameDesc').value = '';
  renderAdminGameList(); renderAdminDashboard();
  showToast('เพิ่มเกมใหม่และกำลังซิงก์ขึ้นหน้าเว็บแล้ว');
}

function deleteAdminGame(id) {
  siteConfig.customGames = siteConfig.customGames.filter(g => g.id !== id);
  saveConfig();
  renderAdminGameList(); renderAdminDashboard();
  showToast('ลบเกมเรียบร้อยแล้ว');
}

function renderAdminGameList() {
  const el = document.getElementById('adminGameList');
  if (!el) return;
  if (!siteConfig.customGames.length) {
    el.innerHTML = '<p style="font-size:0.85rem;color:var(--text-muted);">ยังไม่มีเกมที่เพิ่มเอง</p>';
    return;
  }
  el.innerHTML = siteConfig.customGames.map(g => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--surface-2);border-radius:12px;">
      <span><strong>${escapeHtml(g.title)}</strong> (${escapeHtml(g.type)})</span>
      <button type="button" class="btn btn-danger btn-sm" onclick="deleteAdminGame('${escapeHtml(g.id)}')">ลบ</button>
    </div>`).join('');
}

function toggleAdminMemType() {
  const type = document.getElementById('newMemType')?.value || 'image';
  const imgRow = document.getElementById('adminMemImageRow');
  const colRow = document.getElementById('adminMemColorRow');
  if (imgRow) imgRow.style.display = type === 'image' ? 'flex' : 'none';
  if (colRow) colRow.style.display = type === 'text' ? 'flex' : 'none';
}

function handleAdminMemoryImageUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 2500000) return showToast('ไฟล์รูปใหญ่เกินไป กรุณาเลือกไฟล์ไม่เกิน 2.5 MB');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      document.getElementById('newMemImgUrl').value = c.toDataURL('image/webp', 0.86);
      showToast('เตรียมรูปเรียบร้อย กด "+ เพิ่มการ์ดลงเกมจับคู่" ได้เลย');
    };
    img.onerror = () => {
      document.getElementById('newMemImgUrl').value = reader.result;
      showToast('อัปโหลดรูปแล้ว กด "+ เพิ่มการ์ดลงเกมจับคู่" ได้เลย');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function addAdminMemoryCard() {
  const type = document.getElementById('newMemType')?.value || 'image';
  const label = (document.getElementById('newMemLabel')?.value || '').trim();
  const src = (document.getElementById('newMemImgUrl')?.value || '').trim();
  const bg = document.getElementById('newMemBgColor')?.value || '#FFE6F0';
  if (type === 'image' && !src) return showToast('กรุณาอัปโหลดรูปภาพหรือวางลิงก์รูปก่อนนะ');
  if (type === 'text' && !label) return showToast('กรุณาพิมพ์คำปลอบใจสั้นๆ ก่อนนะ');
  if (!Array.isArray(siteConfig.customMemoryCards)) siteConfig.customMemoryCards = [];
  siteConfig.customMemoryCards.unshift({
    id: 'm_' + Date.now(),
    type,
    label: label || 'ภาพพิเศษ',
    src: type === 'image' ? src : '',
    bg: type === 'text' ? bg : ''
  });
  saveConfig();
  if (document.getElementById('newMemLabel')) document.getElementById('newMemLabel').value = '';
  if (document.getElementById('newMemImgUrl')) document.getElementById('newMemImgUrl').value = '';
  if (document.getElementById('newMemImgFile')) document.getElementById('newMemImgFile').value = '';
  renderAdminMemoryCardList(); renderAdminDashboard();
  showToast('เพิ่มการ์ดลงในเกมจับคู่และกำลังซิงก์แล้ว');
}

function deleteAdminMemoryCard(id) {
  siteConfig.customMemoryCards = (siteConfig.customMemoryCards || []).filter(c => c.id !== id);
  saveConfig();
  renderAdminMemoryCardList(); renderAdminDashboard();
  showToast('ลบการ์ดออกจากเกมจับคู่แล้ว');
}

function renderAdminMemoryCardList() {
  const el = document.getElementById('adminMemoryCardList');
  if (!el) return;
  const list = siteConfig.customMemoryCards || [];
  if (!list.length) {
    el.innerHTML = '<p style="font-size:0.84rem;color:var(--text-muted);grid-column:1/-1;">ยังไม่มีรูปหรือการ์ดที่แอดมินเพิ่มเอง (ระบบใช้ชุดเริ่มต้นอยู่แล้ว)</p>';
    return;
  }
  el.innerHTML = list.map(c => `
    <div class="admin-mem-item">
      ${c.type === 'image' && c.src
        ? `<img class="admin-mem-thumb" src="${escapeHtml(c.src)}" alt="${escapeHtml(c.label)}">`
        : `<div class="admin-mem-thumb" style="background:${escapeHtml(c.bg || '#FFE6F0')};">${escapeHtml(c.label)}</div>`}
      <div style="font-size:0.78rem;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(c.label)}</div>
      <button type="button" class="btn btn-danger btn-sm" style="padding:4px 10px;font-size:0.74rem;" onclick="deleteAdminMemoryCard('${escapeHtml(c.id)}')">ลบ</button>
    </div>`).join('');
}

function saveAdminAi() {
  siteConfig.aiName = document.getElementById('admAiName').value.trim() || 'น้องใจอุ่น AI';
  siteConfig.aiPersona = document.getElementById('admAiPersona').value.trim() || DEFAULT_CONFIG.aiPersona;
  siteConfig.aiSafetyEmail = String(document.getElementById('admAiSafetyEmail').value || '').trim();
  if (siteConfig.aiSafetyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(siteConfig.aiSafetyEmail)) {
    return showToast('กรุณาตรวจสอบรูปแบบอีเมลผู้รับรายงาน');
  }
  const endpoint = document.getElementById('admGeminiKey').value.trim();
  if (endpoint && !/^https:\/\//i.test(endpoint)) return showToast('AI Backend URL ต้องขึ้นต้นด้วย https://');
  siteConfig.aiProxyUrl = endpoint;
  saveConfig();
  renderAdminDashboard();
  const status = document.getElementById('admAiConnectionStatus');
  if (status) status.textContent = endpoint ? 'บันทึก URL แล้ว — กรุณากดทดสอบการเชื่อมต่ออีกครั้ง' : 'ยังไม่ได้กำหนด AI Backend';
  showToast('บันทึกและกำลังซิงก์การตั้งค่า AI แล้ว');
}

function resetAdminConfig() {
  if (!confirm('คืนค่าดีไซน์และการตั้งค่าทั้งหมดกลับเป็นค่าเริ่มต้นและซิงก์ขึ้นหน้าเว็บหลักใช่ไหม?')) return;
  siteConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  saveConfig();
  populateAdminForm();
  showToast('คืนค่าเริ่มต้นทั้งหมดและกำลังซิงก์แล้ว');
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  }
});

(function bootstrapAdminPortal() {
  const savedTheme = safeGetStorage(STORAGE_KEYS.THEME) || 'warm';
  setAdminTheme(savedTheme);
  initAdminFirebase();
})();
