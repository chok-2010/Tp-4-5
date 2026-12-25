/* =========================================================
   ใจอุ่น (Jai-Oon) V4 — Complete Application Logic
   Includes Interactive Soul Boat Voyage + Personality Archetype Summary
   ========================================================= */

// =========================================================
// V14 FIREBASE CLOUD CONFIGURATION
// 1) Create a Firebase project and enable Email/Password Authentication.
// 2) Create Firestore in production mode.
// 3) Paste the Firebase Web App config below.
// 4) Publish firestore.rules from the companion file.
// Do not put service-account credentials or private server keys here.
// =========================================================
const FIREBASE_CONFIG = window.JAIOON_FIREBASE_CONFIG || {
  apiKey: "PASTE_FIREBASE_WEB_API_KEY",
  authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_PROJECT_ID.appspot.com",
  messagingSenderId: "PASTE_MESSAGING_SENDER_ID",
  appId: "PASTE_FIREBASE_APP_ID"
};

const PRIVACY_NOTICE_PUBLISHED = window.JAIOON_PRIVACY_NOTICE_PUBLISHED === true;

const CLOUD_CONFIGURED =
  !!(FIREBASE_CONFIG.apiKey &&
     FIREBASE_CONFIG.projectId &&
     !FIREBASE_CONFIG.apiKey.startsWith("PASTE_") &&
     !FIREBASE_CONFIG.projectId.startsWith("PASTE_"));

let firebaseApp = null;
let firebaseAuth = null;
let firestore = null;
let cloudUserDataReady = false;
let cloudWriteQueue = Promise.resolve();
let cloudStatusText = "โหมดในเครื่อง — ยังไม่ได้ตั้งค่า Firebase";

function setCloudStatus(message, isError = false) {
  cloudStatusText = message;
}

function clearTransientPrivateViews() {
  aiChatHistory = [];
  journeyDemoMoods = null;
  const chatBox = document.getElementById('chatMessages');
  if (chatBox) chatBox.innerHTML = '';
  const chatInput = document.getElementById('chatInput');
  if (chatInput) chatInput.value = '';
  const crisisBanner = document.getElementById('crisisBanner');
  if (crisisBanner) crisisBanner.style.display = 'none';
  const jarText = document.getElementById('jarModalText');
  if (jarText) jarText.textContent = '';
  const jarDate = document.getElementById('jarModalDate');
  if (jarDate) jarDate.textContent = '';
  closeModal('jarNoteModal');
}

function initFirebaseV4() {
  if (!CLOUD_CONFIGURED) {
    setCloudStatus("ยังไม่ได้เชื่อม Firebase · ใช้ข้อมูลในเครื่อง", true);
    return false;
  }
  try {
    if (!window.firebase) throw new Error("Firebase SDK โหลดไม่สำเร็จ");
    firebaseApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
    firebaseAuth = firebase.auth();
    firestore = firebase.firestore();
    firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    setCloudStatus("เชื่อมต่อ Firebase แล้ว");
    loadPublicSiteConfig();
    firebaseAuth.onAuthStateChanged(async user => {
      const previousUid = currentUser?.uid || null;
      const nextUid = user?.uid || null;
      if (previousUid !== nextUid) clearTransientPrivateViews();
      cloudUserDataReady = false;
      if (user) {
        safeSetStorage(TOUR_SEEN_KEY, '1');
        try {
          const profile = await firestore.collection("users").doc(user.uid).get();
          // Never manufacture consent records for legacy accounts; only registration writes them.
          const profileData = profile.exists ? profile.data() : {};
          const fallbackHandle = (user.email || '').split('@')[0] || 'ผู้ใช้';
          currentUser = {
            uid: user.uid,
            name: profileData.name || user.displayName || fallbackHandle,
            username: profileData.username || fallbackHandle
          };
          safeSetStorage(STORAGE_KEYS.SESSION, JSON.stringify(currentUser));
          await loadCloudUserData();
          await loadAiConsentSettings();
          if (typeof loadCloudUserPreferences === 'function') await loadCloudUserPreferences();
          await loadCloudDrawingGallery();
        } catch (error) {
          console.error('Firebase profile load:', error);
          setCloudStatus('เข้าสู่ระบบแล้ว แต่โหลดโปรไฟล์/ข้อมูล Cloud ไม่สำเร็จ', true);
        }
      } else {
        currentUser = null;
        cloudUserDataReady = false;
        safeRemoveStorage(STORAGE_KEYS.SESSION);
        resetAiConsentUi();
        renderDrawingGallery();
      }
      updateAuthButton();
    if (typeof applyUserPreferences === 'function') applyUserPreferences();
      refreshAuthModal();
      renderJar();
      renderJourney();
      if (typeof renderStats === 'function') renderStats();
      if (document.getElementById('view-support')?.classList.contains('active')) renderMySupportCases();
      if (!initialAuthStateResolved) {
        initialAuthStateResolved = true;
      }
    });
    return true;
  } catch (error) {
    console.error("Firebase initialization:", error);
    setCloudStatus("เชื่อม Firebase ไม่สำเร็จ — ตรวจการตั้งค่า", true);
    return false;
  }
}

function usernameToAuthEmail(username) {
  return window.jaioonUsernameToAuthEmail ? window.jaioonUsernameToAuthEmail(username) : `${username}@accounts.jai-oon.app`;
}

async function loadCloudUserData() {
  if (!firebaseAuth?.currentUser || !firestore) return;
  try {
    const ref = firestore.collection("users").doc(firebaseAuth.currentUser.uid)
      .collection("private").doc("diary");
    const snap = await ref.get();
    if (snap.exists) {
      const cloud = snap.data() || {};
      safeSetStorage(getUserBucketKey(), JSON.stringify({
        moods: Array.isArray(cloud.moods) ? cloud.moods : [],
        tests: Array.isArray(cloud.tests) ? cloud.tests : [],
        jar: Array.isArray(cloud.jar) ? cloud.jar : []
      }));
    } else {
      // One-time migration of this browser's existing diary into the signed-in account.
      const local = loadUserData();
      if (local.moods.length || local.tests.length || local.jar.length) {
        await ref.set({ ...local, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
      }
    }
    cloudUserDataReady = true;
    setCloudStatus("ข้อมูลบัญชีนี้ซิงก์กับ Firebase แล้ว");
  } catch (error) {
    console.error("Cloud diary read:", error);
    setCloudStatus("อ่านข้อมูล Cloud ไม่สำเร็จ — ตรวจ Firestore Rules", true);
  }
}

function queueCloudDiaryWrite(data) {
  if (!firebaseAuth?.currentUser || !firestore || !cloudUserDataReady) return;
  const uid = firebaseAuth.currentUser.uid;
  const payload = {
    moods: Array.isArray(data.moods) ? data.moods : [],
    tests: Array.isArray(data.tests) ? data.tests : [],
    jar: Array.isArray(data.jar) ? data.jar : [],
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  cloudWriteQueue = cloudWriteQueue
    .then(() => firestore.collection("users").doc(uid)
      .collection("private").doc("diary").set(payload, { merge: true }))
    .then(() => setCloudStatus("บันทึกข้อมูลบน Cloud แล้ว"))
    .catch(error => {
      console.error("Cloud diary write:", error);
      setCloudStatus("บันทึก Cloud ไม่สำเร็จ — ข้อมูลยังอยู่ในเครื่อง", true);
    });
}

const STORAGE_KEYS = window.JAIOON_STORAGE_KEYS;


// Safe Storage Wrapper (prevents crash in Google Apps Script cross-origin iframe / Incognito)
const _memStore = {};
function safeGetStorage(key) {
  try { return window.localStorage.getItem(key); } catch (e) { return Object.prototype.hasOwnProperty.call(_memStore, key) ? _memStore[key] : null; }
}
function safeSetStorage(key, val) {
  _memStore[key] = String(val);
  try { window.localStorage.setItem(key, String(val)); } catch (e) {}
}
function safeRemoveStorage(key) {
  delete _memStore[key];
  try { window.localStorage.removeItem(key); } catch (e) {}
}

const DEFAULT_CONFIG = window.JAIOON_DEFAULT_CONFIG;

// =========================================================
// ASSESSMENT QUESTION BANK (25 Combined + 6x8 Specialized = 73 Qs)
// =========================================================
const CHOICES_TH = [
  { label: 'ไม่เลย / แทบไม่เคยเกิดขึ้น', score: 0 },
  { label: 'เป็นบางวัน (1–2 วัน/สัปดาห์)', score: 1 },
  { label: 'เป็นบ่อยครั้ง (มากกว่าครึ่งสัปดาห์)', score: 2 },
  { label: 'เป็นเกือบทุกวัน / ตลอดเวลา', score: 3 }
];

const ASSESS_CATEGORIES = [
  {
    id: 'depression', emoji: '🌧️', title: 'ภาวะซึมเศร้า & อารมณ์ดิ่ง',
    routeName: 'สายน้ำแห่งเมฆฝน (สำรวจอารมณ์ลึกๆ)',
    desc: 'ลงเรือเช็กความรู้สึกเศร้า หมดความสนใจ หรือรู้สึกว่างเปล่าในช่วง 2 สัปดาห์ที่ผ่านมา',
    questions: [
      'รู้สึกเศร้า ท้อแท้ หรือหดหู่ใจโดยไม่มีสาเหตุชัดเจน',
      'เบื่อหน่าย ไม่มีความสุขกับกิจกรรมหรืองานอดิเรกที่เคยชอบทำ',
      'รู้สึกอ่อนเพลีย หมดแรง แม้จะไม่ได้ใช้แรงกายมาก',
      'รู้สึกว่าตัวเองไร้ค่า ทำอะไรก็ไม่ดีพอ หรือโทษตัวเองบ่อยๆ',
      'สมาธิลดลง อ่านหนังสือหรือฟังครูสอนไม่ค่อยเข้าใจเหมือนเดิม',
      'เบื่ออาหาร หรือกินมากผิดปกติเพื่อระบายความเครียด',
      'อยากอยู่คนเดียว ไม่อยากคุยหรือพบเจอใครแม้แต่เพื่อนสนิท',
      'รู้สึกสิ้นหวัง มองไม่เห็นทางออก หรือรู้สึกไม่อยากตื่นมาเจอวันใหม่'
    ]
  },
  {
    id: 'anxiety', emoji: '🌀', title: 'ความวิตกกังวล & แพนิค',
    routeName: 'อ่าวลมแรง (สำรวจความคิดและความกังวล)',
    desc: 'ลงเรือเช็กอาการคิดวน กระวนกระวาย ใจสั่น หรือกลัวเหตุการณ์ล่วงหน้า',
    questions: [
      'รู้สึกกังวล กระวนกระวาย หรือใจคอไม่ค่อยอยู่กับเนื้อกับตัว',
      'หยุดความคิดฟุ้งซ่านหรือความกังวลในหัวของตัวเองไม่ได้',
      'กังวลล่วงหน้ากับเรื่องต่างๆ มากเกินไป เช่น การสอบ คำพูดคนอื่น',
      'รู้สึกตึงเครียด ผ่อนคลายตัวเองได้ยากแม้ในเวลาว่าง',
      'มีอาการทางกายเวลากังวล เช่น ใจเต้นเร็ว มือสั่น แน่นหน้าอก หรือปวดท้อง',
      'กลัวว่าจะมีเรื่องแย่ๆ เกิดขึ้นอย่างกะทันหันโดยไม่มีเหตุผล',
      'หงุดหงิดง่ายหรือตกใจง่ายกว่าปกติ',
      'หลีกเลี่ยงสถานการณ์ที่ทำให้ประหม่า เช่น การตอบคำถามหรือเข้าสังคม'
    ]
  },
  {
    id: 'burnout', emoji: '🔥', title: 'เครียด & หมดไฟจากการเรียน',
    routeName: 'ช่องแคบแห่งความมุ่งมั่น (สำรวจพลังการเรียน)',
    desc: 'ลงเรือเช็กภาระการเรียน การบ้าน ความคาดหวัง และอาการล้าสะสม',
    questions: [
      'รู้สึกเหนื่อยล้าตั้งแต่ตอนตื่นนอนเมื่อนึกถึงการไปโรงเรียนหรือการเรียน',
      'รู้สึกว่าการบ้าน งานกลุ่ม และข้อสอบถาโถมจนจัดการไม่ไหว',
      'ขาดแรงจูงใจในการเรียน รู้สึกทำไปวันๆ แบบไร้เป้าหมาย',
      'กดดันตัวเองเรื่องเกรด คะแนนสอบ หรือการสอบเข้ามหาวิทยาลัยมากเกินไป',
      'ผลัดวันประกันพรุ่งบ่อยขึ้นเพราะรู้สึกหมดพลังจะเริ่มต้น',
      'รู้สึกหงุดหงิดหรือท้อแท้ทุกครั้งที่คะแนนไม่เป็นไปตามที่หวัง',
      'ไม่มีเวลาพักผ่อนหรือทำสิ่งที่ตัวเองชอบเพราะกังวลเรื่องเรียนตลอด',
      'รู้สึกว่าพยายามแค่ไหนก็ยังไม่ดีพอในสายตาตัวเองหรือครอบครัว'
    ]
  },
  {
    id: 'social', emoji: '💬', title: 'ความกดดันจากเพื่อน & โซเชียล',
    routeName: 'ทะเลหมู่เกาะมิตรภาพ (สำรวจความสัมพันธ์)',
    desc: 'ลงเรือเช็กความอึดอัดในความสัมพันธ์ การเปรียบเทียบ และการถูกบูลลี่',
    questions: [
      'รู้สึกโดดเดี่ยว เหมือนไม่มีใครเข้าใจตัวตนจริงๆ ของเรา',
      'กังวลว่าเพื่อนจะไม่ชอบ นินทา หรือทิ้งให้อยู่คนเดียว',
      'ต้องฝืนทำตัวหรือแกล้งยิ้มเพื่อให้เข้ากับกลุ่มเพื่อนได้',
      'รู้สึกแย่หรือด้อยค่าเมื่อเห็นชีวิตคนอื่นในโซเชียลมีเดีย',
      'เคยถูกพูดจาล้อเลียน กดดัน หรือทำให้เสียความมั่นใจบ่อยครั้ง',
      'ไม่กล้าปฏิเสธคำขอของเพื่อนแม้ตัวเองจะลำบากใจ',
      'รู้สึกอึดอัดหรือเกร็งเวลาต้องอยู่ท่ามกลางคนเยอะๆ ในโรงเรียน',
      'เก็บเรื่องไม่สบายใจไว้คนเดียวเพราะกลัวเล่าแล้วคนอื่นจะมองว่าอ่อนแอ'
    ]
  },
  {
    id: 'sleep', emoji: '🌙', title: 'ปัญหาการนอน & พลังชีวิต',
    routeName: 'ทะเลดวงดาวกลางคืน (สำรวจการพักผ่อน)',
    desc: 'ลงเรือเช็กคุณภาพการนอนหลับ อาการนอนไม่หลับ และความอ่อนล้าตอนกลางวัน',
    questions: [
      'ใช้เวลานานกว่า 30–60 นาทีกว่าจะข่มตาหลับได้',
      'ชอบคิดเรื่องเครียดหรือทบทวนเรื่องทั้งวันซ้ำไปซ้ำมาก่อนนอน',
      'สะดุ้งตื่นกลางดึกแล้วหลับต่อได้ยาก',
      'ตื่นเช้ามาแล้วรู้สึกไม่สดชื่น เหมือนไม่ได้นอน',
      'ง่วงซึม ไม่มีแรง หรือเผลอหลับในห้องเรียนบ่อยครั้ง',
      'เล่นมือถือดึกเพื่อหนีความเครียดจนทำให้นอนไม่พอเป็นประจำ',
      'ฝันร้ายหรือฝันเรื่องกดดันเกี่ยวกับการเรียนและชีวิตประจำวันบ่อยๆ',
      'รู้สึกว่าร่างกายอ่อนล้า ปวดหัว หรือปวดเมื่อยบ่าไหล่จากการพักผ่อนไม่พอ'
    ]
  },
  {
    id: 'selfesteem', emoji: '🪞', title: 'ความมั่นใจ & คุณค่าในตัวเอง',
    routeName: 'ทะเลสาบกระจกเงา (สำรวจมุมมองที่มีต่อตัวเอง)',
    desc: 'ลงเรือเช็กมุมมองที่มีต่อตัวเอง การวิจารณ์ตัวเอง และความกล้าแสดงออก',
    questions: [
      'มักตำหนิหรือพูดจาใจร้ายกับตัวเองในใจเมื่อทำผิดพลาดเล็กน้อย',
      'ไม่พอใจในรูปร่าง หน้าตา หรือบุคลิกภาพของตัวเอง',
      'ไม่กล้าแสดงความคิดเห็นเพราะกลัวพูดผิดหรือกลัวโดนหัวเราะเยาะ',
      'เวลาได้รับคำชม มักคิดว่าตัวเองไม่คู่ควรหรือแค่โชคดี',
      'เปรียบเทียบตัวเองกับพี่น้องหรือเพื่อนจนรู้สึกว่าตัวเองด้อยกว่า',
      'รู้สึกไม่มั่นใจในการตัดสินใจเรื่องต่างๆ ต้องรอให้คนอื่นยืนยันเสมอ',
      'กลัวความล้มเหลวจนไม่กล้าลองทำสิ่งใหม่ๆ ที่อยากทำ',
      'รู้สึกว่าตัวเองต้องสมบูรณ์แบบเท่านั้นถึงจะได้รับความรักและการยอมรับ'
    ]
  }
];

const COMBINED_35_QUESTIONS = [
  // Domain 0: Depression (5)
  { domain: 'ภาวะซึมเศร้า', text: 'ช่วง 2 สัปดาห์ที่ผ่านมา คุณรู้สึกเศร้า หดหู่ หรือใจดิ่งบ่อยแค่ไหน?' },
  { domain: 'ภาวะซึมเศร้า', text: 'คุณรู้สึกเบื่อหน่าย ไม่อยากทำกิจกรรมหรือสิ่งที่เคยชอบทำหรือไม่?' },
  { domain: 'ภาวะซึมเศร้า', text: 'คุณรู้สึกว่าตัวเองไม่เก่งพอ ไร้ค่า หรือมักโทษตัวเองบ่อยๆ ใช่ไหม?' },
  { domain: 'ภาวะซึมเศร้า', text: 'คุณอยากแยกตัวอยู่คนเดียว ไม่อยากพูดคุยกับเพื่อนหรือครอบครัวบ่อยแค่ไหน?' },
  { domain: 'ภาวะซึมเศร้า', text: 'คุณรู้สึกท้อแท้ หมดหวัง หรือรู้สึกเหมือนแบกโลกทั้งใบไว้คนเดียวหรือไม่?' },
  // Domain 1: Anxiety (5)
  { domain: 'ความวิตกกังวล', text: 'คุณรู้สึกกังวล กระวนกระวาย หรือใจไม่นิ่งแม้ยังไม่มีเรื่องเกิดขึ้น?' },
  { domain: 'ความวิตกกังวล', text: 'คุณมักคิดวนซ้ำๆ เรื่องเดิมในหัวจนหยุดคิดไม่ได้ใช่ไหม?' },
  { domain: 'ความวิตกกังวล', text: 'เวลาตื่นเต้นหรือกังวล คุณมีอาการใจสั่น มือเย็น แน่นหน้าอก หรือปวดท้องบ่อยแค่ไหน?' },
  { domain: 'ความวิตกกังวล', text: 'คุณกลัวสายตาหรือคำตัดสินของคนอื่นเวลาต้องทำอะไรต่อหน้าคนเยอะๆ หรือไม่?' },
  { domain: 'ความวิตกกังวล', text: 'คุณรู้สึกผ่อนคลายได้ยาก เหมือนต้องคอยระวังตัวอยู่ตลอดเวลา?' },
  // Domain 2: Academic Burnout (5)
  { domain: 'เครียด/หมดไฟเรียน', text: 'คุณรู้สึกเหนื่อยล้าและหมดไฟทุกครั้งที่ต้องตื่นไปโรงเรียนหรืออ่านหนังสือ?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'คุณรู้สึกกดดันเรื่องคะแนนสอบ เกรด หรืออนาคตการเรียนจนเครียดสะสม?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'สมาธิในการเรียนหรือการทำงานลดลงอย่างเห็นได้ชัดในช่วงที่ผ่านมา?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'คุณรู้สึกว่าการบ้านและภาระงานเยอะเกินกำลังจนอยากยอมแพ้?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'คุณรู้สึกผิดเวลาได้พักผ่อน เพราะคิดว่าควรเอาเวลาไปอ่านหนังสือมากกว่า?' },
  // Domain 3: Social & Self-Esteem (5)
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณรู้สึกเหงาหรือรู้สึกเหมือนไม่มีใครเข้าใจความรู้สึกจริงๆ ของคุณเลย?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณมักเปรียบเทียบตัวเองกับเพื่อนหรือคนในโซเชียลจนรู้สึกด้อยค่า?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณต้องฝืนยิ้มหรือเก็บอารมณ์ไว้ข้างในเพื่อไม่ให้คนรอบข้างไม่สบายใจ?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณไม่กล้าปฏิเสธคนอื่นหรือรู้สึกอึดอัดกับความสัมพันธ์ในกลุ่มเพื่อน?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณมักพูดจาตำหนิตัวเองในใจเมื่อทำอะไรพลาดแม้เพียงเล็กน้อย?' },
  // Domain 4: Sleep & Energy (7)
  { domain: 'การนอน/พลังชีวิต', text: 'คุณนอนหลับยาก ใช้เวลานานกว่าจะหลับเพราะสมองยังคิดไม่หยุด?' },
  { domain: 'การนอน/พลังชีวิต', text: 'คุณตื่นกลางดึกบ่อย หรือตื่นเช้ามาแล้วรู้สึกอ่อนเพลียเหมือนไม่ได้นอน?' },
  { domain: 'การนอน/พลังชีวิต', text: 'ช่วงกลางวันคุณรู้สึกหมดแรง ง่วงซึม หรือไม่มีพลังทำกิจกรรมต่างๆ?' },
  { domain: 'การนอน/พลังชีวิต', text: 'พฤติกรรมการกินของคุณเปลี่ยนไปอย่างชัดเจน (กินน้อยลงมาก หรือกินเยอะเพื่อคลายเครียด)?' },
  { domain: 'การนอน/พลังชีวิต', text: 'คุณมีอาการปวดหัว ปวดคอ บ่า ไหล่ หรือไม่สบายกายจากความเครียดสะสม?' },
  // เพิ่มอีก 10 ข้อ ให้แต่ละด้านมี 7 ข้อ
  { domain: 'ภาวะซึมเศร้า', text: 'ช่วงนี้เรื่องที่เคยทำให้รู้สึกสนุกกลับไม่ค่อยทำให้รู้สึกดีเหมือนเดิมหรือไม่?' },
  { domain: 'ภาวะซึมเศร้า', text: 'ความรู้สึกเศร้าหรือหมดกำลังใจทำให้การใช้ชีวิตประจำวันยากขึ้นหรือไม่?' },
  { domain: 'ความวิตกกังวล', text: 'คุณรู้สึกกระสับกระส่ายจนยากที่จะนั่งพักหรือจดจ่อกับสิ่งตรงหน้าไหม?' },
  { domain: 'ความวิตกกังวล', text: 'คุณต้องคอยขอความมั่นใจจากคนอื่นเพราะกลัวว่าจะทำอะไรผิดพลาดหรือไม่?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'หลังเลิกเรียนคุณยังรู้สึกเหนื่อยจนไม่เหลือแรงทำสิ่งที่อยากทำหรือไม่?' },
  { domain: 'เครียด/หมดไฟเรียน', text: 'คุณรู้สึกว่ามีเรื่องที่ต้องรับผิดชอบมากจนไม่รู้ว่าจะเริ่มจากตรงไหนไหม?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คุณรู้สึกว่าต้องซ่อนความคิดหรือความรู้สึกจริงๆ เพื่อให้คนอื่นยอมรับหรือไม่?' },
  { domain: 'เพื่อน/ความมั่นใจ', text: 'คำพูดหรือการกระทำของคนอื่นยังติดอยู่ในใจจนทำให้เสียความมั่นใจหรือไม่?' },
  { domain: 'การนอน/พลังชีวิต', text: 'เวลาตื่นนอนคุณยังรู้สึกไม่สดชื่น แม้จะได้นอนตามเวลาที่ตั้งใจไว้หรือไม่?' },
  { domain: 'การนอน/พลังชีวิต', text: 'ความเหนื่อยล้าทำให้คุณทำกิจกรรมหรือเรียนได้ไม่เต็มที่บ่อยแค่ไหน?' }
];

// =========================================================
// HANDCRAFTED SVG BOAT MODELS & VOYAGE DATA (No Emojis!)
// =========================================================
const BOAT_MODELS = [
  { id: 'wooden', name: 'เรือพายไม้', sub: 'อบอุ่น มีโคมหัวเรือ' },
  { id: 'paper',  name: 'เรือกระดาษพับ', sub: 'เรียบง่าย ชื่อบนรอยพับ' },
  { id: 'sail',   name: 'เรือใบผ้าลินิน', sub: 'โต้ลมเบาๆ กลางน้ำ' },
  { id: 'raft',   name: 'แพไม้ไผ่โคมไฟ', sub: 'ล่องช้าๆ แสงไฟอุ่น' }
];

const BOAT_HULL_COLORS = [
  { name: 'ไม้สักอุ่น',  hex: '#C48A62', shade: '#9A6744', accent: '#E8B888' },
  { name: 'เขียวใบสน',  hex: '#6E9C84', shade: '#4F7762', accent: '#A8CEBA' },
  { name: 'ฟ้าหม่น',    hex: '#6C94B2', shade: '#4D708B', accent: '#A8C6DC' },
  { name: 'ดินเผา',     hex: '#CF7E68', shade: '#A35A46', accent: '#EBB09E' },
  { name: 'ครีมกระดาษ', hex: '#DFCFAF', shade: '#B8A482', accent: '#F7EFE0' },
  { name: 'ลาเวนเดอร์', hex: '#9B8BC8', shade: '#6E609B', accent: '#D9D0F4' },
  { name: 'ชมพูกุหลาบ', hex: '#D982A5', shade: '#A65378', accent: '#F5C5D8' },
  { name: 'ฟ้าอัญมณี',  hex: '#398DA8', shade: '#236078', accent: '#A8E0EE' },
  { name: 'เขียวหยก',   hex: '#65A99A', shade: '#3F766C', accent: '#C0E9D9' },
  { name: 'ม่วงราตรี',  hex: '#665C91', shade: '#40385F', accent: '#C4B9F0' }
];

const RANDOM_BOAT_NAMES = [
  'สายลมเย็น', 'กระดาษแผ่นหนึ่ง', 'แสงเช้า', 'โกโก้อุ่น',
  'ต้นกล้า', 'เมฆลอย', 'หิ่งห้อย', 'ฝั่งฝัน',
  'วันธรรมดา', 'จันทร์ครึ่งเสี้ยว', 'ลมริมน้ำ', 'ใจเบา'
];

const VOYAGE_LANDMARKS = [
  'ออกจากท่าเรือไม้',
  'ผ่านโค้งน้ำเงียบ',
  'ลอยผ่านทิวเขาไกล',
  'แสงเย็นเริ่มแตะผิวน้ำ',
  'เห็นแสงประภาคารไกลๆ',
  'ใกล้ถึงท่าเรือปลายทาง'
];

const SKY_PALETTES = [
  { top: '#D8BEB0', mid: '#F7E3CC', bot: '#F7E3CC', wTop: '#76A9BF', wBot: '#4E7D96', sunX: 0,   sunY: 16,  sunColor: '#FFE5A3', stars: 0 },
  { top: '#9AC6DC', mid: '#E3F0F5', bot: '#E3F0F5', wTop: '#6BA7C2', wBot: '#437994', sunX: 165, sunY: -12, sunColor: '#FFF0B8', stars: 0 },
  { top: '#B6838D', mid: '#F0BD94', bot: '#F0BD94', wTop: '#6A83A6', wBot: '#43587A', sunX: 330, sunY: 18,  sunColor: '#FFC48A', stars: 0.35 },
  { top: '#242E4C', mid: '#4C567A', bot: '#4C567A', wTop: '#2E4C6E', wBot: '#1B304A', sunX: 430, sunY: -8,  sunColor: '#FFF5CC', stars: 0.95 }
];

const PERSONALITY_ARCHETYPES = {
  sunbeam: {
    title: 'คนใจนิ่งกลางแดดอุ่น',
    traits: ['ปรับตัวเก่ง', 'มองโลกตามจริง', 'ตั้งหลักได้ไว', 'อยู่ใกล้แล้วสบายใจ'],
    portrait: 'คุณเป็นคนที่มีสมดุลทางใจค่อนข้างดี รู้จังหวะว่าเมื่อไหร่ควรลุยและเมื่อไหร่ควรพัก เวลาเจอเรื่องกดดัน คุณมักหาทางตั้งหลักได้โดยไม่ปล่อยให้ความเครียดกลืนกินตัวตนทั้งหมด',
    strength: 'ความใจเย็นและการดูแลอารมณ์ตัวเองได้สม่ำเสมอ ทำให้คนรอบข้างมักรู้สึกอุ่นใจเมื่อได้คุยด้วย',
    heartNeed: 'รักษาจังหวะการใช้ชีวิตที่พอดีแบบนี้ไว้ และอย่าลืมขอบคุณตัวเองในวันที่ทำเรื่องเล็กๆ สำเร็จด้วยนะ'
  },
  breeze: {
    title: 'คนช่างสังเกตที่แอบเหนื่อยเงียบๆ',
    traits: ['ใส่ใจรายละเอียด', 'รักความสงบ', 'รับรู้บรรยากาศไว', 'เกรงใจคนอื่น'],
    portrait: 'คุณเป็นคนอ่อนโยน ช่างคิด และมักจับความรู้สึกคนรอบข้างได้ไว ภายนอกอาจดูเหมือนจัดการทุกอย่างได้เรียบร้อยดี แต่ลึกๆ ก็มีบางวันที่แอบล้าและอยากได้มุมเงียบๆ ไว้พักใจสักพัก',
    strength: 'ความละเอียดอ่อนและความเข้าใจผู้อื่นอย่างแท้จริง คุณมักเป็นคนที่เพื่อนไว้ใจมาระบายด้วยเสมอ',
    heartNeed: 'อนุญาตให้ตัวเองมีเวลาว่างที่ไม่ต้องเก่งหรือทำประโยชน์อะไรบ้าง แค่พักเฉยๆ ก็เพียงพอแล้ว'
  },
  dreamer: {
    title: 'คนอินกับความรู้สึกและเก็บไว้เก่ง',
    traits: ['ความรู้สึกไว', 'จริงใจลึกซึ้ง', 'ไม่ชอบรบกวนใคร', 'เก็บอารมณ์เก่ง'],
    portrait: 'คุณเป็นคนที่รับรู้ความรู้สึกได้ลึกกว่าคนทั่วไป เวลาดีใจก็เต็มที่ แต่เวลาเสียใจหรือผิดหวังก็มักค้างอยู่ในใจได้นาน และบ่อยครั้งคุณเลือกเก็บความเหนื่อยไว้เงียบๆ เพราะไม่อยากทำให้ใครเป็นห่วง',
    strength: 'หัวใจที่จริงใจและเห็นอกเห็นใจคนอื่นอย่างลึกซึ้ง คุณไม่เคยมองข้ามความรู้สึกเล็กๆ ของใคร',
    heartNeed: 'คุณไม่จำเป็นต้องฝืนยิ้มตลอดเวลา การเล่าเรื่องที่หนักใจให้คนที่ไว้ใจฟังบ้างไม่ได้แปลว่าคุณเป็นภาระเลย'
  },
  navigator: {
    title: 'คนรอบคอบที่คิดเผื่อไปไกล',
    traits: ['รับผิดชอบสูง', 'วางแผนล่วงหน้า', 'คิดละเอียด', 'บางครั้งคิดวนจนล้า'],
    portrait: 'คุณเป็นคนที่ใส่ใจผลลัพธ์และมักคิดเผื่อหลายทางเสมอเพื่อไม่ให้พลาด แต่ความรอบคอบนี้บางทีก็ทำให้หัวสมองทำงานหนักเกินไป จนเผลอกังวลกับเรื่องที่ยังไม่ทันเกิดขึ้นจริง',
    strength: 'ความตั้งใจจริงและความน่าเชื่อถือ ใครๆ ก็รู้ว่าถ้าฝากงานสำคัญไว้กับคุณ คุณจะทำอย่างเต็มที่',
    heartNeed: 'เราไม่จำเป็นต้องควบคุมทุกคลื่นในทะเล แค่ดูแลเรือของตัวเองในวันนี้ให้ปลอดภัยก็เก่งมากแล้ว'
  },
  torchbearer: {
    title: 'คนทุ่มสุดตัวจนลืมพัก',
    traits: ['มุ่งมั่นสูง', 'อดทนเก่ง', 'ตั้งมาตรฐานไว้สูง', 'พักแล้วแอบรู้สึกผิด'],
    portrait: 'คุณเป็นคนที่ทุ่มเทกับเรื่องเรียนและเป้าหมายอย่างเต็มที่ พยายามผลักดันตัวเองไปข้างหน้าตลอดเวลา จนบางครั้งเผลอลืมฟังเสียงร่างกายกับหัวใจที่กำลังส่งสัญญาณขอพัก',
    strength: 'ความอึดและความพยายามที่ไม่ธรรมดา คุณมีแรงขับเคลื่อนในตัวเองสูงมาก',
    heartNeed: 'การหยุดพักไม่ใช่การถอยหลัง แต่มันคือการเติมแรง คุณค่าในตัวคุณใหญ่กว่าตัวเลขเกรดหรือคะแนนสอบมาก'
  },
  tendershell: {
    title: 'คนแคร์คนรอบข้างมากกว่าตัวเอง',
    traits: ['ใส่ใจมิตรภาพ', 'ไม่อยากขัดใจใคร', 'ปรับตัวตามกลุ่มเก่ง', 'อยากถูกรักในแบบที่เป็น'],
    portrait: 'คุณให้ความสำคัญกับความรู้สึกของเพื่อนและคนรอบข้างมาก มักยอมปรับตัวเพื่อให้บรรยากาศดีเสมอ จนบางครั้งเผลอเบียดพื้นที่ของตัวเองให้เล็กลงและเก็บความอึดอัดไว้คนเดียว',
    strength: 'ความสุภาพ ใจกว้าง และการเป็นเพื่อนที่น่ารักพร้อมอยู่เคียงข้างคนอื่นเสมอ',
    heartNeed: 'คนที่รักคุณจริงๆ จะรับได้ในวันที่คุณเป็นตัวของตัวเอง ลองหัดปฏิเสธเบาๆ เพื่อดูแลใจตัวเองบ้างนะ'
  },
  stargazer: {
    title: 'คนนอนยากที่หัวไม่ยอมหยุดคิด',
    traits: ['ช่างทบทวน', 'ความคิดแล่นตอนดึก', 'จินตนาการดี', 'ต้องการความนิ่ง'],
    portrait: 'พอกลางคืนเงียบลง สมองของคุณกลับตื่นตัวเป็นพิเศษ เรื่องเรียน เรื่องเพื่อน หรือบทสนทนาเมื่อตอนกลางวันมักย้อนกลับมาให้ทบทวนซ้ำๆ จนร่างกายพักผ่อนได้ไม่เต็มที่',
    strength: 'ความช่างคิดและการรู้จักสะท้อนมุมมองชีวิต คุณมักมองเห็นรายละเอียดที่คนอื่นมองข้าม',
    heartNeed: 'ลองวางเรื่องของวันนี้ลงในขวดระบายใจก่อนปิดไฟ พรุ่งนี้ยังมีเวลาให้ค่อยๆ จัดการต่อได้เสมอ'
  },
  perfectionist: {
    title: 'คนใจดีกับคนอื่นแต่เข้มงวดกับตัวเอง',
    traits: ['อยากพัฒนาตัวเอง', 'เห็นจุดพลาดไว', 'ปลอบเพื่อนเก่ง', 'แอบดุตัวเองในใจ'],
    portrait: 'เวลาเพื่อนทำพลาด คุณพร้อมจะปลอบและเข้าใจเสมอ แต่พอเป็นเรื่องของตัวเอง คุณกลับตั้งกฎเกณฑ์เข้มงวดและตำหนิตัวเองไวกว่าใคร ทั้งที่คุณเองก็พยายามมาเยอะมากแล้ว',
    strength: 'ความใฝ่ดีและหัวใจที่พร้อมเติบโตเรียนรู้สิ่งใหม่ๆ อยู่เสมอ',
    heartNeed: 'ลองพูดกับตัวเองด้วยน้ำเสียงที่อ่อนโยนเหมือนเวลาที่คุณปลอบเพื่อนสนิทดูบ้าง คุณดีพอตั้งแต่วันนี้แล้ว'
  },
  braveharbor: {
    title: 'คนที่แบกพายุมานานและควรได้พักฝั่ง',
    traits: ['อดทนมานาน', 'แบกรับหลายอย่าง', 'กำลังเหนื่อยมาก', 'ไม่ควรสู้ลำพัง'],
    portrait: 'ช่วงที่ผ่านมาคุณต้องฝ่าคลื่นลมแรงและแบกรับความรู้สึกหนักๆ มามากจริงๆ การที่คุณยังพาเรือมาถึงตรงนี้ได้แปลว่าคุณเข้มแข็งมาก แต่ไม่มีใครควรต้องฝ่าพายุลำพังไปตลอด',
    strength: 'ความกล้าหาญที่ยังยืนหยัดและยอมหยุดฟังเสียงใจตัวเองอย่างซื่อสัตย์ในวันนี้',
    heartNeed: 'ถึงเวลาจอดเรือพักแล้วให้คนที่ไว้ใจได้ เช่น ผู้ใหญ่ที่ไว้ใจ ครอบครัว หรือสายด่วน 1323 ช่วยรับฟังและเดินข้างๆ คุณนะ'
  }
};

function getHullPalette(hex) {
  return BOAT_HULL_COLORS.find(c => c.hex === hex) || BOAT_HULL_COLORS[0];
}

// Handcrafted Illustrated SVG Boat Builder (4 bespoke models + traveler + sleeping cat)
function buildBoatSVG(modelId, boatName, hullHex, opts = {}) {
  const pal = getHullPalette(hullHex);
  const label = escapeHtml((boatName || 'สายลม').slice(0, 14));
  const showName = opts.showName !== false;
  const uid = opts.uid || 'b';
  const ink = '#3D322C';

  // Cozy illustrated little traveler + sleepy bow cat (consistent hand-drawn line weight)
  const traveler = `
    <g transform="translate(${modelId === 'sail' ? -10 : modelId === 'raft' ? -6 : 0}, ${modelId === 'raft' ? -4 : 0})">
      <!-- Fluttering scarf tail -->
      <path class="scarf-tail" d="M88,75 Q75,78 68,73 Q74,83 88,81 Z" fill="#E39679" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <!-- Hoodie / body -->
      <path d="M88,96 C88,79 95,73 105,73 C115,73 121,79 121,96 Z" fill="#F2E6D4" stroke="${ink}" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Scarf collar -->
      <path d="M93,75 Q105,81 116,75 Q115,82 105,83 Q95,82 93,75 Z" fill="#E39679" stroke="${ink}" stroke-width="1.5"/>
      <!-- Head -->
      <circle cx="105" cy="61" r="13.5" fill="#FDE7D4" stroke="${ink}" stroke-width="1.9"/>
      <!-- Soft hair -->
      <path d="M91,60 C91,47 101,44 109,46 C118,48 121,55 118,63 C115,55 110,53 103,54 C97,55 94,58 91,60 Z" fill="#4E3E37" stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"/>
      <!-- Gentle face -->
      <circle cx="103" cy="62" r="1.4" fill="${ink}"/>
      <circle cx="111" cy="62" r="1.4" fill="${ink}"/>
      <ellipse cx="100" cy="65.5" rx="2.3" ry="1.2" fill="#EFA39A" opacity="0.7"/>
      <ellipse cx="114" cy="65.5" rx="2.3" ry="1.2" fill="#EFA39A" opacity="0.7"/>
      <path d="M105,65.5 Q107.5,67.8 110,65.5" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>
    </g>`;

  // Tiny curled-up cat companion near the bow
  const bowCat = (x, y) => `
    <g transform="translate(${x},${y})">
      <ellipse cx="0" cy="0" rx="9" ry="6" fill="#FFF8EE" stroke="${ink}" stroke-width="1.6"/>
      <circle cx="6" cy="-4.5" r="5" fill="#FFF8EE" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="3,-8 5,-12.5 7.5,-8.5" fill="#FFF8EE" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>
      <polygon points="7.5,-8.5 10,-12 10.5,-7" fill="#E8A97E" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="8" cy="-4.5" r="0.9" fill="${ink}"/>
      <path d="M-9,0 Q-14,-4 -11,-8" fill="none" stroke="#E8A97E" stroke-width="2.2" stroke-linecap="round"/>
    </g>`;

  // Water wake lines beneath the boat
  const waterWake = `
    <g opacity="0.6">
      <path d="M24,126 Q66,131 118,128 T212,126" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
      <path d="M10,132 Q36,135 64,132" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity="0.75"/>
      <path d="M150,134 Q182,137 210,133" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>
    </g>`;

  let bodyMarkup = '';

  if (modelId === 'wooden') {
    bodyMarkup = `
      <defs>
        <radialGradient id="glow_${uid}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFE79E" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="#FFE79E" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- Lantern water glow -->
      <ellipse cx="198" cy="128" rx="18" ry="4" fill="#FFE79E" opacity="0.4"/>
      <!-- Curved bow lantern post -->
      <path d="M180,96 Q190,62 200,66 Q204,68 202,75" fill="none" stroke="#5A4335" stroke-width="2.6" stroke-linecap="round"/>
      <!-- Hanging warm lantern -->
      <g class="boat-lantern">
        <circle cx="201" cy="83" r="16" fill="url(#glow_${uid})"/>
        <rect x="195" y="76" width="12" height="14" rx="4" fill="#FFF3C4" stroke="${ink}" stroke-width="1.6"/>
        <path d="M193,76 L209,76 M195,90 L207,90" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="201" cy="83" r="3" fill="#FFD166"/>
      </g>
      <!-- Inner hull back rim -->
      <path d="M36,95 Q116,86 192,92 L182,108 L46,108 Z" fill="${pal.shade}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      ${traveler}
      ${bowCat(150, 91)}
      <!-- Main curved wooden hull -->
      <path d="M28,93 Q114,106 198,90 L185,119 Q114,132 45,119 Z" fill="${pal.hex}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Lower hull waterline shade -->
      <path d="M38,109 Q114,121 190,107 L185,119 Q114,132 45,119 Z" fill="#2A1D16" opacity="0.16"/>
      <!-- Wood plank seam lines -->
      <path d="M34,103 Q114,115 193,100" fill="none" stroke="${ink}" stroke-width="1.2" opacity="0.45"/>
      <path d="M40,112 Q114,123 188,110" fill="none" stroke="${ink}" stroke-width="1.1" opacity="0.35"/>
      <!-- Upper gunwale trim -->
      <path d="M28,93 Q114,106 198,90" fill="none" stroke="${pal.accent}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M28,93 Q114,106 198,90" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>
      ${showName ? `
        <rect x="118" y="102" width="58" height="15" rx="7.5" fill="#FFFBF2" opacity="0.92" stroke="${ink}" stroke-width="1.2"/>
        <text x="147" y="112.5" text-anchor="middle" font-family="Mali, Prompt, sans-serif" font-size="8.6" font-weight="600" fill="${ink}">${label}</text>
      ` : ''}`;
  } else if (modelId === 'paper') {
    bodyMarkup = `
      <!-- Tiny toothpick mast & waving cloth pennant -->
      <line x1="116" y1="42" x2="116" y2="20" stroke="#7A5A42" stroke-width="2" stroke-linecap="round"/>
      <path class="boat-pennant" d="M116,21 L142,26 L116,32 Z" fill="${pal.hex}" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>
      <!-- Back paper inner peak -->
      <polygon points="74,94 116,38 158,94" fill="${pal.accent}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <line x1="116" y1="38" x2="116" y2="94" stroke="${ink}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.45"/>
      ${traveler}
      ${bowCat(166, 94)}
      <!-- Main folded origami paper hull -->
      <polygon points="24,90 206,90 176,123 54,123" fill="#FAF4E6" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Diagonal origami crease facets -->
      <polygon points="24,90 115,105 54,123" fill="${pal.hex}" opacity="0.22"/>
      <polygon points="206,90 115,105 176,123" fill="#2A1D16" opacity="0.08"/>
      <polyline points="24,90 115,105 206,90" fill="none" stroke="${ink}" stroke-width="1.3" opacity="0.45"/>
      <line x1="115" y1="105" x2="115" y2="123" stroke="${ink}" stroke-width="1.2" opacity="0.4"/>
      ${showName ? `
        <text x="115" y="116" text-anchor="middle" font-family="Mali, Prompt, sans-serif" font-size="10" font-weight="600" fill="${ink}">${label}</text>
      ` : ''}`;
  } else if (modelId === 'sail') {
    bodyMarkup = `
      <!-- Wooden mast & boom -->
      <line x1="126" y1="98" x2="126" y2="18" stroke="#6E4E38" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Masthead pennant -->
      <path class="boat-pennant" d="M126,18 L149,23 L126,28 Z" fill="#E39679" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>
      <!-- Billowing Linen Mainsail & Foresail -->
      <g class="boat-sail">
        <path d="M124,25 Q76,54 74,88 L124,88 Z" fill="#FFF9EE" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Stitched fabric patch on sail -->
        <path d="M98,66 L112,66 L112,78 L98,78 Z" fill="${pal.accent}" opacity="0.6" stroke="${ink}" stroke-width="1.2" stroke-dasharray="2.5 2"/>
        <!-- Front jib sail -->
        <path d="M130,32 Q164,58 186,88 L130,88 Z" fill="#F4EAD7" stroke="${ink}" stroke-width="1.9" stroke-linejoin="round"/>
      </g>
      <line x1="72" y1="88" x2="188" y2="88" stroke="#6E4E38" stroke-width="2.4" stroke-linecap="round"/>
      ${traveler}
      ${bowCat(160, 93)}
      <!-- Two-tone sailboat hull -->
      <path d="M32,96 L204,92 L184,121 Q112,130 46,120 Z" fill="${pal.hex}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Cream top stripe -->
      <path d="M34,96 L203,92 L198,101 L38,104 Z" fill="#FFF9EE" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M44,113 Q114,122 188,113 L184,121 Q112,130 46,120 Z" fill="#2A1D16" opacity="0.16"/>
      ${showName ? `
        <text x="122" y="116" text-anchor="middle" font-family="Mali, Prompt, sans-serif" font-size="9.5" font-weight="600" fill="#FFFBF2">${label}</text>
      ` : ''}`;
  } else {
    // 'raft' — แพไม้ไผ่โคมไฟ (Bamboo Lantern Raft)
    bodyMarkup = `
      <defs>
        <radialGradient id="rglow_${uid}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFE294" stop-opacity="0.9"/>
          <stop offset="100%" stop-color="#FFE294" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- Water reflection of lanterns -->
      <ellipse cx="64" cy="128" rx="16" ry="3.5" fill="#FFE294" opacity="0.4"/>
      <ellipse cx="174" cy="128" rx="18" ry="4" fill="#FFE294" opacity="0.42"/>
      <!-- Curved bamboo lantern arch -->
      <path d="M52,106 Q54,48 118,44 Q182,48 184,106" fill="none" stroke="#85744B" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M52,106 Q54,48 118,44 Q182,48 184,106" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/>
      <!-- Left swaying paper lantern -->
      <g class="boat-lantern">
        <line x1="68" y1="64" x2="68" y2="73" stroke="${ink}" stroke-width="1.4"/>
        <circle cx="68" cy="82" r="15" fill="url(#rglow_${uid})"/>
        <ellipse cx="68" cy="82" rx="7.5" ry="9" fill="#FFF1C2" stroke="${ink}" stroke-width="1.6"/>
        <line x1="61" y1="82" x2="75" y2="82" stroke="#E0A55A" stroke-width="1"/>
      </g>
      <!-- Right swaying paper lantern -->
      <g class="boat-lantern" style="animation-delay:-1.4s;">
        <line x1="170" y1="64" x2="170" y2="73" stroke="${ink}" stroke-width="1.4"/>
        <circle cx="170" cy="82" r="16" fill="url(#rglow_${uid})"/>
        <ellipse cx="170" cy="82" rx="8" ry="9.5" fill="#FFE8B0" stroke="${ink}" stroke-width="1.6"/>
        <line x1="162" y1="82" x2="178" y2="82" stroke="#E0A55A" stroke-width="1"/>
      </g>
      <!-- Woven straw mat on deck -->
      <rect x="64" y="96" width="108" height="10" rx="4" fill="${pal.accent}" stroke="${ink}" stroke-width="1.7"/>
      ${traveler}
      ${bowCat(144, 92)}
      <!-- Bundled Bamboo Logs -->
      <g stroke="${ink}" stroke-width="1.9" stroke-linejoin="round">
        <rect x="30" y="104" width="180" height="10" rx="5" fill="${pal.hex}"/>
        <rect x="24" y="112" width="192" height="11" rx="5.5" fill="${pal.shade}"/>
        <!-- Bamboo node joints & twine wraps -->
        <line x1="62" y1="104" x2="62" y2="123" stroke="#D9C29C" stroke-width="3.2"/>
        <line x1="176" y1="104" x2="176" y2="123" stroke="#D9C29C" stroke-width="3.2"/>
        <line x1="118" y1="104" x2="118" y2="123" stroke="${ink}" stroke-width="1.2" opacity="0.45"/>
      </g>
      ${showName ? `
        <rect x="86" y="106" width="66" height="15" rx="7" fill="#FFFBF2" stroke="${ink}" stroke-width="1.2"/>
        <text x="119" y="116.5" text-anchor="middle" font-family="Mali, Prompt, sans-serif" font-size="8.6" font-weight="600" fill="${ink}">${label}</text>
      ` : ''}`;
  }

  return `
    <svg viewBox="0 0 240 144" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" style="overflow:visible;">
      <g class="boat-bob" id="bob_${uid}">
        ${bodyMarkup}
      </g>
      <!-- Hand-drawn paddle, visible on every boat style -->
      <g class="boat-oar" transform="translate(0,0)" stroke-linecap="round" stroke-linejoin="round">
        <path d="M174 96 Q185 111 202 132" fill="none" stroke="#3D322C" stroke-width="6"/>
        <path d="M174 96 Q185 111 202 132" fill="none" stroke="#B98255" stroke-width="3.4"/>
        <path d="M195 126 Q205 124 211 134 Q215 142 207 145 Q198 143 195 136 Z" fill="#C58C5D" stroke="#3D322C" stroke-width="2"/>
        <path d="M201 130 Q207 130 210 136" fill="none" stroke="#E7BD91" stroke-width="1.5"/>
        <circle cx="174" cy="96" r="4" fill="#E7C69C" stroke="#3D322C" stroke-width="1.5"/>
      </g>
      ${waterWake}
    </svg>`;
}


// =========================================================
// AI TOPICS & EMPATHETIC LOCAL ENGINE
// =========================================================
const AI_TOPICS = [
  {
    id: 'study', emoji: '📚', name: 'เรียนหนัก / หมดไฟ',
    starters: ['ช่วงนี้หมดไฟกับการเรียนมากเลย', 'กลัวสอบไม่ติด เครียดมาก', 'การบ้านเยอะจนทำไม่ทันแล้ว'],
    replies: [
      'เข้าใจเลยนะว่าการเรียนสมัยนี้กดดันจริงๆ ทั้งการบ้าน ทั้งสอบ แถมความคาดหวังรอบตัวอีก ลองเล่าให้เราฟังได้ไหมว่าตอนนี้วิชาไหนหรือเรื่องไหนที่ทำให้เธอหนักใจที่สุด?',
      'เธอเหนื่อยมามากแล้วนะ การหมดไฟไม่ได้แปลว่าเธอไม่เก่ง แต่มันคือสัญญาณว่าสมองต้องการพัก ลองวางปากกาสัก 10 นาที หายใจลึกๆ แล้วค่อยเลือกทำแค่ 1 อย่างที่เล็กที่สุดก่อนดีไหม?',
      'คะแนนสอบเป็นแค่ตัวเลขชั่วคราว ไม่ได้กำหนดคุณค่าทั้งหมดของเธอนะ ถ้าอยากแบ่งงานออกเป็นชิ้นเล็กๆ ลองพิมพ์งานที่ค้างอยู่มาได้ เดี๋ยวเราช่วยจัดลำดับให้เบาลง!'
    ]
  },
  {
    id: 'sad', emoji: '🌧️', name: 'เศร้า / เหงา / ใจดิ่ง',
    starters: ['วันนี้รู้สึกเศร้าแบบบอกไม่ถูก', 'รู้สึกเหงา เหมือนไม่มีใครเข้าใจ', 'เหนื่อยใจจนอยากร้องไห้'],
    replies: [
      'มากอดปลอบเบาๆ นะ 💛 บางวันเราก็เศร้าได้โดยไม่ต้องมีเหตุผลใหญ่โตเลย เธอไม่จำเป็นต้องฝืนเข้มแข็งตลอดเวลานะ อยากระบายอะไรพิมพ์ออกมาได้เลย เราอ่านทุกบรรทัดเลย',
      'ความรู้สึกเหงามันทรมานจริงๆ นะ โดยเฉพาะเวลาที่เหมือนอยู่ท่ามกลางคนเยอะๆ แต่คุยกับใครไม่ได้เลย อย่างน้อยตอนนี้เธอมีเราอยู่ตรงนี้เป็นเพื่อนคุยนะ วันนี้เจออะไรที่ทำให้ใจหม่นเป็นพิเศษไหม?',
      'ถ้ารู้สึกอยากร้องไห้ ก็ปล่อยให้มันไหลออกมาได้เลยนะ การร้องไห้ช่วยระบายความตึงเครียดได้ดีมาก หลังจากร้องแล้วอย่าลืมดื่มน้ำอุ่นๆ สักแก้วด้วยนะ'
    ]
  },
  {
    id: 'anxious', emoji: '🌀', name: 'วิตกกังวล / คิดมาก',
    starters: ['หยุดคิดมากไม่ได้เลย', 'กังวลเรื่องอนาคตจนนอนไม่หลับ', 'รู้สึกใจสั่นๆ กังวลไปหมด'],
    replies: [
      'เวลาหัวสมองคิดวนไปวนมามันเหนื่อยมากเลยเนอะ ลองหายใจเข้าลึกๆ 4 วิ แล้วผ่อนออกช้าๆ พร้อมกันก่อนนะ 🫧 ตอนนี้ในหัวกำลังกังวลเรื่องอะไรอยู่ เล่าออกมาทีละเรื่องก็ได้',
      'สมองของเรามักชอบจำลองเหตุการณ์ที่แย่ที่สุดไว้ก่อนเพื่อปกป้องเรา ทั้งที่ความจริงมันอาจจะไม่แย่ขนาดนั้น ลองเขียนเรื่องที่กังวลลงใน "ขวดระบายใจ" เพื่อเอาออกจากหัวดูไหม?',
      'ถ้าตอนนี้ใจเต้นแรงหรือกังวลมาก ลองเขียนสิ่งที่กำลังคิดลงในขวดระบายใจทีละข้อ หรือแวะไปเล่นเกมจับคู่ภาพ/วาดรูปเพื่อพักจากความคิดสักครู่ก็ได้นะ'
    ]
  },
  {
    id: 'friends', emoji: '💬', name: 'เพื่อน / ความสัมพันธ์',
    starters: ['รู้สึกเข้ากับเพื่อนไม่ค่อยได้', 'ทะเลาะกับเพื่อน ไม่สบายใจเลย', 'กลัวโดนเพื่อนทิ้งให้อยู่คนเดียว'],
    replies: [
      'เรื่องเพื่อนในวัยเรียนส่งผลกับใจเราเยอะมากจริงๆ เพราะต้องเจอกันทุกวันเลย เล่าให้เราฟังหน่อยได้ไหมว่าเกิดเหตุการณ์อะไรขึ้น?',
      'เธอไม่ผิดเลยที่อยากได้รับการยอมรับ แต่ความสัมพันธ์ที่ดีไม่ควรทำให้เราต้องฝืนจนเหนื่อยใจนะ เธอมีคุณค่าในแบบของตัวเองเสมอ',
      'บางครั้งความเข้าใจผิดเกิดจากการที่ต่างฝ่ายต่างเดาใจกัน หากพร้อมเมื่อไหร่ การพูดความรู้สึกอย่างตรงไปตรงมาและนุ่มนวลอาจช่วยคลี่คลายได้ หรือถ้าอยากซ้อมประโยคพูดก่อน ลองพิมพ์มาซ้อมกับเราได้เลย!'
    ]
  },
  {
    id: 'family', emoji: '🏠', name: 'ครอบครัว / ความกดดัน',
    starters: ['ที่บ้านคาดหวังสูงมาก กดดันจัง', 'คุยกับพ่อแม่ไม่ค่อยเข้าใจกัน', 'รู้สึกเหมือนทำอะไรก็ไม่ถูกใจที่บ้าน'],
    replies: [
      'ความกดดันจากคนที่เรารักมักจะหนักเป็นพิเศษเลยเนอะ เพราะเราเองก็อยากทำให้เขาภูมิใจ แต่อีกใจก็เหนื่อยมากแล้ว อยากเล่าให้ฟังไหมว่าที่บ้านคาดหวังเรื่องไหนอยู่?',
      'ช่องว่างระหว่างวัยทำให้บางครั้งคำพูดของคนในครอบครัวฟังดูแรงกว่าที่เขาตั้งใจ แม้เราจะเปลี่ยนคำพูดเขาไม่ได้ทันที แต่เราสามารถดูแลใจตัวเองไม่ให้พังตามคำพูดเหล่านั้นได้นะ',
      'เธอเก่งมากแล้วที่พยายามประคองความรู้สึกของตัวเองมาได้ถึงตรงนี้ อย่าลืมว่าความสุขของเธอก็สำคัญไม่แพ้ความคาดหวังของใครเลยนะ 💛'
    ]
  },
  {
    id: 'chill', emoji: '☕', name: 'คุยเรื่อยเปื่อย / ระบาย',
    starters: ['วันนี้เหนื่อยมาก ขอกำลังใจหน่อย', 'แค่อยากมีคนรับฟังเฉยๆ', 'วันนี้มีเรื่องดีๆ อยากเล่า!'],
    replies: [
      'พร้อมฟังเลย! วันนี้ไปเจออะไรมาบ้าง เล่าได้หมดทั้งเรื่องดี เรื่องตลก หรือเรื่องน่าหงุดหงิดเลยนะ ☕',
      'ขอส่งพลังบวกก้อนโตๆ ให้เลย! ✨ ไม่ว่าวันนี้จะหนักแค่ไหน ตอนนี้เธอก็ผ่านมาได้อีกก้าวแล้ว เก่งมากๆ เลยนะ',
      'ดีใจจังที่แวะมาคุยกัน! ถ้าว่างๆ ลองแวะไปบีบฟองสบู่คาลิมบาหรือปล่อยโคมลอยในหน้าเกมด้วยนะ เพลินมากเลย 🫧'
    ]
  }
];

// =========================================================
// GLOBAL STATE
// =========================================================
let siteConfig = loadConfig();
let currentUser = null;
let sfxEnabled = safeGetStorage(STORAGE_KEYS.SFX) !== 'false';
let currentTheme = safeGetStorage(STORAGE_KEYS.THEME) || 'warm';

// Boat Voyage Quiz state
let pendingQuizCatId = null;
let selectedBoatModel = 'wooden';
let selectedHullColor = '#C48A62';
let activeQuiz = null; // { id, title, questions, answers, index, isCombined, captainName, boatName, boatIcon }

// Mood selection
let selectedMoodObj = null;

// Jar selection
let selectedJarTag = { tag: 'เศร้า', color: '#BFD7EA', emoji: '💧' };
let activeJarFilter = 'ทั้งหมด';

// AI state
let currentAiTopic = AI_TOPICS[0];
let aiChatHistory = [];
let journeyDemoMoods = null;

// Audio context
let audioCtx = null;

// Breathing timer

// Lantern animation
let lanterns = [];
let starsBg = [];

// Memory game
let memoryCards = [];
let flippedIndices = [];
let memoryMoves = 0;
let memoryLocked = false;
let poppedBubblesTotal = 0;

// =========================================================
// STORAGE HELPERS
// =========================================================
function mergeSavedConfig(saved) {
  return window.jaioonMergeConfig(saved);
}

function loadConfig() {
  try {
    const saved = JSON.parse(safeGetStorage(STORAGE_KEYS.CONFIG));
    if (saved) return mergeSavedConfig(saved);
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

function applyIncomingSiteConfig(incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
  siteConfig = mergeSavedConfig(incoming);
  safeSetStorage(STORAGE_KEYS.CONFIG, JSON.stringify(window.jaioonPublicConfigPayload(siteConfig)));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      applySiteConfig();
      renderArticles();
      renderCustomGames();
      initMemoryGame();
    }, { once: true });
    return;
  }
  applySiteConfig();
  renderArticles();
  renderCustomGames();
  initMemoryGame();
}

let unsubscribePublicSiteConfig = null;
function loadPublicSiteConfig() {
  if (!firestore) return;
  if (typeof unsubscribePublicSiteConfig === 'function') {
    unsubscribePublicSiteConfig();
    unsubscribePublicSiteConfig = null;
  }
  try {
    unsubscribePublicSiteConfig = firestore.collection('siteConfig').doc('public').onSnapshot(snap => {
      if (!snap.exists) return;
      const cloud = snap.data()?.config;
      applyIncomingSiteConfig(cloud);
    }, e => {
      console.warn('Public site config live sync failed:', e?.code || e);
    });
  } catch (e) {
    console.warn('Public site config load failed:', e?.code || e);
  }
}

window.addEventListener('storage', e => {
  if (e.key !== STORAGE_KEYS.CONFIG || !e.newValue) return;
  try { applyIncomingSiteConfig(JSON.parse(e.newValue)); } catch (err) {}
});

function loadUsers() {
  try { return JSON.parse(safeGetStorage(STORAGE_KEYS.USERS)) || {}; }
  catch (e) { return {}; }
}

function saveUsers(users) {
  safeSetStorage(STORAGE_KEYS.USERS, JSON.stringify(users));
}

function loadSession() {
  try { return JSON.parse(safeGetStorage(STORAGE_KEYS.SESSION)) || null; }
  catch (e) { return null; }
}

function getUserBucketKey() {
  return currentUser ? `jaioon_data_${currentUser.username}` : 'jaioon_data_guest';
}

function loadUserData() {
  try {
    const raw = JSON.parse(safeGetStorage(getUserBucketKey()));
    if (raw) return { moods: raw.moods || [], tests: raw.tests || [], jar: raw.jar || [] };
  } catch (e) {}
  return { moods: [], tests: [], jar: [] };
}

function saveUserData(data) {
  const normalized = {
    moods: Array.isArray(data.moods) ? data.moods : [],
    tests: Array.isArray(data.tests) ? data.tests : [],
    jar: Array.isArray(data.jar) ? data.jar : []
  };
  safeSetStorage(getUserBucketKey(), JSON.stringify(normalized));
  queueCloudDiaryWrite(normalized);
}

// =========================================================
// WEB AUDIO SYNTHESIZER (SHORT UI SOUND EFFECTS)
// =========================================================
function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(freq = 523.25, duration = 0.14, type = 'sine', vol = 0.08) {
  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
}

function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  safeSetStorage(STORAGE_KEYS.SFX, sfxEnabled);
  const sfxBtn = document.getElementById('sfxToggleBtn');
  if (sfxBtn) sfxBtn.innerText = sfxEnabled ? '🔔' : '🔕';
  const sfxChk = document.getElementById('userPrefSfx');
  if (sfxChk) sfxChk.checked = sfxEnabled;
  if (sfxEnabled) playTone(659.25, 0.12);
  showToast(sfxEnabled ? 'เปิดเสียงเอฟเฟกต์นุ่มๆ แล้ว 🔔' : 'ปิดเสียงเอฟเฟกต์แล้ว 🔕');
}

// =========================================================
// PARTICLES & TOAST
// =========================================================
function spawnParticles(x, y, symbols = ['💛', '✨', '🌱', '💚']) {
  for (let i = 0; i < 3; i++) {
    const el = document.createElement('div');
    el.className = 'particle';
    el.innerText = symbols[Math.floor(Math.random() * symbols.length)];
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    el.style.setProperty('--dy', `${-30 - Math.random() * 65}px`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 920);
  }
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.innerText = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function copyText(text) {
  navigator.clipboard?.writeText(text).then(() => {
    showToast('คัดลอกประโยคเรียบร้อยแล้ว 📋');
    playTone(587.33, 0.12);
  }).catch(() => {
    showToast('คัดลอกข้อความเรียบร้อย');
  });
}

// =========================================================
// THEME & MASCOT
// =========================================================
function updateMobileThemeCycleBtn(theme) {
  const btn = document.getElementById('mobileThemeCycleBtn');
  if (!btn) return;
  const meta = {
    light: {
      label: 'ธีมปัจจุบัน: ขาว (แตะเพื่อสลับเป็นอบอุ่น)',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
    },
    warm: {
      label: 'ธีมปัจจุบัน: อบอุ่น (แตะเพื่อสลับเป็นมืด)',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.42 1.42M20 12h2M19.07 4.93l-1.42 1.42"/><path d="M15.94 12.65a4 4 0 0 0-5.92-4.13"/><path d="M17.5 19H7a4 4 0 0 1-.5-7.97 5 5 0 0 1 9.53-1.48A3.5 3.5 0 0 1 17.5 19Z"/></svg>'
    },
    dark: {
      label: 'ธีมปัจจุบัน: มืด (แตะเพื่อสลับเป็นขาว)',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.7 8.7 0 1 0 20.5 14Z"/></svg>'
    }
  };
  const info = meta[theme] || meta.warm;
  btn.innerHTML = info.svg;
  btn.setAttribute('aria-label', info.label);
  btn.title = info.label;
}

function cycleTheme() {
  const order = ['light', 'warm', 'dark'];
  const idx = order.indexOf(currentTheme);
  const next = order[(idx + 1) % order.length];
  setTheme(next);
  const labels = { light: 'ธีมขาวสว่าง', warm: 'ธีมอบอุ่น', dark: 'ธีมมืดสบายตา' };
  showToast(`สลับเป็น${labels[next] || next}`);
}

function setTheme(theme) {
  currentTheme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  safeSetStorage(STORAGE_KEYS.THEME, theme);

  document.querySelectorAll('[data-theme-btn]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeBtn === theme);
  });
  updateMobileThemeCycleBtn(theme);

  renderSkyBackdrop();
  renderMascot(false);
  if (typeof buildJarGlassSVGs === 'function') buildJarGlassSVGs(currentJarShape);
  playTone(theme === 'dark' ? 392 : theme === 'light' ? 587 : 493, 0.1);
}

function renderSkyBackdrop() {
  const el = document.getElementById('skyBackdrop');
  if (!el) return;
  const style = siteConfig.cloudStyle || 'cute';
  const op = Math.max(0.15, Math.min(1, (siteConfig.cloudOpacity || 80) / 100));
  el.style.opacity = String(op);

  if (style === 'none') { el.innerHTML = ''; return; }

  if (style === 'custom' && siteConfig.cloudImgUrl) {
    const u = escapeHtml(siteConfig.cloudImgUrl);
    el.innerHTML = `
      <div class="sky-cloud" style="top:84px;left:3%;"><img class="custom-cloud-img" src="${u}" alt=""></div>
      <div class="sky-cloud c2" style="top:138px;right:4%;"><img class="custom-cloud-img" src="${u}" alt="" style="max-width:146px;"></div>
      <div class="sky-cloud c3" style="bottom:115px;left:7%;"><img class="custom-cloud-img" src="${u}" alt="" style="max-width:128px;opacity:0.75;"></div>
      <div class="sky-cloud c4" style="bottom:86px;right:9%;"><img class="custom-cloud-img" src="${u}" alt="" style="max-width:118px;opacity:0.65;"></div>`;
    return;
  }

  const fill = currentTheme === 'dark' ? 'rgba(42, 48, 68, 0.72)' : 'rgba(255, 253, 248, 0.88)';
  const stroke = currentTheme === 'dark' ? 'rgba(180, 170, 220, 0.25)' : 'rgba(130, 165, 148, 0.32)';
  const faceColor = currentTheme === 'dark' ? 'rgba(225, 220, 245, 0.45)' : 'rgba(102, 84, 72, 0.42)';

  let svg = '';
  if (style === 'minimal') {
    svg = `<svg width="152" height="60" viewBox="0 0 152 60"><path d="M18 46h110a13 13 0 0 0 0-26h-4a22 22 0 0 0-42-5 16 16 0 0 0-28 9 12 12 0 0 0-36 22Z" fill="none" stroke="${stroke}" stroke-width="2"/></svg>`;
  } else if (style === 'soft') {
    svg = `<svg width="166" height="72" viewBox="0 0 166 72"><path d="M26 56h108a16 16 0 0 0 2-32 24 24 0 0 0-46-6 18 18 0 0 0-32 9 15 15 0 0 0-32 29Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/></svg>`;
  } else {
    svg = `<svg width="168" height="76" viewBox="0 0 168 76"><path d="M26 58h110a16 16 0 0 0 2-32 24 24 0 0 0-46-6 18 18 0 0 0-32 9 15 15 0 0 0-34 29Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="72" cy="42" r="2.2" fill="${faceColor}"/><circle cx="94" cy="42" r="2.2" fill="${faceColor}"/><ellipse cx="64" cy="46" rx="4" ry="2.2" fill="#F2A6A4" opacity="0.45"/><ellipse cx="102" cy="46" rx="4" ry="2.2" fill="#F2A6A4" opacity="0.45"/><path d="M79 45q4 3 8 0" fill="none" stroke="${faceColor}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }

  el.innerHTML = `
    <div class="sky-cloud" style="top:80px;left:2.5%;">${svg}</div>
    <div class="sky-cloud c2" style="top:134px;right:3%;transform:scale(0.86);">${svg}</div>
    <div class="sky-cloud c3" style="bottom:112px;left:5%;transform:scale(0.74);opacity:0.78;">${svg}</div>
    <div class="sky-cloud c4" style="bottom:74px;right:7%;transform:scale(0.68);opacity:0.7;">${svg}</div>`;
}

function renderMascot(happy = false) {
  const stage = document.getElementById('mascotStage');
  if (!stage) return;

  if (siteConfig.mascotImgUrl) {
    stage.innerHTML = `<img src="${escapeHtml(siteConfig.mascotImgUrl)}" alt="น้องเมฆปุย" style="width:152px;height:152px;object-fit:contain;border-radius:22px;">`;
    return;
  }

  const cloudFill = currentTheme === 'dark' ? '#ECE8FA' : currentTheme === 'light' ? '#FFFFFF' : '#FFFDF7';
  const ink = currentTheme === 'dark' ? '#4C4363' : '#665448';
  const blush = currentTheme === 'dark' ? '#ECA7BE' : '#F4A6A4';
  const stroke = siteConfig.primaryColor || (currentTheme === 'dark' ? '#9C8BCB' : '#6FA88B');
  const eyes = happy
    ? `<path d="M53 84q7-9 14 0M91 84q7-9 14 0" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>`
    : `<circle cx="60" cy="82" r="4.6" fill="${ink}"/><circle cx="98" cy="82" r="4.6" fill="${ink}"/><circle cx="58.4" cy="80" r="1.5" fill="#fff"/><circle cx="96.4" cy="80" r="1.5" fill="#fff"/>`;
  const mouth = happy
    ? `<path d="M73 92q6 9 12 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`
    : `<path d="M73 92q6 5.5 12 0" fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round"/>`;

  let propSvg = '';
  if (currentTheme === 'light') {
    propSvg = `
      <g transform="translate(75,30)">
        <circle cx="0" cy="-6" r="5.5" fill="#F8B8C8"/>
        <circle cx="6" cy="-1.5" r="5.5" fill="#F8B8C8"/>
        <circle cx="-6" cy="-1.5" r="5.5" fill="#F8B8C8"/>
        <circle cx="3.8" cy="4.8" r="5.5" fill="#F8B8C8"/>
        <circle cx="-3.8" cy="4.8" r="5.5" fill="#F8B8C8"/>
        <circle cx="0" cy="0" r="4" fill="#FCE59B"/>
      </g>`;
  } else if (currentTheme === 'dark') {
    propSvg = `
      <path d="M52,44 Q74,10 107,28 Q94,39 98,44 Z" fill="#9E8FD8" stroke="${ink}" stroke-width="2"/>
      <circle cx="109" cy="29" r="6" fill="#FCE59B" stroke="${ink}" stroke-width="1.6"/>`;
  } else {
    propSvg = `
      <path d="M74,35 Q74,20 63,16 Q61,28 74,31 Z" fill="${stroke}" stroke="${ink}" stroke-width="1.6"/>
      <path d="M74,35 Q76,18 87,18 Q88,29 74,31 Z" fill="#8CC9A8" stroke="${ink}" stroke-width="1.6"/>
      <g transform="translate(122,102)">
        <rect x="0" y="0" width="21" height="19" rx="5" fill="${siteConfig.secondaryColor || '#E8997B'}" stroke="${ink}" stroke-width="1.8"/>
        <path d="M21,5 C27,5 27,13 21,13" fill="none" stroke="${ink}" stroke-width="1.8"/>
        <path d="M7,-5 Q9,-10 7,-13 M13,-5 Q15,-10 13,-13" stroke="#C5AA96" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      </g>`;
  }

  stage.innerHTML = `
    <svg viewBox="0 0 160 160" width="160" height="160" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="น้องเมฆปุย ตัวละครก้อนเมฆน่ารัก">
      <ellipse cx="80" cy="138" rx="45" ry="7.5" fill="rgba(89,75,65,.10)"/>
      <g class="cloud-body">
        <path d="M37 120C22 120 12 109 12 95C12 81 22 70 37 68C39 49 55 35 74 35C91 35 105 45 111 60C114 59 117 59 120 59C137 59 149 72 149 88C149 106 136 120 118 120H37Z"
          fill="${cloudFill}" stroke="${stroke}" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M35 112q8 5 16 3" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity=".82"/>
        <ellipse cx="49" cy="92" rx="8.5" ry="5" fill="${blush}" opacity=".68"/>
        <ellipse cx="109" cy="92" rx="8.5" ry="5" fill="${blush}" opacity=".68"/>
        ${eyes}
        ${mouth}
        <path d="M25 80q-5 2-7 7M135 80q5 2 7 7" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>
        ${propSvg}
      </g>
      <path d="M126 36l3 6 6 2-6 2-3 6-2-6-6-2 6-2 2-6Z" fill="#F4CA70" stroke="#D8A94F" stroke-width="1"/>
      <circle cx="30" cy="48" r="3.5" fill="#F3C4B7"/>
      <circle cx="140" cy="54" r="2.5" fill="#C7B9EA"/>
    </svg>`;
}

function pokeMascot(e) {
  const stage = document.getElementById('mascotStage');
  if (!stage) return;
  stage.classList.remove('hop');
  void stage.offsetWidth;
  stage.classList.add('hop');
  renderMascot(true);
  setTimeout(() => renderMascot(false), 900);

  const quotes = siteConfig.customQuotes;
  const pick = quotes[Math.floor(Math.random() * quotes.length)];
  const bubble = document.getElementById('mascotBubble');
  if (bubble) bubble.innerText = pick;

  playTone(587.33, 0.12);
  setTimeout(() => playTone(783.99, 0.14), 70);
  if (e) spawnParticles(e.clientX, e.clientY);
}

// =========================================================
// NAVIGATION & MODALS
// =========================================================
function handleBrandClick() {
  switchView('home');
}

let currentViewName = 'home';
const viewHistory = [];
let boatOpenedFromLobby = false;

function goBackView() {
  if (currentViewName === 'games' && activeGameTab) {
    showGameLobby();
    return;
  }
  if (currentViewName === 'assess') {
    const runner = document.getElementById('quizRunner');
    const result = document.getElementById('quizResult');
    const boarding = document.getElementById('boatBoarding');
    if (runner && runner.style.display !== 'none') {
      runner.style.display = 'none';
      if (boarding) boarding.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (result && result.style.display !== 'none') {
      resetAssessView();
      return;
    }
    if (boarding && boarding.style.display !== 'none' && boatOpenedFromLobby) {
      boatOpenedFromLobby = false;
      resetAssessView();
      return;
    }
  }
  const previousView = viewHistory.pop() || 'home';
  switchView(previousView, true);
}

function ensureViewBackButton(viewName) {
  if (viewName === 'home') return;
  const view = document.getElementById(`view-${viewName}`);
  if (!view || view.querySelector(':scope > .view-back-row')) return;
  const row = document.createElement('div');
  row.className = 'view-back-row';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-soft btn-sm view-back-button';
  button.textContent = '← ย้อนกลับ';
  button.setAttribute('aria-label', 'ย้อนกลับหน้าที่แล้ว');
  button.addEventListener('click', goBackView);
  row.appendChild(button);
  view.insertBefore(row, view.firstChild);
}

function openGamesHub() {
  stopAllTimedGames();
  activeGameTab = null;
  updateGameTabUI();
  switchView('games');
}

function isViewEnabledByControl(viewName) {
  const sc = getSystemControl();
  if (viewName === 'ai' && sc.enableAi === false) return false;
  if (viewName === 'games' && sc.enableGames === false) return false;
  if (viewName === 'stats' && sc.enableStats === false) return false;
  if (viewName === 'support' && sc.enableSupport === false) return false;
  return true;
}

function switchView(viewName, fromHistory = false) {
  if (!isViewEnabledByControl(viewName)) {
    showToast('ฟีเจอร์นี้ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ');
    return;
  }
  const targetView = document.getElementById(`view-${viewName}`);
  if (!targetView) return;
  if (!fromHistory && currentViewName !== viewName) viewHistory.push(currentViewName);
  currentViewName = viewName;
  ensureViewBackButton(viewName);
  if (viewName !== 'games') { stopAllTimedGames(); }
  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewName === 'jar') renderJar();
  if (viewName === 'stats' && typeof renderStats === 'function') renderStats();
  if (viewName === 'journey') renderJourney();
  if (viewName === 'articles') renderArticles();
  if (viewName === 'support') renderMySupportCases();
  if (viewName === 'games') {
    renderCustomGames();
    setTimeout(() => {
      if (activeGameTab === 'bubble') initBubbleGame();
      if (activeGameTab === 'lantern') initLanternCanvas();
    }, 60);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
  playTone(440, 0.07, 'sine', 0.04);
}

function openModal(id) {
  document.getElementById(id)?.classList.add('open');
  if (id === 'authModal') refreshAuthModal();
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

function backdropClose(e, id) {
  if (e.target.id === id) {
    closeModal(id);
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => {
      m.classList.remove('open');
    });
  }
  if (activeQuiz && document.getElementById('quizRunner').style.display !== 'none') {
    if (['1', '2', '3', '4'].includes(e.key)) {
      selectQuizChoice(parseInt(e.key, 10) - 1);
    }
  }
});

// =========================================================
// DAILY MOOD CHECK-IN & FLIP CARD
// =========================================================
function selectMood(score, emoji, label) {
  selectedMoodObj = { score, emoji, label };
  document.querySelectorAll('.mood-btn').forEach(b => {
    b.classList.toggle('selected', parseInt(b.dataset.mood, 10) === score);
  });
  playTone(350 + score * 65, 0.1);
}

function getBangkokDateKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = {};
    parts.forEach(part => { values[part.type] = part.value; });
    return `${values.year}-${values.month}-${values.day}`;
  } catch (error) {
    const bangkokDate = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return bangkokDate.toISOString().slice(0, 10);
  }
}
function saveDailyMood() {
  if (!selectedMoodObj) return showToast('เลือกอารมณ์วันนี้ก่อนนะ');
  const noteInput = document.getElementById('moodNoteInput');
  const note = noteInput ? noteInput.value.trim() : '';
  const data = loadUserData();
  const today = getBangkokDateKey();
  const timeStr = new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });

  data.moods.unshift({
    id: Date.now(),
    date: today,
    time: timeStr,
    ...selectedMoodObj,
    note
  });
  saveUserData(data);
  journeyDemoMoods = null;

  if (noteInput) noteInput.value = '';
  const statusEl = document.getElementById('todayMoodStatus');
  if (statusEl) statusEl.innerText = `จดวันนี้แล้ว · ${selectedMoodObj.label}`;
  showToast('เก็บบันทึกวันนี้ไว้ในเส้นทางใจแล้ว ♡');
  renderJourney();
  if (typeof renderStats === 'function') renderStats();
  playTone(523.25, 0.12);
  setTimeout(() => playTone(659.25, 0.14), 80);
}

function flipDailyCard(e) {
  const card = document.getElementById('dailyFlipCard');
  if (!card) return;
  if (!card.classList.contains('flipped')) {
    const q = siteConfig.customQuotes;
    const textEl = document.getElementById('dailyQuoteText');
    if (textEl) textEl.innerText = q[Math.floor(Math.random() * q.length)];
  }
  card.classList.toggle('flipped');
  playTone(587.33, 0.11);
  if (e) spawnParticles(e.clientX, e.clientY, ['💌', '✨', '💛']);
}

function drawNewQuote(e) {
  if (e) e.stopPropagation();
  const q = siteConfig.customQuotes;
  const textEl = document.getElementById('dailyQuoteText');
  if (textEl) textEl.innerText = q[Math.floor(Math.random() * q.length)];
  const card = document.getElementById('dailyFlipCard');
  if (card) card.classList.add('flipped');
  playTone(659.25, 0.12);
}

// =========================================================
// ASSESSMENTS & HANDCRAFTED BOAT VOYAGE ENGINE
// =========================================================
function renderAssessmentCatalog() {
  const quickEl = document.getElementById('homeQuickCats');
  const gridEl = document.getElementById('assessCategoryGrid');

  if (quickEl) {
    quickEl.innerHTML = ASSESS_CATEGORIES.map(c => `
      <button class="btn btn-soft" style="justify-content:flex-start;padding:12px;" onclick="openBoatBoarding('${c.id}')">
        <span style="font-size:1.25rem;">${c.emoji}</span>
        <span style="font-size:0.84rem;text-align:left;line-height:1.25;">${c.title}</span>
      </button>
    `).join('');
  }

  if (gridEl) {
    gridEl.innerHTML = ASSESS_CATEGORIES.map(c => `
      <div class="card hoverable cat-card">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <div class="cat-emoji">${c.emoji}</div>
            <span class="badge">8 ข้อ • สรุปตัวตน</span>
          </div>
          <h4>${c.title}</h4>
          <p style="font-size:0.86rem;color:var(--text-muted);margin-top:6px;">${c.desc}</p>
        </div>
        <button class="btn btn-soft btn-sm" style="width:100%;" onclick="openBoatBoarding('${c.id}')">ลงเรือสำรวจหมวดนี้ →</button>
      </div>
    `).join('');
  }
}

function renderBoatPickerControls() {
  const styleGrid = document.getElementById('boatStyleGrid');
  const colorRow = document.getElementById('hullColorRow');
  if (styleGrid) {
    styleGrid.innerHTML = BOAT_MODELS.map(m => `
      <button type="button" class="boat-style-btn ${selectedBoatModel === m.id ? 'active' : ''}" onclick="selectBoatStyle('${m.id}')">
        <span class="boat-thumb">${buildBoatSVG(m.id, '', selectedHullColor, { showName: false, uid: 'thumb_' + m.id })}</span>
        <span>${m.name}</span>
        <span class="boat-sub">${m.sub}</span>
      </button>
    `).join('');
  }
  if (colorRow) {
    colorRow.innerHTML = BOAT_HULL_COLORS.map(c => `
      <button type="button" class="hull-swatch ${selectedHullColor === c.hex ? 'active' : ''}"
              style="background:${c.hex};" title="${c.name}" onclick="selectHullColor('${c.hex}')"></button>
    `).join('') + `<span style="font-size:0.78rem;color:var(--text-muted);margin-left:4px;">${getHullPalette(selectedHullColor).name}</span>`;
  }
}

function openBoatBoarding(catId) {
  boatOpenedFromLobby = (currentViewName === 'assess' && document.getElementById('assessLobby')?.style.display !== 'none');
  switchView('assess');
  pendingQuizCatId = catId;

  let routeLabel = 'เส้นทางรวม 5 ด้าน (35 ข้อ)';
  if (catId !== 'combined' && catId !== 'combined35') {
    const cat = ASSESS_CATEGORIES.find(c => c.id === catId);
    if (!cat) return;
    routeLabel = `${cat.routeName || cat.title} (8 ข้อ)`;
  }
  document.getElementById('boardingRouteBadge').innerText = routeLabel;

  const capInput = document.getElementById('captainNameInput');
  const boatInput = document.getElementById('boatNameInput');
  if (currentUser && !capInput.value.trim()) {
    capInput.value = currentUser.name;
  }
  if (!boatInput.value.trim()) {
    boatInput.value = RANDOM_BOAT_NAMES[Math.floor(Math.random() * RANDOM_BOAT_NAMES.length)];
  }
  renderBoatPickerControls();
  updateBoatPreview();

  document.getElementById('assessLobby').style.display = 'none';
  document.getElementById('quizRunner').style.display = 'none';
  document.getElementById('quizResult').style.display = 'none';
  document.getElementById('boatBoarding').style.display = 'block';
  playTone(493.88, 0.12);
}

function selectBoatStyle(modelId) {
  selectedBoatModel = modelId;
  renderBoatPickerControls();
  updateBoatPreview();
  playTone(587.33, 0.09);
}

function selectHullColor(hex) {
  selectedHullColor = hex;
  renderBoatPickerControls();
  updateBoatPreview();
  playTone(523.25, 0.08);
}

function randomizeBoatName() {
  const pick = RANDOM_BOAT_NAMES[Math.floor(Math.random() * RANDOM_BOAT_NAMES.length)];
  document.getElementById('boatNameInput').value = pick;
  updateBoatPreview();
  playTone(659.25, 0.1);
}

function updateBoatPreview() {
  const bName = document.getElementById('boatNameInput').value.trim() || 'สายลม';
  const slot = document.getElementById('pierBoatSlot');
  if (slot) {
    // Keep the preview boat at its natural 240x144 size so it stays centered
    // inside the 760px pier illustration instead of expanding to the full SVG.
    const boatSvg = buildBoatSVG(selectedBoatModel, bName, selectedHullColor, { showName: true, uid: 'pier' })
      .replace('width="100%" height="100%"', 'width="296" height="178"');
    slot.innerHTML = boatSvg;
  }
}

function launchBoatVoyage(e) {
  const captainName = document.getElementById('captainNameInput').value.trim() || (currentUser ? currentUser.name : 'นักเดินทาง');
  const boatName = document.getElementById('boatNameInput').value.trim() || 'สายลม';
  const catId = pendingQuizCatId || 'combined';
  const modelMeta = BOAT_MODELS.find(m => m.id === selectedBoatModel) || BOAT_MODELS[0];

  if (catId === 'combined' || catId === 'combined35') {
    activeQuiz = {
      id: 'combined',
      title: 'แบบสำรวจใจรวม 5 ด้าน (35 ข้อ)',
      isCombined: true,
      questions: COMBINED_35_QUESTIONS,
      answers: new Array(COMBINED_35_QUESTIONS.length).fill(null),
      index: 0,
      captainName,
      boatName,
      boatModel: selectedBoatModel,
      boatModelName: modelMeta.name,
      hullColor: selectedHullColor
    };
  } else {
    const cat = ASSESS_CATEGORIES.find(c => c.id === catId);
    if (!cat) return;
    activeQuiz = {
      id: cat.id,
      title: cat.title,
      isCombined: false,
      questions: cat.questions.map(text => ({ text })),
      answers: new Array(cat.questions.length).fill(null),
      index: 0,
      captainName,
      boatName,
      boatModel: selectedBoatModel,
      boatModelName: modelMeta.name,
      hullColor: selectedHullColor
    };
  }

  document.getElementById('boatBoarding').style.display = 'none';
  document.getElementById('quizResult').style.display = 'none';
  document.getElementById('quizRunner').style.display = 'block';
  document.getElementById('sailingBoatActor').innerHTML = buildBoatSVG(
    activeQuiz.boatModel, activeQuiz.boatName, activeQuiz.hullColor, { showName: true, uid: 'sail' }
  );
  document.getElementById('voyageCaptainTag').innerText = `ผู้เดินทาง: ${activeQuiz.captainName} • เรือ${activeQuiz.boatName}`;

  playTone(392, 0.14);
  setTimeout(() => playTone(523.25, 0.18), 110);
  renderQuizQuestion();
}

function spawnWaterRipple(e) {
  const svg = document.getElementById('voyageSvg');
  const layer = document.getElementById('waterRipplesLayer');
  if (!svg || !layer) return;
  const rect = svg.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * 800;
  const y = ((e.clientY - rect.top) / rect.height) * 235;
  if (y < 142) return; // only ripples on water

  const el = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
  el.setAttribute('cx', x.toFixed(1));
  el.setAttribute('cy', y.toFixed(1));
  el.setAttribute('rx', '4');
  el.setAttribute('ry', '1.5');
  el.setAttribute('class', 'click-ripple');
  layer.appendChild(el);
  playTone(620 + Math.random() * 140, 0.11, 'sine', 0.04);
  setTimeout(() => el.remove(), 1150);
}

function updateVoyageVisuals(idx, total) {
  const ratio = total <= 1 ? 1 : idx / (total - 1);

  // Smooth horizontal sailing progress (4% -> 62% so boat stops cleanly before lighthouse dock)
  const leftPct = Math.round(4 + ratio * 58);
  document.getElementById('sailingBoatActor').style.left = `${leftPct}%`;

  // Parallax mountain/hill & destination island glide
  const farEl = document.getElementById('parallaxFar');
  const midEl = document.getElementById('parallaxMid');
  const harborEl = document.getElementById('destHarborGroup');
  if (farEl) farEl.setAttribute('transform', `translate(${(-ratio * 42).toFixed(1)}, 0)`);
  if (midEl) midEl.setAttribute('transform', `translate(${(-ratio * 95).toFixed(1)}, 0)`);
  if (harborEl) harborEl.setAttribute('transform', `translate(${((1 - ratio) * 115).toFixed(1)}, 0)`);

  // Sky & water palette transition
  const pIdx = ratio < 0.28 ? 0 : ratio < 0.58 ? 1 : ratio < 0.84 ? 2 : 3;
  const pal = SKY_PALETTES[pIdx];
  document.getElementById('skyStopTop')?.setAttribute('stop-color', pal.top);
  document.getElementById('skyStopMid')?.setAttribute('stop-color', pal.mid);
  document.getElementById('skyStopBot')?.setAttribute('stop-color', pal.bot);
  document.getElementById('waterStopTop')?.setAttribute('stop-color', pal.wTop);
  document.getElementById('waterStopBot')?.setAttribute('stop-color', pal.wBot);
  document.getElementById('voyageSunCore')?.setAttribute('fill', pal.sunColor);
  document.getElementById('voyageSunGroup')?.setAttribute('transform', `translate(${pal.sunX}, ${pal.sunY})`);
  document.getElementById('waterReflectionGroup')?.setAttribute('transform', `translate(${pal.sunX}, 0)`);
  document.getElementById('voyageStarsGroup')?.setAttribute('opacity', pal.stars);

  // Landmark label
  const lmIdx = Math.min(VOYAGE_LANDMARKS.length - 1, Math.floor(ratio * VOYAGE_LANDMARKS.length));
  document.getElementById('voyageLandmarkPill').innerText = VOYAGE_LANDMARKS[lmIdx];

  // Grounded, natural companion commentary
  const cap = activeQuiz.captainName;
  const boat = activeQuiz.boatName;
  let msg = '';
  if (idx === 0) {
    msg = `เรือ "${boat}" ออกจากท่าแล้ว ค่อยๆ ตอบตามความรู้สึกจริงได้เลยนะ ${cap}`;
  } else if (ratio < 0.35) {
    msg = `น้ำยังนิ่งอยู่เลย พายไปเรื่อยๆ ไม่ต้องรีบนะ ${cap}`;
  } else if (ratio < 0.65) {
    msg = `ลอยมาถึงกลางทางแล้ว ถ้าคำถามข้อไหนทำให้คิดเยอะ พักหายใจสักนิดก่อนตอบก็ได้`;
  } else if (ratio < 0.9) {
    msg = `ฟ้าเริ่มเปลี่ยนสีแล้ว เรือ "${boat}" ใกล้จะเห็นประภาคารปลายทางแล้วนะ`;
  } else {
    msg = `เห็นท่าเรือข้างหน้าแล้ว ตอบข้อสุดท้ายแล้วมาดูสรุปกันว่า ${cap} เป็นคนแบบไหน`;
  }
  document.getElementById('voyageCompanionMsg').innerText = msg;
}

function renderQuizQuestion() {
  const q = activeQuiz.questions[activeQuiz.index];
  const total = activeQuiz.questions.length;
  const pct = Math.max(4, Math.round(((activeQuiz.index + 1) / total) * 100));

  document.getElementById('quizBadge').innerText = q.domain ? `${activeQuiz.title} • ${q.domain}` : activeQuiz.title;
  document.getElementById('quizCounter').innerText = `ข้อที่ ${activeQuiz.index + 1} / ${total}`;
  document.getElementById('quizProgressFill').style.width = `${pct}%`;
  document.getElementById('quizQuestionText').innerText = `${activeQuiz.index + 1}. ${q.text}`;

  updateVoyageVisuals(activeQuiz.index, total);

  const savedAns = activeQuiz.answers[activeQuiz.index];
  document.getElementById('quizChoices').innerHTML = CHOICES_TH.map((ch, idx) => `
    <button class="choice-btn ${savedAns === ch.score ? 'selected' : ''}" onclick="selectQuizChoice(${idx})">
      <span>${ch.label}</span>
      <span class="key-hint">${idx + 1}</span>
    </button>
  `).join('');
}

function selectQuizChoice(choiceIdx) {
  activeQuiz.answers[activeQuiz.index] = CHOICES_TH[choiceIdx].score;
  playTone(440 + choiceIdx * 55, 0.09);

  // Gentle rowing surge on the illustrated boat
  const bobEl = document.getElementById('bob_sail');
  if (bobEl) {
    bobEl.classList.remove('surge');
    void bobEl.getBoundingClientRect();
    bobEl.classList.add('surge');
  }

  if (activeQuiz.index < activeQuiz.questions.length - 1) {
    activeQuiz.index++;
    renderQuizQuestion();
  } else {
    finishQuiz();
  }
}

function prevQuizQuestion() {
  if (activeQuiz.index > 0) {
    activeQuiz.index--;
    renderQuizQuestion();
  }
}

function cancelQuiz() {
  activeQuiz = null;
  resetAssessView();
}

function resetAssessView() {
  document.getElementById('boatBoarding').style.display = 'none';
  document.getElementById('quizRunner').style.display = 'none';
  document.getElementById('quizResult').style.display = 'none';
  document.getElementById('assessLobby').style.display = 'block';
}

function determineSoulArchetype(quiz, pct, domainMap) {
  if (pct <= 22) return PERSONALITY_ARCHETYPES.sunbeam;
  if (pct >= 80) return PERSONALITY_ARCHETYPES.braveharbor;

  if (!quiz.isCombined) {
    if (pct <= 40) return PERSONALITY_ARCHETYPES.breeze;
    const mapByCat = {
      depression: PERSONALITY_ARCHETYPES.dreamer,
      anxiety: PERSONALITY_ARCHETYPES.navigator,
      burnout: PERSONALITY_ARCHETYPES.torchbearer,
      social: PERSONALITY_ARCHETYPES.tendershell,
      sleep: PERSONALITY_ARCHETYPES.stargazer,
      selfesteem: PERSONALITY_ARCHETYPES.perfectionist
    };
    return mapByCat[quiz.id] || PERSONALITY_ARCHETYPES.breeze;
  }

  if (pct <= 36) return PERSONALITY_ARCHETYPES.breeze;
  let topDomain = '';
  let topScore = -1;
  Object.entries(domainMap).forEach(([dom, val]) => {
    if (val.score > topScore) {
      topScore = val.score;
      topDomain = dom;
    }
  });

  if (topDomain === 'ภาวะซึมเศร้า') return PERSONALITY_ARCHETYPES.dreamer;
  if (topDomain === 'ความวิตกกังวล') return PERSONALITY_ARCHETYPES.navigator;
  if (topDomain === 'เครียด/หมดไฟเรียน') return PERSONALITY_ARCHETYPES.torchbearer;
  if (topDomain === 'เพื่อน/ความมั่นใจ') return PERSONALITY_ARCHETYPES.tendershell;
  if (topDomain === 'การนอน/พลังชีวิต') return PERSONALITY_ARCHETYPES.stargazer;
  return PERSONALITY_ARCHETYPES.perfectionist;
}

function finishQuiz() {
  const totalScore = activeQuiz.answers.reduce((a, b) => a + (b || 0), 0);
  const maxScore = activeQuiz.questions.length * 3;
  const pct = Math.round((totalScore / maxScore) * 100);

  const domainMap = {};
  if (activeQuiz.isCombined) {
    activeQuiz.questions.forEach((q, idx) => {
      if (!domainMap[q.domain]) domainMap[q.domain] = { score: 0, max: 0 };
      domainMap[q.domain].score += activeQuiz.answers[idx] || 0;
      domainMap[q.domain].max += 3;
    });
  }

  const archetype = determineSoulArchetype(activeQuiz, pct, domainMap);

  let stage, stageColor, summary, advice;
  if (pct <= 25) {
    stage = 'แนวโน้มที่ 1: ความรู้สึกโดยรวมค่อนข้างสมดุล';
    stageColor = '#5EA67F';
    summary = 'คำตอบครั้งนี้สะท้อนว่าคุณรายงานความรู้สึกหนักใจในระดับไม่มากนัก แต่ผลนี้ไม่สามารถยืนยันสุขภาพใจหรือใช้ตัดความเป็นไปได้ของปัญหาใดๆ ได้';
    advice = [
      'รักษาวินัยการนอนหลับและเวลาพักผ่อนให้สม่ำเสมอ',
      'บันทึกเรื่องดีๆ ประจำวันลงในขวดระบายใจเพื่อเก็บไว้ทบทวน',
      'แบ่งปันเวลาทำกิจกรรมที่ชอบกับเพื่อนหรือครอบครัว'
    ];
  } else if (pct <= 50) {
    stage = 'แนวโน้มที่ 2: อาจมีความเหนื่อยล้าหรือกังวลบางส่วน';
    stageColor = '#D99B38';
    summary = 'ใจเริ่มส่งสัญญาณว่ามีความกังวลหรือความล้าสะสมบางส่วน ยังดูแลให้ดีขึ้นได้ด้วยการพักใจและปรับสมดุลชีวิต';
    advice = [
      'ลองแบ่งเวลาพัก 10–15 นาทีทุกวันที่ไม่ต้องคิดเรื่องเรียนหรือคะแนน',
      'ลองลดแสงหน้าจอและจัดมุมพักผ่อนให้สบายก่อนนอน',
      'ลองเขียนความในใจลงใน "ขวดระบายใจ" หรือพูดคุยกับเพื่อนที่ไว้ใจ'
    ];
  } else if (pct <= 75) {
    stage = 'แนวโน้มที่ 3: อาจกำลังแบกรับหลายเรื่อง ควรหาคนรับฟัง';
    stageColor = '#DF7A57';
    summary = 'คำตอบครั้งนี้สะท้อนว่าคุณอาจกำลังเผชิญหลายเรื่องที่หนักใจ และอาจเริ่มกระทบการเรียนหรือการพักผ่อน ลองหาคนที่ไว้ใจมารับฟังนะ';
    advice = [
      'ลองเปิดใจคุยกับผู้ใหญ่ที่ไว้ใจ พ่อแม่ หรือผู้ใหญ่ที่ไว้ใจ (ใช้ประโยคเริ่มต้นด้านล่างได้เลย)',
      'ลดความคาดหวังที่ตึงเกินไปกับตัวเองชั่วคราว โฟกัสแค่สิ่งที่จำเป็นจริงๆ',
      'เข้ามาคุยระบายกับเพื่อน AI หรือโทรปรึกษาสายด่วน 1323 ได้ฟรีและเป็นความลับ'
    ];
  } else {
    stage = 'แนวโน้มที่ 4: ควรขอคำปรึกษาจากผู้ใหญ่หรือผู้เชี่ยวชาญ';
    stageColor = '#D95F69';
    summary = 'คำตอบครั้งนี้สะท้อนว่าคุณอาจกำลังรู้สึกหนักมาก ควรชวนผู้ใหญ่ที่ไว้ใจหรือผู้เชี่ยวชาญมาช่วยดูแล ไม่จำเป็นต้องรับมือเพียงลำพัง';
    advice = [
      'แนะนำอย่างยิ่งให้ปรึกษาผู้ใหญ่ที่ไว้ใจ นักจิตวิทยา หรือสายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)',
      'บอกคนที่ไว้ใจสัก 1 คนว่าช่วงนี้เรากำลังไม่ไหว เพื่อไม่ให้ต้องสู้คนเดียว',
      'งดการโทษตัวเอง อาการทางใจรักษาและดูแลให้ดีขึ้นได้เหมือนอาการป่วยทางกาย'
    ];
  }

  const data = loadUserData();
  const domainPcts = activeQuiz.isCombined
    ? Object.fromEntries(Object.entries(domainMap).map(([k, v]) => [k, v.max > 0 ? Math.round((v.score / v.max) * 100) : 0]))
    : null;
  data.tests.unshift({
    id: Date.now(),
    dateKey: getBangkokDateKey(),
    date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }),
    title: activeQuiz.title,
    boat: `${activeQuiz.boatModelName} "${activeQuiz.boatName}"`,
    archetype: archetype.title,
    totalScore,
    maxScore,
    domains: domainPcts,
    pct,
    stage
  });
  saveUserData(data);
  if (typeof renderStats === 'function') renderStats();

  // Render Keepsake Boat + Archetype Summary
  document.getElementById('arrivalBannerBadge').innerText = `เรือ "${activeQuiz.boatName}" เทียบท่าอย่างปลอดภัยแล้ว`;
  document.getElementById('archetypeKeepsake').innerHTML = `
    <div style="width:100%;height:100%;background:linear-gradient(180deg,#EEDCC9 0%,#F7EFE2 56%,#78ABC0 56%,#56889F 100%);display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px;">
      <div style="width:180px;height:110px;">${buildBoatSVG(activeQuiz.boatModel, activeQuiz.boatName, activeQuiz.hullColor, { showName: true, uid: 'keep' })}</div>
    </div>`;
  document.getElementById('archetypeIntroLabel').innerText = `สรุปตัวตนของ "${activeQuiz.captainName}" จากการเดินทางครั้งนี้`;
  document.getElementById('archetypeTitle').innerText = archetype.title;
  document.getElementById('archetypeTraits').innerHTML = archetype.traits.map(tr => `<span class="trait-chip">${tr}</span>`).join('');
  document.getElementById('archetypePortrait').innerText = archetype.portrait;
  document.getElementById('archetypeStrength').innerText = archetype.strength;
  document.getElementById('archetypeHeartNeed').innerText = archetype.heartNeed;

  document.getElementById('quizRunner').style.display = 'none';
  document.getElementById('quizResult').style.display = 'block';
  document.getElementById('resultTitle').innerText = `ผลคัดกรอง: ${activeQuiz.title}`;

  const pill = document.getElementById('resultStagePill');
  pill.innerText = `${stage} (${pct}%)`;
  pill.style.background = `${stageColor}22`;
  pill.style.color = stageColor;
  document.getElementById('resultSummary').innerText = summary;

  const domainChart = document.getElementById('resultDomainChart');
  if (activeQuiz.isCombined) {
    domainChart.style.display = 'block';
    document.getElementById('domainBarsContainer').innerHTML = Object.entries(domainMap).map(([name, val]) => {
      const dp = Math.round((val.score / val.max) * 100);
      const col = dp <= 25 ? '#5EA67F' : dp <= 50 ? '#D99B38' : dp <= 75 ? '#DF7A57' : '#D95F69';
      return `
        <div class="domain-bar-row">
          <div class="domain-bar-top"><strong>${name}</strong><span>${dp}%</span></div>
          <div class="domain-bar-bg"><div class="domain-bar-fill" style="width:${dp}%;background:${col};"></div></div>
        </div>`;
    }).join('');
  } else {
    domainChart.style.display = 'none';
  }

  const quizIdToDomain = {
    depression: 'ภาวะซึมเศร้า',
    anxiety: 'ความวิตกกังวล',
    burnout: 'เครียด/หมดไฟเรียน',
    social: 'เพื่อน/ความมั่นใจ',
    selfesteem: 'เพื่อน/ความมั่นใจ',
    sleep: 'การนอน/พลังชีวิต'
  };
  const topDomain = Object.entries(domainMap).sort((a,b) => (b[1].score / b[1].max) - (a[1].score / a[1].max))[0]?.[0]
    || quizIdToDomain[activeQuiz.id]
    || '';
  const nextSteps = {
    'ภาวะซึมเศร้า': {
      title: 'เริ่มจากระบายสิ่งที่ค้างอยู่ในใจ',
      text: 'กดเปิดขวดโหลระบายใจ เลือกสีแทนอารมณ์ แล้วเขียนว่าเกิดอะไรขึ้นและตอนนี้อยากให้ใครช่วยอะไร ไม่ต้องเขียนให้สวย หากความรู้สึกหนักต่อเนื่องหรือกระทบชีวิตประจำวัน ให้บอกคนที่ไว้ใจและขอให้ช่วยพาไปพบผู้เชี่ยวชาญ',
      view: 'jar',
      actions: [
        { label: 'เปิดขวดโหลระบายใจ เลือกสีแทนอารมณ์ตอนนี้', dest: 'ขวดระบายใจ', view: 'jar', jarTag: 'เศร้า' },
        { label: 'เล่าสิ่งที่ค้างในใจกับเพื่อน AI ใจอุ่น', dest: 'เพื่อน AI', view: 'ai', aiTopic: 'sad' },
        { label: 'ส่งคำขอพูดคุยหรือขอความช่วยเหลือกับทีมดูแล', dest: 'ช่วยเหลือ', view: 'support' }
      ]
    },
    'ความวิตกกังวล': {
      title: 'ค่อยๆ แยกเรื่องที่กังวลออกจากกัน',
      text: 'เปิดขวดโหลระบายใจ เขียนเรื่องที่กำลังกังวลทีละเรื่อง แยกว่าเรื่องไหนทำอะไรได้ในวันนี้ แล้วเลือกทำเพียงหนึ่งอย่างที่ใช้เวลาไม่เกิน 10 นาที หากความกังวลรบกวนชีวิตมาก ให้ติดต่อคนที่ไว้ใจหรือโทร 1323',
      view: 'jar',
      actions: [
        { label: 'เปิดขวดโหลระบายใจ แยกเรื่องที่กังวลทีละเรื่อง', dest: 'ขวดระบายใจ', view: 'jar', jarTag: 'กังวล' },
        { label: 'ปล่อยโคมลอยทิ้งความกังวลให้ใจเบาลง', dest: 'ปล่อยโคมลอย', view: 'games', gameTab: 'lantern' },
        { label: 'คุยเรียงลำดับความคิดกับเพื่อน AI', dest: 'เพื่อน AI', view: 'ai', aiTopic: 'anxious' }
      ]
    },
    'เครียด/หมดไฟเรียน': {
      title: 'พักสมองก่อน แล้วค่อยจัดการงานทีละชิ้น',
      text: 'กดไปหน้าเกม เลือกเกมสั้นๆ หรือวาดรูปเพื่อพักประมาณ 5–10 นาที จากนั้นกลับมาเขียนงานที่ค้างและเลือกงานที่จำเป็นที่สุดเพียงหนึ่งงาน เริ่มจากทำ 10 นาทีแรก',
      view: 'games',
      actions: [
        { label: 'เปิดหน้าเกมเพื่อพักสมอง 5–10 นาที', dest: 'เกมพักใจ', view: 'games' },
        { label: 'ผ่อนคลายด้วยกระดานวาดเมฆระบายใจ', dest: 'เกมวาดรูป', view: 'games', gameTab: 'doodle' },
        { label: 'ปรึกษาเรื่องเรียนหนักหรือหมดไฟกับเพื่อน AI', dest: 'เพื่อน AI', view: 'ai', aiTopic: 'study' }
      ]
    },
    'เพื่อน/ความมั่นใจ': {
      title: 'เริ่มจากฟังเสียงตัวเองโดยไม่ตัดสิน',
      text: 'เปิดขวดโหลระบายใจ เขียนเหตุการณ์ที่ทำให้ไม่สบายใจ ต่อด้วยสิ่งที่อยากพูดหรืออยากให้เปลี่ยน หากพร้อม ลองเล่าให้คนที่ไว้ใจฟังและขอให้เขารับฟังก่อน',
      view: 'jar',
      actions: [
        { label: 'เปิดขวดโหลระบายใจ เขียนสิ่งที่อยากพูดออกมา', dest: 'ขวดระบายใจ', view: 'jar', jarTag: 'หงุดหงิด' },
        { label: 'เล่าเรื่องเพื่อนหรือความสัมพันธ์กับเพื่อน AI', dest: 'เพื่อน AI', view: 'ai', aiTopic: 'friends' },
        { label: 'ส่งข้อความขอคำแนะนำจากทีมดูแล', dest: 'ช่วยเหลือ', view: 'support' }
      ]
    },
    'การนอน/พลังชีวิต': {
      title: 'ทำช่วงก่อนนอนให้เบาลง',
      text: 'จดสิ่งที่ค้างในหัวลงขวดโหล พักจากหน้าจอก่อนนอน แล้วเลือกกิจกรรมสงบๆ เช่น อ่านหนังสือเบาๆ หรือฟังเสียงธรรมชาติ พยายามเข้านอนและตื่นให้ใกล้เคียงเวลาเดิม',
      view: 'jar',
      actions: [
        { label: 'จดเรื่องค้างใจลงขวดโหลก่อนพักผ่อน', dest: 'ขวดระบายใจ', view: 'jar', jarTag: 'เหนื่อย' },
        { label: 'ดีดคาลิมบาเสียงนุ่มๆ ช่วยให้ผ่อนคลายก่อนนอน', dest: 'คาลิมบาใจอุ่น', view: 'games', gameTab: 'kalimba' },
        { label: 'เช็กอินอารมณ์และอาการนอนไม่หลับในหน้าสถิติ', dest: 'สถิติอารมณ์', view: 'stats' }
      ]
    }
  };
  const next = nextSteps[topDomain] || {
    title: 'เริ่มจากสิ่งที่ทำได้ในตอนนี้',
    text: 'เปิดขวดโหลระบายใจ เขียนสิ่งที่กำลังรู้สึก แล้วเลือกหนึ่งเรื่องเล็กๆ ที่อยากดูแลตัวเองในวันนี้',
    view: 'jar',
    actions: [
      { label: 'เปิดขวดโหลระบายใจ เขียนความรู้สึกตอนนี้', dest: 'ขวดระบายใจ', view: 'jar', jarTag: 'เรื่องดีๆ' },
      { label: 'บันทึกอารมณ์วันนี้ลงในหน้าสถิติ', dest: 'สถิติอารมณ์', view: 'stats' },
      { label: 'พักใจสั้นๆ ด้วยมินิเกมเบาใจ', dest: 'เกมพักใจ', view: 'games' }
    ]
  };
  window.jaiOonRecommendedActions = next.actions;
  document.getElementById('resultAdviceList').innerHTML = next.actions.map((item, index) => `
    <button type="button" class="choice-btn result-advice-btn" onclick="openRecommendedAction(${index})">
      <span class="result-advice-num" aria-hidden="true">${index + 1}</span>
      <span class="result-advice-label">${escapeHtml(item.label)}</span>
      <span class="result-advice-dest">${escapeHtml(item.dest)} →</span>
    </button>
  `).join('');
  const nextTitle = document.getElementById('resultNextTitle');
  const nextText = document.getElementById('resultNextText');
  const nextButton = document.getElementById('resultNextButton');
  if (nextTitle) nextTitle.innerText = next.title;
  if (nextText) nextText.innerText = next.text;
  if (nextButton) { nextButton.innerText = next.view === 'games' ? 'ไปพักใจกับเกม →' : 'เปิดขวดโหลระบายใจ →'; nextButton.dataset.targetView = next.view; }
  window.jaiOonRecommendedView = next.view;

  playTone(523.25, 0.14);
  setTimeout(() => playTone(659.25, 0.16), 90);
  setTimeout(() => playTone(783.99, 0.22), 190);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openRecommendedAction(index) {
  const action = (window.jaiOonRecommendedActions || [])[index];
  if (!action) return;
  if (!isViewEnabledByControl(action.view)) {
    showToast('ฟีเจอร์นี้ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ');
    return;
  }
  if (action.view === 'games') {
    if (action.gameTab) {
      switchView('games');
      switchGameTab(action.gameTab);
    } else {
      openGamesHub();
    }
    return;
  }
  if (action.view === 'jar') {
    switchView('jar');
    renderJar();
    if (action.jarTag) {
      const tagBtn = document.querySelector(`#jarTagSelector .jar-tag-btn[data-tag="${action.jarTag}"]`);
      if (tagBtn && typeof selectJarTag === 'function') selectJarTag(tagBtn);
    }
    setTimeout(() => {
      const input = document.getElementById('jarNoteInput');
      if (input) {
        try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); }
      }
    }, 180);
    return;
  }
  if (action.view === 'ai') {
    switchView('ai');
    if (action.aiTopic && typeof selectAiTopic === 'function') selectAiTopic(action.aiTopic);
    return;
  }
  switchView(action.view || 'jar');
}

function goToRecommendedSupport() {
  const target = window.jaiOonRecommendedView || 'jar';
  switchView(target);
  if (target === 'jar') renderJar();
  if (target === 'games') renderCustomGames();
}

function wipeAllSessionData() {
  if (!confirm('ต้องการล้างข้อมูลการประเมิน อารมณ์ และประวัติส่วนตัวในเครื่องนี้ทั้งหมดใช่ไหม?')) return;
  safeRemoveStorage(getUserBucketKey());
  activeQuiz = null;
  resetAssessView();
  renderJar();
  renderJourney();
  if (typeof renderStats === 'function') renderStats();
  const moodEl = document.getElementById('todayMoodStatus');
  if (moodEl) moodEl.innerText = 'ยังไม่ได้บันทึกวันนี้';
  switchView('home');
  showToast('ล้างข้อมูลส่วนตัวทั้งหมดเรียบร้อยแล้ว 🧹');
}

// =========================================================
// WORRY JAR (10 Artisan Crystal Glass Bottles + Glass Tints + Real 2D Gravity Physics Marbles)
// =========================================================
const JAR_SHAPES = ['classic', 'potion', 'teardrop', 'crystal', 'tall', 'heart', 'star', 'cat', 'moon', 'vintage'];
const JAR_TINTS = {
  clear: {
    name: 'แก้วใสคริสตัล',
    backA: 'rgba(255,255,255,0.68)', backB: 'rgba(232,246,255,0.22)', backC: 'rgba(255,244,250,0.14)', backD: 'rgba(220,238,254,0.44)',
    frontL: 'rgba(255,255,255,0.58)', frontM: 'rgba(255,255,255,0.03)', frontR: 'rgba(240,248,255,0.48)',
    rimLight: 'rgba(148,180,208,0.78)', rimDark: 'rgba(206,226,252,0.56)',
    baseGlow: 'rgba(218,238,255,0.54)', prismA: 'rgba(255,210,236,0.34)', prismB: 'rgba(195,235,255,0.34)'
  },
  rose: {
    name: 'แก้วใสอมชมพูโรส',
    backA: 'rgba(255,246,250,0.72)', backB: 'rgba(255,212,232,0.28)', backC: 'rgba(255,232,242,0.16)', backD: 'rgba(248,196,222,0.42)',
    frontL: 'rgba(255,244,249,0.56)', frontM: 'rgba(255,220,236,0.04)', frontR: 'rgba(255,228,242,0.46)',
    rimLight: 'rgba(214,132,168,0.78)', rimDark: 'rgba(248,186,216,0.56)',
    baseGlow: 'rgba(255,204,228,0.58)', prismA: 'rgba(255,190,224,0.42)', prismB: 'rgba(255,234,196,0.32)'
  },
  sky: {
    name: 'แก้วใสอมฟ้าคราม',
    backA: 'rgba(246,252,255,0.72)', backB: 'rgba(192,232,255,0.28)', backC: 'rgba(224,244,255,0.16)', backD: 'rgba(176,222,250,0.42)',
    frontL: 'rgba(246,252,255,0.56)', frontM: 'rgba(195,234,255,0.04)', frontR: 'rgba(218,242,255,0.48)',
    rimLight: 'rgba(110,168,214,0.78)', rimDark: 'rgba(168,218,252,0.56)',
    baseGlow: 'rgba(182,226,255,0.56)', prismA: 'rgba(178,236,255,0.42)', prismB: 'rgba(222,208,255,0.32)'
  },
  gold: {
    name: 'แก้วใสอมทองแชมเปญ',
    backA: 'rgba(255,253,242,0.74)', backB: 'rgba(255,234,180,0.26)', backC: 'rgba(255,246,216,0.15)', backD: 'rgba(250,220,152,0.42)',
    frontL: 'rgba(255,252,238,0.58)', frontM: 'rgba(255,236,184,0.04)', frontR: 'rgba(255,240,200,0.46)',
    rimLight: 'rgba(206,164,86,0.76)', rimDark: 'rgba(248,218,148,0.56)',
    baseGlow: 'rgba(255,232,168,0.58)', prismA: 'rgba(255,226,154,0.42)', prismB: 'rgba(255,212,228,0.30)'
  }
};

const MARBLE_PALETTES = {
  'เศร้า':    { light: 'rgba(210, 236, 255, 0.92)', mid: 'rgba(116, 178, 232, 0.80)', deep: 'rgba(62, 128, 194, 0.90)', glow: 'rgba(155, 215, 255, 0.65)', rim: 'rgba(42, 92, 148, 0.42)', floor: 'rgba(104, 174, 234, 0.24)' },
  'กังวล':    { light: 'rgba(236, 224, 255, 0.92)', mid: 'rgba(176, 144, 236, 0.80)', deep: 'rgba(122, 86, 200, 0.90)', glow: 'rgba(216, 194, 255, 0.65)', rim: 'rgba(84, 54, 148, 0.42)', floor: 'rgba(168, 134, 234, 0.24)' },
  'เหนื่อย':   { light: 'rgba(255, 232, 220, 0.92)', mid: 'rgba(244, 166, 134, 0.82)', deep: 'rgba(214, 114, 78, 0.90)', glow: 'rgba(255, 206, 180, 0.65)', rim: 'rgba(155, 72, 42, 0.40)', floor: 'rgba(242, 154, 118, 0.24)' },
  'หงุดหงิด': { light: 'rgba(255, 222, 232, 0.92)', mid: 'rgba(242, 136, 162, 0.82)', deep: 'rgba(208, 82, 116, 0.90)', glow: 'rgba(255, 192, 210, 0.65)', rim: 'rgba(150, 48, 76, 0.40)', floor: 'rgba(240, 122, 154, 0.24)' },
  'เรื่องดีๆ': { light: 'rgba(255, 248, 208, 0.94)', mid: 'rgba(248, 208, 96, 0.82)',  deep: 'rgba(218, 160, 44, 0.90)', glow: 'rgba(255, 238, 160, 0.70)', rim: 'rgba(156, 108, 22, 0.38)', floor: 'rgba(246, 202, 88, 0.26)' }
};

function getMarblePalette(note) {
  if (note && MARBLE_PALETTES[note.tag]) return MARBLE_PALETTES[note.tag];
  return MARBLE_PALETTES['เศร้า'];
}

function sampleCubicPts(p0, p1, p2, p3, steps = 11) {
  const out = [];
  for (let i = 0; i < steps; i++) {
    const t = i / steps, mt = 1 - t;
    out.push([
      mt*mt*mt*p0[0] + 3*mt*mt*t*p1[0] + 3*mt*t*t*p2[0] + t*t*t*p3[0],
      mt*mt*mt*p0[1] + 3*mt*mt*t*p1[1] + 3*mt*t*t*p2[1] + t*t*t*p3[1]
    ]);
  }
  return out;
}

function makeSymmetricCurvePoly(rightSegs, steps = 11) {
  const right = [];
  rightSegs.forEach(s => right.push(...sampleCubicPts(s[0], s[1], s[2], s[3], steps)));
  right.push(rightSegs[rightSegs.length - 1][3]);
  const left = [];
  for (let i = right.length - 2; i >= 0; i--) left.push([320 - right[i][0], right[i][1]]);
  return right.concat(left);
}

function makeSymmetricLinePoly(rightVerts, steps = 7) {
  const right = [];
  for (let i = 0; i < rightVerts.length - 1; i++) {
    const a = rightVerts[i], b = rightVerts[i + 1];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      right.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  right.push(rightVerts[rightVerts.length - 1]);
  const left = [];
  for (let i = right.length - 2; i >= 0; i--) left.push([320 - right[i][0], right[i][1]]);
  return right.concat(left);
}

// 10 Artisan Crystal Glass Bottle Specs (unified 320x390 space)
const JAR_SPECS = {
  classic: {
    name: 'โหลคลาสสิก', shortName: 'คลาสสิก', stopper: 'cork',
    neckW: 112, neckTop: 62, neckBot: 100, entryY: 112, shadowRx: 104, baseY: 356,
    outerPath: 'M 104,64 L 216,64 L 216,96 C 258,104 270,126 270,164 L 268,308 C 266,342 238,356 160,356 C 82,356 54,342 52,308 L 50,164 C 50,126 62,104 104,96 Z',
    baseLens: 'M 66,322 Q 160,348 254,322 C 250,344 226,354 160,354 C 94,354 70,344 66,322 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[210, 102], [248, 110], [260, 132], [260, 166]],
      [[260, 166], [260, 224], [260, 274], [258, 304]],
      [[258, 304], [256, 334], [230, 346], [160, 346]]
    ]),
    backDecor: '',
    shineLeft: '<path d="M 72,136 C 64,154 64,230 67,294" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="11" stroke-linecap="round"/><path d="M 88,126 C 84,136 84,162 84,174" fill="none" stroke="rgba(255,255,255,0.68)" stroke-width="4.5" stroke-linecap="round"/>',
    shineRight: '<path d="M 248,150 C 253,196 253,258 248,296" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="5.5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 90,342 Q 160,354 230,342" fill="none" stroke="rgba(255,255,255,0.84)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 101,88 Q 160,97 219,88" fill="none" stroke="#F0A0C0" stroke-width="6.5" stroke-linecap="round"/><path d="M 101,88 Q 160,97 219,88" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1.6" stroke-linecap="round"/><g class="jar-charm-sway"><path d="M 160,93 C 145,84 135,98 148,104 C 154,107 158,100 160,96 C 162,100 166,107 172,104 C 185,98 175,84 160,93 Z" fill="#F5A6C6" stroke="#CF6B94" stroke-width="1.4"/><path d="M 157,97 L 146,118 M 163,97 L 174,118" stroke="#E889B0" stroke-width="3.2" stroke-linecap="round"/><circle cx="160" cy="95" r="3.4" fill="#FFE6F0" stroke="#CF6B94" stroke-width="1.2"/></g>'
  },
  potion: {
    name: 'ขวดกลมป้อม', shortName: 'กลมป้อม', stopper: 'cork',
    neckW: 72, neckTop: 58, neckBot: 112, entryY: 118, shadowRx: 94, baseY: 356,
    outerPath: 'M 124,60 L 196,60 L 196,106 C 248,120 282,168 282,232 C 282,300 232,356 160,356 C 88,356 38,300 38,232 C 38,168 72,120 124,106 Z',
    baseLens: 'M 74,316 Q 160,352 246,316 C 228,342 198,354 160,354 C 122,354 92,342 74,316 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[192, 114], [240, 128], [272, 174], [272, 232]],
      [[272, 232], [272, 294], [228, 346], [160, 346]]
    ]),
    backDecor: '',
    shineLeft: '<path d="M 94,144 C 62,172 54,224 65,270" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="12" stroke-linecap="round"/><circle cx="76" cy="292" r="5" fill="rgba(255,255,255,0.78)"/>',
    shineRight: '<path d="M 244,160 C 266,194 268,244 252,284" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="5.5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 102,338 Q 160,356 218,338" fill="none" stroke="rgba(255,255,255,0.84)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 122,94 Q 160,104 198,94" fill="none" stroke="#E9C168" stroke-width="5" stroke-linecap="round"/><path d="M 122,94 Q 160,104 198,94" fill="none" stroke="rgba(255,250,225,0.7)" stroke-width="1.4" stroke-linecap="round"/><g class="jar-charm-sway"><line x1="184" y1="98" x2="188" y2="118" stroke="#D9A84C" stroke-width="1.8"/><path d="M 188,113 L 191,120 L 199,121 L 193,126 L 195,134 L 188,129 L 181,134 L 183,126 L 177,121 L 185,120 Z" fill="#FFE68C" stroke="#CF9734" stroke-width="1.3"/></g>'
  },
  teardrop: {
    name: 'ทรงหยดน้ำ', shortName: 'หยดน้ำ', stopper: 'cork',
    neckW: 66, neckTop: 56, neckBot: 106, entryY: 116, shadowRx: 102, baseY: 356,
    outerPath: 'M 127,58 L 193,58 L 193,102 C 214,148 280,206 280,270 C 280,326 232,356 160,356 C 88,356 40,326 40,270 C 40,206 106,148 127,102 Z',
    baseLens: 'M 66,320 Q 160,352 254,320 C 236,344 204,354 160,354 C 116,354 84,344 66,320 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[188, 108], [208, 152], [270, 208], [270, 270]],
      [[270, 270], [270, 318], [226, 346], [160, 346]]
    ]),
    backDecor: '',
    shineLeft: '<path d="M 118,142 C 90,182 60,226 60,272 C 60,296 71,314 88,326" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="10.5" stroke-linecap="round"/>',
    shineRight: '<path d="M 226,182 C 254,216 264,248 260,286" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 94,340 Q 160,356 226,340" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 124,90 Q 160,99 196,90" fill="none" stroke="#96CCE8" stroke-width="5" stroke-linecap="round"/><g class="jar-charm-sway"><line x1="160" y1="95" x2="160" y2="108" stroke="#7EB8DA" stroke-width="1.6"/><path d="M 160,106 C 160,106 153,115 153,120 C 153,124 156,127 160,127 C 164,127 167,124 167,120 C 167,115 160,106 160,106 Z" fill="#DDF3FF" stroke="#6DAED6" stroke-width="1.4"/></g>'
  },
  crystal: {
    name: 'เหลี่ยมคริสตัล', shortName: 'คริสตัล', stopper: 'diamond',
    neckW: 94, neckTop: 62, neckBot: 102, entryY: 114, shadowRx: 94, baseY: 356,
    outerPath: 'M 113,64 L 207,64 L 207,98 L 256,134 L 282,196 L 274,292 L 230,354 L 160,356 L 90,354 L 46,292 L 38,196 L 64,134 L 113,98 Z',
    baseLens: 'M 62,318 L 160,344 L 258,318 L 230,354 L 160,356 L 90,354 Z',
    innerPoly: makeSymmetricLinePoly([
      [202, 106], [248, 138], [272, 198], [265, 288], [225, 345], [160, 346]
    ]),
    backDecor: '<path d="M 113,98 L 94,196 L 106,352 M 207,98 L 226,196 L 214,352" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>',
    shineLeft: '<path d="M 76,144 L 53,198 L 62,282" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M 114,102 L 94,196 L 106,342 M 206,102 L 226,196 L 214,342 M 44,196 L 276,196" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/>',
    shineRight: '<path d="M 248,148 L 267,198 L 258,280" fill="none" stroke="rgba(255,255,255,0.56)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>',
    baseGlint: '<path d="M 96,344 L 160,350 L 224,344" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="5" stroke-linecap="round"/>',
    accent: '<path d="M 112,92 L 208,92" stroke="#CBB7F0" stroke-width="5" stroke-linecap="round"/><path d="M 160,83 L 167,92 L 160,101 L 153,92 Z" fill="#F4EEFF" stroke="#9B82D4" stroke-width="1.5"/><path class="jar-glint-twinkle" d="M 262,118 L 265,125 L 272,128 L 265,131 L 262,138 L 259,131 L 252,128 L 259,125 Z" fill="#FFFFFF"/>'
  },
  tall: {
    name: 'ทรงสูงมินิมอล', shortName: 'ทรงสูง', stopper: 'woodcap',
    neckW: 80, neckTop: 56, neckBot: 94, entryY: 106, shadowRx: 78, baseY: 356,
    outerPath: 'M 120,58 L 200,58 L 200,92 C 234,96 244,114 244,142 L 244,322 C 244,344 226,356 160,356 C 94,356 76,344 76,322 L 76,142 C 76,114 86,96 120,92 Z',
    baseLens: 'M 80,326 Q 160,344 240,326 C 238,346 218,354 160,354 C 102,354 82,346 80,326 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[196, 98], [226, 102], [234, 118], [234, 144]],
      [[234, 144], [234, 218], [234, 286], [234, 320]],
      [[234, 320], [234, 338], [218, 346], [160, 346]]
    ]),
    backDecor: '',
    shineLeft: '<path d="M 94,130 L 94,314" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="10.5" stroke-linecap="round"/><path d="M 111,122 L 111,190" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="3.5" stroke-linecap="round"/>',
    shineRight: '<path d="M 228,142 L 228,310" fill="none" stroke="rgba(255,255,255,0.50)" stroke-width="4.5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 94,342 Q 160,352 226,342" fill="none" stroke="rgba(255,255,255,0.84)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 118,84 Q 160,91 202,84" fill="none" stroke="#8ECBB0" stroke-width="4.8" stroke-linecap="round"/><circle cx="160" cy="88" r="4.5" fill="#FFFDF8" stroke="#6FB496" stroke-width="1.6"/>'
  },
  heart: {
    name: 'ขวดหัวใจ', shortName: 'หัวใจ', stopper: 'pearl',
    neckW: 66, neckTop: 60, neckBot: 112, entryY: 122, shadowRx: 86, baseY: 356,
    outerPath: 'M 127,62 L 193,62 L 193,108 C 228,86 292,120 288,186 C 284,252 224,316 160,356 C 96,316 36,252 32,186 C 28,120 92,86 127,108 Z',
    baseLens: 'M 114,316 Q 160,342 206,316 Q 182,340 160,354 Q 138,340 114,316 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[186, 114], [224, 96], [280, 128], [277, 186]],
      [[277, 186], [273, 246], [218, 304], [160, 344]]
    ]),
    backDecor: '',
    shineLeft: '<path d="M 96,120 C 64,132 46,162 50,196 C 55,228 74,258 102,288" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="10.5" stroke-linecap="round"/><path d="M 224,118 C 248,126 266,148 269,176" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="6" stroke-linecap="round"/>',
    shineRight: '<path d="M 262,208 C 254,242 232,276 200,304" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 134,326 Q 160,350 186,326" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="5" stroke-linecap="round"/>',
    accent: '<path d="M 125,94 Q 160,103 195,94" fill="none" stroke="#F493B7" stroke-width="5.5" stroke-linecap="round"/><g class="jar-charm-sway"><path d="M 160,97 C 148,90 140,101 151,106 C 155,108 159,103 160,99 C 161,103 165,108 169,106 C 180,101 172,90 160,97 Z" fill="#FFABC9" stroke="#D96894" stroke-width="1.3"/></g><path class="jar-glint-twinkle" d="M 48,118 L 51,124 L 57,127 L 51,130 L 48,136 L 45,130 L 39,127 L 45,124 Z" fill="#FFE6F2"/>'
  },
  star: {
    name: 'ขวดดาวประกาย', shortName: 'ดาวประกาย', stopper: 'starcap',
    neckW: 68, neckTop: 60, neckBot: 106, entryY: 118, shadowRx: 100, baseY: 356,
    outerPath: 'M 126,62 L 194,62 L 194,104 C 212,138 228,144 270,152 C 296,158 294,194 264,228 C 250,244 268,288 262,324 C 256,356 218,362 184,344 C 170,336 150,336 136,344 C 102,362 64,356 58,324 C 52,288 70,244 56,228 C 26,194 24,158 50,152 C 92,144 108,138 126,104 Z',
    baseLens: 'M 66,326 Q 94,354 136,340 Q 160,330 184,340 Q 226,354 254,326 Q 238,354 186,342 Q 160,334 134,342 Q 82,354 66,326 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[190, 110], [210, 146], [224, 152], [264, 160]],
      [[264, 160], [284, 164], [282, 192], [254, 224]],
      [[254, 224], [242, 238], [256, 282], [252, 316]],
      [[252, 316], [248, 342], [218, 348], [186, 334]],
      [[186, 334], [172, 328], [166, 328], [160, 328]]
    ], 8),
    backDecor: '',
    shineLeft: '<path d="M 62,168 C 44,174 44,192 64,214" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="8.5" stroke-linecap="round"/><path d="M 74,264 C 66,294 68,324 88,336" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="8" stroke-linecap="round"/>',
    shineRight: '<path d="M 262,172 C 276,178 274,194 256,214" fill="none" stroke="rgba(255,255,255,0.54)" stroke-width="4.5" stroke-linecap="round"/><path d="M 248,274 C 254,302 250,326 232,336" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="4.5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 100,342 Q 130,344 152,334 M 168,334 Q 190,344 220,342" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="4.5" stroke-linecap="round"/>',
    accent: '<path d="M 124,90 Q 160,99 196,90" fill="none" stroke="#F4C768" stroke-width="5" stroke-linecap="round"/><path class="jar-glint-twinkle" d="M 278,122 L 281,130 L 289,133 L 281,136 L 278,144 L 275,136 L 267,133 L 275,130 Z" fill="#FFE68C"/><path class="jar-glint-twinkle" style="animation-delay:-1.5s;" d="M 42,248 L 44,254 L 50,256 L 44,258 L 42,264 L 40,258 L 34,256 L 40,254 Z" fill="#FFFFFF"/>'
  },
  cat: {
    name: 'ขวดหูแมว', shortName: 'หูแมว', stopper: 'woodcap',
    neckW: 78, neckTop: 60, neckBot: 106, entryY: 116, shadowRx: 102, baseY: 356,
    outerPath: 'M 121,62 L 199,62 L 199,104 C 238,112 274,148 278,214 C 282,282 260,344 218,354 C 198,358 178,356 160,356 C 142,356 122,358 102,354 C 60,344 38,282 42,214 C 46,148 82,112 121,104 Z',
    baseLens: 'M 72,324 Q 160,352 248,324 C 238,346 214,355 160,355 C 106,355 82,346 72,324 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[196, 112], [232, 118], [266, 152], [270, 214]],
      [[270, 214], [274, 276], [252, 334], [214, 344]],
      [[214, 344], [196, 348], [178, 347], [160, 347]]
    ]),
    // Cute sculpted translucent crystal cat ears perched on the bottle shoulders!
    backDecor: '<path d="M 74,140 L 66,86 C 65,78 73,74 80,79 L 116,109 Z" fill="rgba(255,245,250,0.48)" stroke="rgba(168,188,212,0.72)" stroke-width="2.2" stroke-linejoin="round"/><path d="M 80,127 L 75,93 L 104,113 Z" fill="rgba(255,196,218,0.42)"/><path d="M 246,140 L 254,86 C 255,78 247,74 240,79 L 204,109 Z" fill="rgba(255,245,250,0.48)" stroke="rgba(168,188,212,0.72)" stroke-width="2.2" stroke-linejoin="round"/><path d="M 240,127 L 245,93 L 216,113 Z" fill="rgba(255,196,218,0.42)"/>',
    shineLeft: '<path d="M 80,152 C 58,184 54,244 64,296" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="11" stroke-linecap="round"/><path d="M 52,226 L 72,228 M 50,242 L 72,240" stroke="rgba(255,255,255,0.68)" stroke-width="2.2" stroke-linecap="round"/>',
    shineRight: '<path d="M 246,164 C 264,198 266,254 252,298" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="5.5" stroke-linecap="round"/><path d="M 268,226 L 248,228 M 270,242 L 248,240" stroke="rgba(255,255,255,0.62)" stroke-width="2.2" stroke-linecap="round"/>',
    baseGlint: '<path d="M 96,342 Q 160,355 224,342" fill="none" stroke="rgba(255,255,255,0.84)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 118,95 Q 160,106 202,95" fill="none" stroke="#F49EBC" stroke-width="6" stroke-linecap="round"/><g class="jar-charm-sway"><circle cx="160" cy="109" r="8.5" fill="url(#jarGoldCharm)" stroke="#C88D2E" stroke-width="1.5"/><path d="M 153,110 Q 160,113 167,110" fill="none" stroke="#B67B20" stroke-width="1.4"/><circle cx="160" cy="112" r="1.8" fill="#A06818"/></g>'
  },
  moon: {
    name: 'ขวดเสี้ยวจันทร์', shortName: 'เสี้ยวจันทร์', stopper: 'pearl',
    neckW: 68, neckTop: 58, neckBot: 108, entryY: 116, shadowRx: 108, baseY: 356,
    outerPath: 'M 126,60 L 194,60 L 194,106 C 248,120 278,168 276,228 C 274,288 228,336 160,336 C 92,336 46,288 44,228 C 42,168 72,120 126,106 Z',
    baseLens: 'M 86,304 Q 160,336 234,304 C 216,326 190,335 160,335 C 130,335 104,326 86,304 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[190, 112], [244, 126], [270, 174], [268, 228]],
      [[268, 228], [266, 284], [222, 328], [160, 328]]
    ]),
    // Gleaming golden celestial crescent cradle behind & beneath the glass globe!
    backDecor: '<path d="M 46,238 C 46,308 100,356 160,356 C 220,356 274,308 274,238 C 258,288 214,326 160,326 C 106,326 62,288 46,238 Z" fill="url(#jarGoldCharm)" stroke="#C68E32" stroke-width="2" stroke-linejoin="round"/><path d="M 118,354 L 202,354 Q 190,342 160,342 Q 130,342 118,354 Z" fill="url(#jarGoldCharm)" stroke="#C68E32" stroke-width="1.6"/>',
    shineLeft: '<path d="M 96,142 C 66,168 58,214 68,258" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="11" stroke-linecap="round"/>',
    shineRight: '<path d="M 240,156 C 260,188 262,234 248,272" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="5" stroke-linecap="round"/>',
    baseGlint: '<path d="M 52,254 C 66,306 108,342 160,342 C 212,342 254,306 268,254" fill="none" stroke="rgba(255,246,205,0.72)" stroke-width="3" stroke-linecap="round"/>',
    accent: '<path d="M 124,94 Q 160,102 196,94" fill="none" stroke="#E9C26A" stroke-width="4.5" stroke-linecap="round"/><g class="jar-charm-sway"><line x1="270" y1="242" x2="270" y2="262" stroke="#D5A042" stroke-width="1.5"/><path d="M 270,258 L 272.5,264 L 279,265 L 274,269 L 275.5,275 L 270,272 L 264.5,275 L 266,269 L 261,265 L 267.5,264 Z" fill="#FFF0A8" stroke="#C68E32" stroke-width="1.1"/></g><path class="jar-glint-twinkle" d="M 48,136 L 51,144 L 59,147 L 51,150 L 48,158 L 45,150 L 37,147 L 45,144 Z" fill="#FFEAA0"/>'
  },
  vintage: {
    name: 'น้ำหอมวินเทจ', shortName: 'วินเทจ', stopper: 'diamond',
    neckW: 72, neckTop: 62, neckBot: 102, entryY: 112, shadowRx: 98, baseY: 356,
    outerPath: 'M 124,64 L 196,64 L 196,100 C 248,104 276,132 272,184 C 268,228 256,248 262,296 C 266,336 238,356 160,356 C 82,356 54,336 58,296 C 64,248 52,228 48,184 C 44,132 72,104 124,100 Z',
    baseLens: 'M 66,322 Q 160,348 254,322 C 246,346 218,354 160,354 C 102,354 74,346 66,322 Z',
    innerPoly: makeSymmetricCurvePoly([
      [[194, 108], [242, 112], [268, 138], [264, 184]],
      [[264, 184], [260, 226], [248, 250], [254, 294]],
      [[254, 294], [258, 328], [232, 345], [160, 346]]
    ]),
    backDecor: '<path d="M 100,118 C 94,186 96,262 104,342 M 130,112 C 127,186 128,262 132,346 M 190,112 C 193,186 192,262 188,346 M 220,118 C 226,186 224,262 216,342" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" stroke-linecap="round"/>',
    shineLeft: '<path d="M 74,142 C 62,172 68,214 74,246 C 78,274 70,300 78,320" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="9.5" stroke-linecap="round"/><path d="M 102,126 C 98,190 100,260 106,332 M 218,126 C 222,190 220,260 214,332" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="2" stroke-linecap="round"/>',
    shineRight: '<path d="M 248,146 C 258,176 250,216 246,248 C 242,276 250,298 242,318" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="4.8" stroke-linecap="round"/>',
    baseGlint: '<path d="M 90,342 Q 160,355 230,342" fill="none" stroke="rgba(255,255,255,0.86)" stroke-width="5.5" stroke-linecap="round"/>',
    accent: '<path d="M 122,92 Q 160,100 198,92" fill="none" stroke="#EAB876" stroke-width="5.5" stroke-linecap="round"/><g class="jar-charm-sway"><line x1="186" y1="95" x2="196" y2="122" stroke="#E0A66A" stroke-width="1.8"/><ellipse cx="196" cy="124" rx="4.5" ry="3.2" fill="#F29EB8" stroke="#D17392" stroke-width="1.1"/><path d="M 192,126 L 188,148 Q 196,153 204,148 L 200,126 Z" fill="#F8BBD0" stroke="#D17392" stroke-width="1.2"/><line x1="194" y1="128" x2="193" y2="148" stroke="rgba(255,255,255,0.65)" stroke-width="1"/><line x1="198" y1="128" x2="199" y2="148" stroke="rgba(255,255,255,0.65)" stroke-width="1"/></g><path class="jar-glint-twinkle" d="M 258,112 L 261,119 L 268,122 L 261,125 L 258,132 L 255,125 L 248,122 L 255,119 Z" fill="#FFFFFF"/>'
  }
};

// Active Physics & Glass State
let currentJarShape = 'classic';
let currentJarTint = 'clear';
let jarMarbles = [];
let jarCanvas = null, jarCtx = null;
let jarLoopRunning = false;
let jarHoveredId = null;
let jarPointer = { down: false, x: 0, y: 0, prevX: 0, prevY: 0, startX: 0, startY: 0, dragged: false };
let jarCorkTimer = null;

function renderJarStylePicker() {
  const picker = document.getElementById('jarStylePicker');
  if (!picker) return;
  picker.innerHTML = JAR_SHAPES.map(key => {
    const sp = JAR_SPECS[key];
    const active = key === currentJarShape;
    return `<button type="button" class="jar-style-btn ${active ? 'active' : ''}" data-jar-shape="${key}" onclick="setJarStyle('${key}',this)" title="${sp.name}">
      <svg viewBox="20 40 280 330" aria-hidden="true">
        <path d="${sp.outerPath}" fill="rgba(255,255,255,0.75)" stroke="currentColor" stroke-width="14" stroke-linejoin="round"/>
      </svg>
      <span>${sp.shortName}</span>
    </button>`;
  }).join('');
  const badge = document.getElementById('jarActiveNameBadge');
  if (badge && JAR_SPECS[currentJarShape]) badge.textContent = JAR_SPECS[currentJarShape].name;
}

function buildStopperMarkup(sp, rimStroke) {
  const corkTopW = sp.neckW - 8;
  const corkBotW = sp.neckW - 18;
  const corkTopY = sp.neckTop - 26;
  const corkBotY = sp.neckTop + 18;

  if (sp.stopper === 'diamond') {
    const cy = sp.neckTop - 24;
    return `
      <rect x="${160 - corkBotW/2}" y="${sp.neckTop - 4}" width="${corkBotW}" height="18" rx="5" fill="rgba(235,245,255,0.68)" stroke="${rimStroke}" stroke-width="1.4"/>
      <polygon points="160,${cy - 22} ${160 + 26},${cy - 4} ${160 + 16},${cy + 18} ${160 - 16},${cy + 18} ${160 - 26},${cy - 4}" fill="url(#jarCrystalStopper)" stroke="${rimStroke}" stroke-width="1.8" stroke-linejoin="round"/>
      <polyline points="${160 - 26},${cy - 4} 160,${cy + 2} ${160 + 26},${cy - 4}" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="1.5"/>
      <line x1="160" y1="${cy - 22}" x2="160" y2="${cy + 18}" stroke="rgba(255,255,255,0.72)" stroke-width="1.4"/>
      <polygon points="160,${cy - 20} ${160 - 12},${cy - 5} 160,${cy}" fill="rgba(255,255,255,0.58)"/>`;
  }
  if (sp.stopper === 'pearl') {
    const cy = sp.neckTop - 22;
    return `
      <rect x="${160 - corkBotW/2}" y="${sp.neckTop - 4}" width="${corkBotW}" height="17" rx="5" fill="url(#jarGoldCharm)" stroke="#C68E32" stroke-width="1.3"/>
      <circle cx="160" cy="${cy}" r="19" fill="url(#jarPearlStopper)" stroke="rgba(220,175,196,0.8)" stroke-width="1.6"/>
      <ellipse cx="153" cy="${cy - 7}" rx="6.5" ry="4" transform="rotate(-28 153 ${cy - 7})" fill="rgba(255,255,255,0.92)"/>`;
  }
  if (sp.stopper === 'starcap') {
    const cy = sp.neckTop - 24;
    return `
      <rect x="${160 - corkBotW/2}" y="${sp.neckTop - 4}" width="${corkBotW}" height="17" rx="5" fill="url(#jarCorkGrad)" stroke="rgba(116,74,40,0.55)" stroke-width="1.4"/>
      <path d="M 160,${cy - 21} L 166.5,${cy - 6} L 182,${cy - 4} L 170.5,${cy + 6.5} L 173.5,${cy + 22} L 160,${cy + 14} L 146.5,${cy + 22} L 149.5,${cy + 6.5} L 138,${cy - 4} L 153.5,${cy - 6} Z" fill="url(#jarGoldCharm)" stroke="#C68E32" stroke-width="1.5" stroke-linejoin="round"/>
      <circle cx="156" cy="${cy - 4}" r="3.5" fill="rgba(255,255,245,0.75)"/>`;
  }
  if (sp.stopper === 'woodcap') {
    const w = sp.neckW + 8;
    return `
      <rect x="${160 - corkBotW/2}" y="${sp.neckTop - 2}" width="${corkBotW}" height="15" rx="4" fill="#C9986B" stroke="rgba(116,74,40,0.45)" stroke-width="1.2"/>
      <rect x="${160 - w/2}" y="${sp.neckTop - 26}" width="${w}" height="24" rx="11" fill="url(#jarWoodCapGrad)" stroke="rgba(130,96,68,0.58)" stroke-width="1.6"/>
      <line x1="${160 - w/2 + 12}" y1="${sp.neckTop - 20}" x2="${160 + w/2 - 12}" y2="${sp.neckTop - 20}" stroke="rgba(255,250,240,0.65)" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  return `
    <path d="M ${160 - corkTopW/2},${corkTopY + 5} Q ${160 - corkTopW/2},${corkTopY} ${160 - corkTopW/2 + 8},${corkTopY} L ${160 + corkTopW/2 - 8},${corkTopY} Q ${160 + corkTopW/2},${corkTopY} ${160 + corkTopW/2},${corkTopY + 5} L ${160 + corkBotW/2},${corkBotY} Q 160,${corkBotY + 5} ${160 - corkBotW/2},${corkBotY} Z"
          fill="url(#jarCorkGrad)" stroke="rgba(116,74,40,0.62)" stroke-width="1.6"/>
    <ellipse cx="160" cy="${corkTopY + 3}" rx="${corkTopW/2 - 4}" ry="4" fill="rgba(255,244,226,0.48)"/>
    <circle cx="${160 - corkTopW*0.2}" cy="${corkTopY + 12}" r="1.4" fill="rgba(105,64,32,0.35)"/>
    <circle cx="${160 + corkTopW*0.16}" cy="${corkTopY + 18}" r="1.2" fill="rgba(105,64,32,0.32)"/>
    <circle cx="${160 - corkTopW*0.04}" cy="${corkTopY + 24}" r="1.5" fill="rgba(105,64,32,0.28)"/>
    <circle cx="${160 + corkTopW*0.24}" cy="${corkTopY + 10}" r="1.1" fill="rgba(105,64,32,0.30)"/>`;
}

function buildJarGlassSVGs(shapeKey) {
  const sp = JAR_SPECS[shapeKey] || JAR_SPECS.classic;
  const tint = JAR_TINTS[currentJarTint] || JAR_TINTS.clear;
  const backSvg = document.getElementById('jarSvgBack');
  const frontSvg = document.getElementById('jarSvgFront');
  if (!backSvg || !frontSvg) return;

  const isDark = currentTheme === 'dark';
  const rimStroke = isDark ? tint.rimDark : tint.rimLight;
  const glassFillBack = isDark ? 'url(#jarGlassBackDark)' : 'url(#jarGlassBackLight)';
  const glassFillFront = isDark ? 'url(#jarGlassFrontDark)' : 'url(#jarGlassFrontLight)';

  const nxL = 160 - sp.neckW / 2;
  const nxR = 160 + sp.neckW / 2;
  const lipW = sp.neckW + 18;
  const lipL = 160 - lipW / 2;

  backSvg.innerHTML = `
    <defs>
      <radialGradient id="jarFloorShadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${isDark ? 'rgba(0,0,0,0.62)' : 'rgba(92,66,88,0.26)'}"/>
        <stop offset="56%" stop-color="${isDark ? 'rgba(0,0,0,0.24)' : 'rgba(92,66,88,0.10)'}"/>
        <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
      </radialGradient>
      <linearGradient id="jarGlassBackLight" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${tint.backA}"/>
        <stop offset="30%" stop-color="${tint.backB}"/>
        <stop offset="68%" stop-color="${tint.backC}"/>
        <stop offset="100%" stop-color="${tint.backD}"/>
      </linearGradient>
      <linearGradient id="jarGlassBackDark" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(220,236,255,0.22)"/>
        <stop offset="50%" stop-color="rgba(160,196,238,0.07)"/>
        <stop offset="100%" stop-color="rgba(210,230,255,0.18)"/>
      </linearGradient>
      <linearGradient id="jarGoldCharm" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FFF5C4"/>
        <stop offset="45%" stop-color="#F6CE6E"/>
        <stop offset="100%" stop-color="#D49838"/>
      </linearGradient>
      <filter id="jarShadowBlur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="5.5"/>
      </filter>
    </defs>
    <!-- Layered Soft Shadow + Subtle Frosted Tabletop Reflection -->
    <ellipse cx="160" cy="365" rx="${sp.shadowRx + 18}" ry="19" fill="url(#jarFloorShadow)" filter="url(#jarShadowBlur)"/>
    <ellipse cx="160" cy="358" rx="${sp.shadowRx - 6}" ry="8.5" fill="${isDark ? 'rgba(0,0,0,0.45)' : 'rgba(96,68,90,0.17)'}"/>
    <!-- Back Decorative Elements (Cat Ears, Moon Cradle, Fluting) -->
    ${sp.backDecor || ''}
    <!-- Back Crystal Glass Silhouette -->
    <path d="${sp.outerPath}" fill="${glassFillBack}" stroke="${rimStroke}" stroke-width="1.5"/>
    <!-- Thick Refractive Crystal Glass Base Lens -->
    <path d="${sp.baseLens}" fill="${isDark ? 'rgba(200,224,252,0.14)' : tint.baseGlow}" opacity="0.65"/>
    <!-- Back Mouth Rim -->
    <ellipse cx="160" cy="${sp.neckTop + 2}" rx="${sp.neckW / 2}" ry="6" fill="rgba(215,234,248,0.28)" stroke="${rimStroke}" stroke-width="1.4"/>
  `;

  frontSvg.innerHTML = `
    <defs>
      <linearGradient id="jarGlassFrontLight" x1="0%" y1="0%" x2="100%" y2="22%">
        <stop offset="0%" stop-color="${tint.frontL}"/>
        <stop offset="16%" stop-color="rgba(255,255,255,0.10)"/>
        <stop offset="50%" stop-color="${tint.frontM}"/>
        <stop offset="84%" stop-color="rgba(240,248,255,0.14)"/>
        <stop offset="100%" stop-color="${tint.frontR}"/>
      </linearGradient>
      <linearGradient id="jarGlassFrontDark" x1="0%" y1="0%" x2="100%" y2="22%">
        <stop offset="0%" stop-color="rgba(235,246,255,0.24)"/>
        <stop offset="22%" stop-color="rgba(255,255,255,0.04)"/>
        <stop offset="78%" stop-color="rgba(255,255,255,0.03)"/>
        <stop offset="100%" stop-color="rgba(225,240,255,0.22)"/>
      </linearGradient>
      <linearGradient id="jarPrismSheen" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${tint.prismA}"/>
        <stop offset="50%" stop-color="rgba(255,255,255,0)"/>
        <stop offset="100%" stop-color="${tint.prismB}"/>
      </linearGradient>
      <linearGradient id="jarCorkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#C88E5B"/>
        <stop offset="28%" stop-color="#E8BA8A"/>
        <stop offset="68%" stop-color="#CE9562"/>
        <stop offset="100%" stop-color="#A87041"/>
      </linearGradient>
      <linearGradient id="jarWoodCapGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#DFC4A6"/>
        <stop offset="32%" stop-color="#F7E8D6"/>
        <stop offset="72%" stop-color="#E6CAAF"/>
        <stop offset="100%" stop-color="#C6A484"/>
      </linearGradient>
      <linearGradient id="jarCrystalStopper" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.95)"/>
        <stop offset="45%" stop-color="rgba(228,244,255,0.68)"/>
        <stop offset="100%" stop-color="rgba(248,224,244,0.72)"/>
      </linearGradient>
      <radialGradient id="jarPearlStopper" cx="34%" cy="30%" r="68%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="45%" stop-color="#FFEAF3"/>
        <stop offset="85%" stop-color="#F4C7DA"/>
        <stop offset="100%" stop-color="#D99DB8"/>
      </radialGradient>
      <linearGradient id="jarGoldCharm" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FFF5C4"/>
        <stop offset="45%" stop-color="#F6CE6E"/>
        <stop offset="100%" stop-color="#D49838"/>
      </linearGradient>
      <linearGradient id="jarLipGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.88)"/>
        <stop offset="28%" stop-color="rgba(232,245,255,0.34)"/>
        <stop offset="72%" stop-color="rgba(255,255,255,0.22)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0.84)"/>
      </linearGradient>
    </defs>

    <!-- Bespoke Animated Stopper -->
    <g class="jar-cork-group" id="jarCorkGroup">
      ${buildStopperMarkup(sp, rimStroke)}
    </g>

    <!-- Front Translucent Crystal Glass Overlay + Subtle Prism Edge -->
    <path d="${sp.outerPath}" fill="${glassFillFront}" stroke="${rimStroke}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="${sp.outerPath}" fill="url(#jarPrismSheen)" opacity="${isDark ? 0.25 : 0.45}"/>
    <!-- Delicate Inner Double-Wall Glass Bevel -->
    <path d="${sp.outerPath}" fill="none" stroke="rgba(255,255,255,${isDark ? 0.36 : 0.78})" stroke-width="1.25" transform="translate(160,210) scale(0.974) translate(-160,-210)"/>

    <!-- Flared Crystal Mouth Rim -->
    <rect x="${lipL}" y="${sp.neckTop - 4}" width="${lipW}" height="14" rx="7" fill="url(#jarLipGrad)" stroke="${rimStroke}" stroke-width="1.8"/>
    <line x1="${lipL + 9}" y1="${sp.neckTop + 1}" x2="${lipL + lipW - 9}" y2="${sp.neckTop + 1}" stroke="rgba(255,255,255,0.9)" stroke-width="2.2" stroke-linecap="round"/>

    <!-- Neck Vertical Glass Reflections -->
    <line x1="${nxL + 7}" y1="${sp.neckTop + 12}" x2="${nxL + 7}" y2="${sp.neckBot - 4}" stroke="rgba(255,255,255,0.78)" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="${nxR - 6}" y1="${sp.neckTop + 14}" x2="${nxR - 6}" y2="${sp.neckBot - 5}" stroke="rgba(255,255,255,0.45)" stroke-width="2.5" stroke-linecap="round"/>

    <!-- Specular Glass Highlights, Thick Base Glint & Swaying Charms -->
    ${sp.shineLeft}
    ${sp.shineRight}
    ${sp.baseGlint}
    ${sp.accent}
  `;
}

function pointInJarPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function constrainMarbleToJar(m, sp) {
  const poly = sp.innerPoly;
  if (m.entering) {
    const neckHalf = sp.neckW / 2 - 4;
    if (m.x - m.r < 160 - neckHalf) { m.x = 160 - neckHalf + m.r; m.vx = Math.abs(m.vx) * 0.4; }
    if (m.x + m.r > 160 + neckHalf) { m.x = 160 + neckHalf - m.r; m.vx = -Math.abs(m.vx) * 0.4; }
    if (m.y >= sp.entryY + m.r * 0.4) m.entering = false;
    return;
  }

  const inside = pointInJarPoly(m.x, m.y, poly);
  let minD = 1e9, bestPx = m.x, bestPy = m.y;
  const n = poly.length;

  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const abx = b[0] - a[0], aby = b[1] - a[1];
    const ab2 = abx * abx + aby * aby;
    if (ab2 < 1e-5) continue;
    let t = ((m.x - a[0]) * abx + (m.y - a[1]) * aby) / ab2;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const px = a[0] + t * abx, py = a[1] + t * aby;
    const dx = m.x - px, dy = m.y - py;
    const d = Math.hypot(dx, dy);
    if (d < minD) { minD = d; bestPx = px; bestPy = py; }

    if (inside && d < m.r && d > 1e-5) {
      const nx = dx / d, ny = dy / d;
      const pen = m.r - d;
      m.x += nx * pen;
      m.y += ny * pen;
      const vn = m.vx * nx + m.vy * ny;
      if (vn < 0) {
        const bounce = Math.abs(vn) > 1.8 ? 1.24 : 1.02;
        m.vx -= bounce * vn * nx;
        m.vy -= bounce * vn * ny;
        const tx = -ny, ty = nx;
        const vt = m.vx * tx + m.vy * ty;
        m.vx -= 0.12 * vt * tx;
        m.vy -= 0.12 * vt * ty;
        m.vr = (vt / Math.max(8, m.r)) * 0.45;
      }
    }
  }

  if (!inside) {
    const cx = 160 - bestPx, cy = 240 - bestPy;
    const cd = Math.hypot(cx, cy) + 1e-5;
    m.x = bestPx + (cx / cd) * m.r;
    m.y = bestPy + (cy / cd) * m.r;
    m.vx *= 0.35;
    m.vy *= 0.35;
  }
}

function stepJarPhysics() {
  const sp = JAR_SPECS[currentJarShape] || JAR_SPECS.classic;
  const substeps = 4;
  const grav = 0.44 / substeps;
  const count = jarMarbles.length;

  for (let step = 0; step < substeps; step++) {
    for (let i = 0; i < count; i++) {
      const m = jarMarbles[i];
      m.vy += grav;
      m.x += m.vx / substeps;
      m.y += m.vy / substeps;
      m.vx *= 0.9965;
      m.vy *= 0.9965;
      m.angle += (m.vr || 0) / substeps;
      m.vr = (m.vr || 0) * 0.985;
    }

    for (let i = 0; i < count; i++) {
      const a = jarMarbles[i];
      for (let j = i + 1; j < count; j++) {
        const b = jarMarbles[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const minD = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const overlap = (minD - d) * 0.5;
          a.x -= nx * overlap; a.y -= ny * overlap;
          b.x += nx * overlap; b.y += ny * overlap;

          const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const rest = Math.abs(vn) > 1.6 ? 0.24 : 0.04;
            const imp = -(1 + rest) * vn * 0.5;
            a.vx -= imp * nx; a.vy -= imp * ny;
            b.vx += imp * nx; b.vy += imp * ny;

            const tx = -ny, ty = nx;
            const vt = rvx * tx + rvy * ty;
            a.vx += 0.05 * vt * tx; a.vy += 0.05 * vt * ty;
            b.vx -= 0.05 * vt * tx; b.vy -= 0.05 * vt * ty;
            a.vr = (a.vr || 0) - vt * 0.012;
            b.vr = (b.vr || 0) + vt * 0.012;
          }
        }
      }
    }

    for (let i = 0; i < count; i++) {
      constrainMarbleToJar(jarMarbles[i], sp);
    }
  }
}

function drawJarMarble(ctx, m, isHovered) {
  const { x, y, r, pal, angle } = m;
  ctx.save();

  // Soft contact shadow cast onto glass/neighbor marbles
  ctx.beginPath();
  ctx.arc(x + r * 0.14, y + r * 0.22, r * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(55, 42, 62, 0.16)';
  ctx.fill();

  // Main semi-translucent colored glass sphere
  const bodyGrad = ctx.createRadialGradient(
    x - r * 0.34, y - r * 0.36, r * 0.06,
    x, y, r
  );
  bodyGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
  bodyGrad.addColorStop(0.22, pal.light);
  bodyGrad.addColorStop(0.55, pal.mid);
  bodyGrad.addColorStop(0.88, pal.deep);
  bodyGrad.addColorStop(1, pal.rim);

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Rotating inner glass ribbon swirl (visibly turns as marbles roll under gravity)
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(angle || 0);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.08, r * 0.68, r * 0.26, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fill();
  ctx.restore();

  // Refracted bright caustic crescent near bottom-right
  const causticGrad = ctx.createRadialGradient(
    x + r * 0.32, y + r * 0.38, 1,
    x + r * 0.28, y + r * 0.34, r * 0.56
  );
  causticGrad.addColorStop(0, pal.glow);
  causticGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = causticGrad;
  ctx.fill();

  // Crisp glossy glass rim
  ctx.beginPath();
  ctx.arc(x, y, r - 0.6, 0, Math.PI * 2);
  ctx.strokeStyle = isHovered ? 'rgba(255,255,255,0.98)' : 'rgba(255,255,255,0.60)';
  ctx.lineWidth = isHovered ? 2.4 : 1.1;
  ctx.stroke();

  // Primary specular highlight
  ctx.save();
  ctx.translate(x - r * 0.32, y - r * 0.34);
  ctx.rotate(-0.55);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.26, r * 0.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.restore();

  // Secondary pinpoint gleam
  ctx.beginPath();
  ctx.arc(x - r * 0.12, y - r * 0.52, Math.max(1.3, r * 0.08), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.fill();

  ctx.restore();
}

function renderJarCanvasFrame() {
  if (!jarCtx || !jarCanvas) return;
  const sp = JAR_SPECS[currentJarShape] || JAR_SPECS.classic;
  const ctx = jarCtx;
  ctx.clearRect(0, 0, 320, 390);

  // Subtle colored caustic light glow cast onto the table beneath the crystal jar from marbles inside!
  if (jarMarbles.length) {
    ctx.save();
    for (let i = 0; i < Math.min(jarMarbles.length, 10); i++) {
      const m = jarMarbles[i];
      if (m.y > 245) {
        const gx = 160 + (m.x - 160) * 0.72;
        const gy = 362;
        const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, 28);
        g.addColorStop(0, m.pal.floor || 'rgba(180,210,245,0.22)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(gx, gy, 28, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Clip marbles cleanly inside the glass bottle interior (+ open neck entry corridor)
  ctx.save();
  ctx.beginPath();
  const poly = sp.innerPoly;
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.closePath();
  const nh = sp.neckW / 2 - 2;
  ctx.rect(160 - nh, sp.neckTop - 32, nh * 2, (sp.entryY - sp.neckTop) + 46);
  ctx.clip();

  for (let i = 0; i < jarMarbles.length; i++) {
    const m = jarMarbles[i];
    drawJarMarble(ctx, m, m.id === jarHoveredId);
  }
  ctx.restore();
}

function jarPhysicsLoop() {
  if (!jarLoopRunning) return;
  const jarView = document.getElementById('view-jar');
  if (jarView && jarView.classList.contains('active')) {
    stepJarPhysics();
    renderJarCanvasFrame();
  }
  requestAnimationFrame(jarPhysicsLoop);
}

function initJarPhysicsCanvas() {
  jarCanvas = document.getElementById('jarPhysicsCanvas');
  if (!jarCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (jarCanvas.width !== Math.round(320 * dpr)) {
    jarCanvas.width = Math.round(320 * dpr);
    jarCanvas.height = Math.round(390 * dpr);
  }
  jarCtx = jarCanvas.getContext('2d');
  jarCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!jarCanvas.dataset.bound) {
    jarCanvas.dataset.bound = '1';
    const toJarPt = (e) => {
      const r = jarCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / Math.max(1, r.width)) * 320,
        y: ((e.clientY - r.top) / Math.max(1, r.height)) * 390
      };
    };
    const findMarbleAt = (x, y) => {
      for (let i = jarMarbles.length - 1; i >= 0; i--) {
        const m = jarMarbles[i];
        if (Math.hypot(x - m.x, y - m.y) <= m.r + 3) return m;
      }
      return null;
    };

    jarCanvas.addEventListener('pointerdown', (e) => {
      const p = toJarPt(e);
      jarPointer = { down: true, x: p.x, y: p.y, prevX: p.x, prevY: p.y, startX: p.x, startY: p.y, dragged: false };
      jarCanvas.setPointerCapture?.(e.pointerId);
    });

    jarCanvas.addEventListener('pointermove', (e) => {
      const p = toJarPt(e);
      const hit = findMarbleAt(p.x, p.y);
      jarHoveredId = hit ? hit.id : null;
      jarCanvas.classList.toggle('is-hover-marble', !!hit);
      const tip = document.getElementById('jarMarbleTooltip');
      if (tip) {
        if (hit && !jarPointer.dragged) {
          tip.textContent = `${hit.note.tag} · ${hit.note.date || ''}`;
          tip.classList.add('show');
        } else {
          tip.classList.remove('show');
        }
      }

      if (jarPointer.down) {
        const dx = p.x - jarPointer.prevX;
        const dy = p.y - jarPointer.prevY;
        if (Math.hypot(p.x - jarPointer.startX, p.y - jarPointer.startY) > 7) {
          jarPointer.dragged = true;
        }
        if (Math.hypot(dx, dy) > 0.5) {
          for (let i = 0; i < jarMarbles.length; i++) {
            const m = jarMarbles[i];
            const dist = Math.hypot(m.x - p.x, m.y - p.y);
            if (dist < m.r + 34) {
              const force = (1 - dist / (m.r + 34)) * 0.52;
              m.vx += Math.max(-7, Math.min(7, dx * force));
              m.vy += Math.max(-7, Math.min(7, dy * force));
              m.vr = (m.vr || 0) + dx * 0.025;
            }
          }
        }
        jarPointer.prevX = p.x;
        jarPointer.prevY = p.y;
      }
    });

    jarCanvas.addEventListener('pointerup', (e) => {
      const p = toJarPt(e);
      if (jarPointer.down && !jarPointer.dragged) {
        const hit = findMarbleAt(p.x, p.y);
        if (hit) {
          playGlassClink(0.85);
          openJarNote(hit.id);
        }
      }
      jarPointer.down = false;
      jarPointer.dragged = false;
    });

    jarCanvas.addEventListener('pointerleave', () => {
      jarHoveredId = null;
      jarCanvas.classList.remove('is-hover-marble');
      document.getElementById('jarMarbleTooltip')?.classList.remove('show');
    });
  }

  if (!jarLoopRunning) {
    jarLoopRunning = true;
    requestAnimationFrame(jarPhysicsLoop);
  }
}

function playGlassClink(pitch = 1) {
  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = (1180 + Math.random() * 340) * pitch;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.94, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch (e) {}
}

function syncJarMarblesWithNotes(notes, dropNewId = null) {
  const sp = JAR_SPECS[currentJarShape] || JAR_SPECS.classic;
  const visibleNotes = notes.slice(0, 56);
  const existingMap = new Map(jarMarbles.map(m => [m.id, m]));
  const nextList = [];

  visibleNotes.forEach((n, idx) => {
    const existing = existingMap.get(n.id);
    if (existing && n.id !== dropNewId) {
      existing.note = n;
      existing.pal = getMarblePalette(n);
      nextList.push(existing);
    } else {
      const r = n.size ? Math.max(14, Math.min(19, n.size * 0.52)) : (15.5 + (n.id % 4) * 0.7);
      const isDropping = n.id === dropNewId;
      nextList.push({
        id: n.id,
        note: n,
        pal: getMarblePalette(n),
        r,
        x: isDropping ? (160 + (Math.random() - 0.5) * 14) : (160 + ((idx % 5) - 2) * 18 + (Math.random() - 0.5) * 8),
        y: isDropping ? (sp.neckTop - 10) : (sp.entryY + 18 + (idx % 6) * 14),
        vx: isDropping ? (Math.random() - 0.5) * 1.4 : (Math.random() - 0.5) * 1.8,
        vy: isDropping ? 1.8 : 0.4,
        angle: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.08,
        entering: isDropping
      });
    }
  });

  jarMarbles = nextList;
  if (!dropNewId && existingMap.size === 0 && jarMarbles.length > 0) {
    for (let k = 0; k < 28; k++) stepJarPhysics();
  }
}

function shakeJarMarbles() {
  const wrap = document.getElementById('jarVesselWrap');
  if (wrap) {
    wrap.classList.remove('jar-shaking');
    void wrap.offsetWidth;
    wrap.classList.add('jar-shaking');
  }
  jarMarbles.forEach(m => {
    m.entering = false;
    m.vx += (Math.random() - 0.5) * 9.5;
    m.vy -= 4.2 + Math.random() * 5.2;
    m.vr = (Math.random() - 0.5) * 0.35;
  });
  playGlassClink(0.95);
  setTimeout(() => playGlassClink(1.12), 110);
  setTimeout(() => playGlassClink(0.88), 220);
}

function setJarTint(tintKey, btn) {
  const validTint = JAR_TINTS[tintKey] ? tintKey : 'clear';
  currentJarTint = validTint;
  safeSetStorage('jaioon_jar_tint', validTint);
  document.querySelectorAll('.jar-tint-dot').forEach(b => {
    const active = btn ? (b === btn) : (b.dataset.jarTint === validTint);
    b.classList.toggle('active', active);
  });
  buildJarGlassSVGs(currentJarShape);
  if (btn) playGlassClink(1.18);
}

function setJarStyle(shape, btn) {
  const validShape = JAR_SHAPES.includes(shape) ? shape : 'classic';
  const changed = validShape !== currentJarShape;
  currentJarShape = validShape;
  buildJarGlassSVGs(validShape);
  renderJarStylePicker();

  safeSetStorage('jaioon_jar_shape', validShape);

  if (changed && jarMarbles.length) {
    const sp = JAR_SPECS[validShape];
    jarMarbles.forEach((m, i) => {
      m.entering = false;
      m.x = 160 + ((i % 5) - 2) * 14 + (Math.random() - 0.5) * 8;
      m.y = Math.min(m.y, sp.entryY + 42 + (i % 5) * 16);
      m.vx = (Math.random() - 0.5) * 3.2;
      m.vy = -1.8 - Math.random() * 2.2;
    });
  }
  if (btn) playGlassClink(1.06);
}

const JAR_DEFAULT_EMOJIS = {
  'เศร้า': '💧',
  'กังวล': '🌀',
  'เหนื่อย': '🌙',
  'หงุดหงิด': '🌧️',
  'เรื่องดีๆ': '✨'
};

function formatJarTagLabel(note) {
  const tag = String(note?.tag || '').trim();
  const emoji = String(note?.emoji || '').trim();
  if (!tag) return emoji;
  if (!emoji || emoji === tag || tag.startsWith(emoji)) {
    const icon = JAR_DEFAULT_EMOJIS[tag];
    return icon ? `${icon} ${tag}` : tag;
  }
  return `${emoji} ${tag}`;
}

function selectJarTag(btn) {
  document.querySelectorAll('.jar-tag-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  selectedJarTag = {
    tag: btn.dataset.tag,
    color: btn.dataset.color,
    emoji: btn.dataset.emoji
  };
  playTone(523, 0.08);
}

function dropNoteIntoJar() {
  const input = document.getElementById('jarNoteInput');
  const text = input.value.trim();
  if (!text) return showToast('พิมพ์ข้อความที่อยากระบายก่อนนะ');

  const noteObj = {
    id: Date.now(),
    text,
    tag: selectedJarTag.tag,
    color: selectedJarTag.color,
    emoji: selectedJarTag.emoji,
    size: 31 + Math.floor(Math.random() * 6),
    date: new Date().toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
  };

  const wrap = document.getElementById('jarVesselWrap');
  if (wrap) {
    wrap.classList.add('cork-open');
    clearTimeout(jarCorkTimer);
    jarCorkTimer = setTimeout(() => wrap.classList.remove('cork-open'), 850);
  }

  input.value = '';
  const data = loadUserData();
  data.jar.unshift(noteObj);
  saveUserData(data);

  initJarPhysicsCanvas();
  syncJarMarblesWithNotes(data.jar, noteObj.id);
  renderJar(true);
  if (typeof renderStats === 'function') renderStats();

  playTone(540, 0.08, 'sine', 0.045);
  setTimeout(() => playGlassClink(1.08), 360);
  setTimeout(() => playGlassClink(0.92), 540);
  showToast('หย่อนลูกแก้วความรู้สึกเก็บลงขวดโหลแล้ว');
}

function filterJarNotes(tag, btn) {
  activeJarFilter = tag;
  document.querySelectorAll('#jarFilterBar button').forEach(b => {
    b.className = 'btn btn-soft btn-sm';
  });
  btn.className = 'btn btn-primary btn-sm';
  renderJar();
}

function renderJar(skipSync = false) {
  const savedShape = safeGetStorage('jaioon_jar_shape');
  const targetShape = (savedShape && JAR_SHAPES.includes(savedShape)) ? savedShape : currentJarShape;
  const savedTint = safeGetStorage('jaioon_jar_tint');
  if (savedTint && JAR_TINTS[savedTint]) currentJarTint = savedTint;

  currentJarShape = targetShape;
  renderJarStylePicker();
  document.querySelectorAll('.jar-tint-dot').forEach(b => {
    b.classList.toggle('active', b.dataset.jarTint === currentJarTint);
  });
  buildJarGlassSVGs(targetShape);
  initJarPhysicsCanvas();

  const data = loadUserData();
  const notes = data.jar || [];
  document.getElementById('jarCountBadge').innerText = `${notes.length} ลูกแก้วในขวด`;

  if (!skipSync) syncJarMarblesWithNotes(notes);
  renderJarCanvasFrame();

  const filtered = activeJarFilter === 'ทั้งหมด' ? notes : notes.filter(n => n.tag === activeJarFilter);
  const listEl = document.getElementById('jarNotesList');
  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="color:var(--text-muted);font-size:0.9rem;">ยังไม่มีข้อความในหมวดนี้ ลองเขียนระบายใส่ขวดดูนะ 💌</p>`;
    return;
  }

  listEl.innerHTML = filtered.map(n => `
    <div class="jar-note-card" role="button" tabindex="0" style="background:${n.color};" onclick="openJarNote(${n.id})">
      <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:6px;opacity:0.8;">
        <strong>${escapeHtml(formatJarTagLabel(n))}</strong>
        <span>${n.date}</span>
      </div>
      <div style="font-size:0.9rem;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(n.text)}</div>
    </div>
  `).join('');
  listEl.querySelectorAll('.jar-note-card[role="button"]').forEach(card => {
    card.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); card.click(); }
    });
  });
}

function openJarNote(id) {
  const data = loadUserData();
  const note = data.jar.find(n => n.id === id);
  if (!note) return;

  document.getElementById('jarModalTag').innerText = formatJarTagLabel(note);
  document.getElementById('jarModalDate').innerText = `บันทึกเมื่อ ${note.date}`;
  const textBox = document.getElementById('jarModalText');
  textBox.style.background = note.color;
  textBox.innerText = note.text;

  document.getElementById('jarDeleteBtn').onclick = () => {
    const updated = loadUserData();
    updated.jar = updated.jar.filter(n => n.id !== id);
    saveUserData(updated);
    closeModal('jarNoteModal');
    renderJar();
    showToast('ปล่อยวางข้อความนี้เรียบร้อยแล้ว 🍃');
  };
  openModal('jarNoteModal');
}

// =========================================================
// RELAXATION GAMES — tabbed Cozy Glass Edition
// =========================================================
const BUILTIN_GAMES = [
  { id: 'bubble', icon: '🫧', label: 'บีบฟองสบู่เสียงหยดน้ำ', desc: 'แตะฟองสบู่ให้แตกเป็นเสียงหยดน้ำใสๆ ฟองสีทองซ่อนข้อความให้กำลังใจไว้ด้วยนะ' },
  { id: 'lantern', icon: '🏮', label: 'ปล่อยโคมลอยทิ้งความกังวล', desc: 'ท้องฟ้าเต็มไปด้วยโคมลอยอุ่นๆ พิมพ์เรื่องที่อยากปล่อยวางแล้วส่งโคมขึ้นฟ้าได้เลย' },
  { id: 'memory', icon: '🃏', label: 'จับคู่เมฆฝน & คำปลอบใจ', desc: 'จับคู่ภาพเมฆฝน สายฟ้า พระอาทิตย์ หยดน้ำ และคำปลอบใจ ยิ่งเลเวลสูงภาพยิ่งเพิ่มขึ้น' },
  { id: 'doodle', icon: '🎨', label: 'กระดานวาดเมฆระบายใจ', desc: 'วาดรูป ขีดเขียน หรือปั๊มก้อนเมฆน่ารักด้วยสีพาสเทลตามใจชอบ' },
  { id: 'color-memory', icon: '🧩', label: 'จำลำดับสี', desc: 'ฝึกสังเกตและจำลำดับสีที่สว่างขึ้นในแต่ละรอบ' },
  { id: 'star-hunt', icon: '⭐', label: 'ตามหาดาว', desc: 'แตะเก็บดาวให้ได้มากที่สุดภายใน 20 วินาที' },
  { id: 'kalimba', icon: '🎵', label: 'คาลิมบาใจอุ่น', desc: 'ดีดคาลิมบา 8 เสียงใส ๆ หรือเปิดเพลงกล่อมเบา ๆ ฟังสบาย' },
  { id: 'catch-heart', icon: '💛', label: 'รับใจอุ่นจากฟ้า', desc: 'เลื่อนเมฆน้อยรับหัวใจอุ่นและดาวทองจากท้องฟ้าใน 30 วินาที' },
];
let activeGameTab = null; // null = showing separated Game Lobby
let builtinDoodleColor = '#49313C';
let currentDrawingTool = 'pen';
let drawingUndoStack = [];
let drawingRedoStack = [];
let drawingPointerActive = false;
let drawingStrokeChanged = false;
let activePreviewDrawingId = null;
const DRAWING_GALLERY_LIMIT = 8;
let gameBubbleCanvas = null, gameBubbleCtx = null;
let gameBubbles = [], gameBubbleScore = 0, gameBubbleLoopStarted = false;
let gameLanternCanvas = null, gameLanternCtx = null, gameLanternLoopStarted = false;
let gameLanternResizeBound = false;
let customDrawColor = '#528F78';
let customDrawCleanup = null;
const GAME_BUBBLE_COLORS = ['#8ED8E8', '#A7E8CB', '#F7C6DB', '#D3C9F5', '#F9D98B'];
const GAME_MEMORY_ICONS = ['🌷', '☁️', '☕', '🌙', '🌱', '💛'];


function gameTypeEmoji(type) {
  return ({ wheel: '🎡', doodle: '🎨', stars: '⭐', mission: '🃏' })[type] || '🎮';
}

function getAllGameTabs() {
  const tabs = [...BUILTIN_GAMES];
  (siteConfig.customGames || []).forEach(g => tabs.push({
    id: 'custom_' + g.id,
    icon: gameTypeEmoji(g.type),
    label: g.title,
    desc: g.desc || 'กิจกรรมพักใจเพิ่มเติมจากผู้ดูแล',
    custom: g
  }));
  return tabs;
}

function stopAllTimedGames() {
  stopStarHunt(false);
  cancelColorMemorySequence();
  if (typeof stopKalimbaDemo === 'function') stopKalimbaDemo();
  if (typeof stopCatchHeartGame === 'function') stopCatchHeartGame(false);
}

function scrollGameLobby(dir) {
  const grid = document.getElementById('gameLobbyGrid');
  if (!grid) return;
  const step = Math.max(260, Math.round(grid.clientWidth * 0.72));
  grid.scrollBy({ left: dir * step, behavior: 'smooth' });
}

function scrollGameTabs(dir) {
  const bar = document.getElementById('gameTabsBar');
  if (!bar) return;
  const step = Math.max(220, Math.round(bar.clientWidth * 0.65));
  bar.scrollBy({ left: dir * step, behavior: 'smooth' });
}

function stepGameTab(delta) {
  const tabs = getAllGameTabs();
  if (!tabs.length) return;
  const idx = tabs.findIndex(t => t.id === activeGameTab);
  const next = tabs[(idx === -1 ? 0 : idx + delta + tabs.length) % tabs.length];
  if (next.custom) openCustomGame(next.custom);
  else switchGameTab(next.id);
}

function toggleGameLobbyLayout() {
  const grid = document.getElementById('gameLobbyGrid');
  const btn = document.getElementById('toggleLobbyLayoutBtn');
  const leftBtn = document.getElementById('lobbyScrollLeftBtn');
  const rightBtn = document.getElementById('lobbyScrollRightBtn');
  if (!grid) return;
  const expanded = grid.classList.toggle('grid-expanded');
  if (btn) btn.textContent = expanded ? 'กลับเป็นแบบเลื่อนแนวนอน' : 'ดูทั้งหมดแบบตาราง';
  if (leftBtn) leftBtn.style.display = expanded ? 'none' : 'grid';
  if (rightBtn) rightBtn.style.display = expanded ? 'none' : 'grid';
}

function bindHorizontalScroller(el) {
  if (!el || el.dataset.hscrollBound === '1') return;
  el.dataset.hscrollBound = '1';
  el.addEventListener('wheel', (e) => {
    if (el.classList.contains('grid-expanded')) return;
    if (el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  let isDown = false, startX = 0, startLeft = 0, moved = false;
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || el.classList.contains('grid-expanded')) return;
    isDown = true;
    moved = false;
    startX = e.pageX;
    startLeft = el.scrollLeft;
    el.classList.add('is-dragging');
  });
  window.addEventListener('mouseup', () => {
    if (!isDown) return;
    isDown = false;
    el.classList.remove('is-dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (!isDown) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 6) moved = true;
    if (moved) el.scrollLeft = startLeft - dx;
  });
  el.addEventListener('click', (e) => {
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      moved = false;
    }
  }, true);
}

function renderGameTabs() {
  const bar = document.getElementById('gameTabsBar');
  const lobbyGrid = document.getElementById('gameLobbyGrid');
  const tabs = getAllGameTabs();

  const countLabel = document.getElementById('gameLobbyCountLabel');
  if (countLabel) countLabel.textContent = `เลื่อนซ้าย-ขวาเพื่อเลือกเกม (${tabs.length} เกม)`;

  if (lobbyGrid) {
    lobbyGrid.innerHTML = '';
    tabs.forEach(tab => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'game-lobby-card' + (activeGameTab === tab.id ? ' active-card' : '');
      card.innerHTML = `
        <div class="game-lobby-icon">${tab.icon}</div>
        <div class="game-lobby-title">${escapeHtml(tab.label)}</div>
        <div class="game-lobby-desc">${escapeHtml(tab.desc)}</div>
        <span style="margin-top:auto;font-size:0.78rem;font-weight:700;color:var(--primary);">กดเข้าเล่นเกมนี้ →</span>`;
      card.addEventListener('click', () => tab.custom ? openCustomGame(tab.custom) : switchGameTab(tab.id));
      lobbyGrid.appendChild(card);
    });
  }

  if (bar) {
    bar.innerHTML = '';
    tabs.forEach(tab => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'game-tab-btn' + (activeGameTab === tab.id ? ' active' : '');
      button.dataset.gameTab = tab.id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', activeGameTab === tab.id ? 'true' : 'false');
      button.textContent = `${tab.icon} ${tab.label}`;
      button.addEventListener('click', () => tab.custom ? openCustomGame(tab.custom) : switchGameTab(tab.id));
      bar.appendChild(button);
    });
  }

  if (activeGameTab && !tabs.some(t => t.id === activeGameTab)) activeGameTab = null;
  updateGameTabUI();
}

function showGameLobby() {
  stopAllTimedGames();
  activeGameTab = null;
  updateGameTabUI();
  playTone(440, 0.06, 'sine', 0.035);
}

function leaveGameToHome() {
  showGameLobby();
  switchView('home');
}

function updateGameTabUI() {
  const lobbyView = document.getElementById('gameLobbyView');
  const tabsWrap = document.getElementById('gameTabsWrap');
  const backBtn = document.getElementById('backToGameLobbyBtn');
  const prevBtn = document.getElementById('prevGameBtn');
  const nextBtn = document.getElementById('nextGameBtn');
  const homeBtn = document.getElementById('backToHomeFromGameBtn');
  const inGame = !!activeGameTab;

  if (lobbyView) lobbyView.style.display = inGame ? 'none' : 'block';
  if (tabsWrap) tabsWrap.style.display = inGame ? 'flex' : 'none';
  if (backBtn) backBtn.style.display = inGame ? 'inline-flex' : 'none';
  if (prevBtn) prevBtn.style.display = inGame ? 'inline-flex' : 'none';
  if (nextBtn) nextBtn.style.display = inGame ? 'inline-flex' : 'none';
  if (homeBtn) homeBtn.style.display = inGame ? 'inline-flex' : 'none';

  document.querySelectorAll('#view-games .game-panel').forEach(panel => {
    const id = panel.id.replace('game-panel-', '');
    const active = inGame && (id === activeGameTab || (activeGameTab.startsWith('custom_') && id === 'custom'));
    panel.classList.toggle('active', active);
    panel.setAttribute('aria-hidden', active ? 'false' : 'true');
  });
  let activeBtn = null;
  document.querySelectorAll('#gameTabsBar .game-tab-btn').forEach(btn => {
    const active = btn.dataset.gameTab === activeGameTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) activeBtn = btn;
  });
  if (activeBtn && inGame) {
    requestAnimationFrame(() => {
      const tabsBar = document.getElementById('gameTabsBar');
      if (tabsBar && activeBtn) {
        const targetLeft = activeBtn.offsetLeft - (tabsBar.clientWidth - activeBtn.clientWidth) / 2;
        tabsBar.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      }
    });
  }
}

function switchGameTab(tab) {
  if (tab !== 'star-hunt') stopStarHunt(false);
  if (tab !== 'color-memory') cancelColorMemorySequence();
  if (tab !== 'kalimba' && typeof stopKalimbaDemo === 'function') stopKalimbaDemo();
  if (tab !== 'catch-heart' && typeof stopCatchHeartGame === 'function') stopCatchHeartGame(false);
  activeGameTab = tab;
  updateGameTabUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  playTone(440, 0.07, 'sine', 0.035);
  requestAnimationFrame(() => {
    if (tab === 'bubble') initBubbleGame();
    if (tab === 'lantern') initLanternCanvas();
    if (tab === 'doodle') { initBuiltInDoodleCanvas(); renderDrawingGallery(); }
    if (tab === 'catch-heart' && typeof updateCatchBestUI === 'function') updateCatchBestUI();
  });
}

// =========================================================
// NEW GAME 9: COZY KALIMBA (8-TINE THUMB PIANO)
// =========================================================
const KALIMBA_FREQS = [523.25, 587.33, 659.25, 698.46, 783.99, 880.00, 987.77, 1046.50];
const KALIMBA_NAMES = ['โด', 'เร', 'มี', 'ฟา', 'ซอล', 'ลา', 'ที', 'โด+'];
const KALIMBA_SONGS = {
  lullaby: { name: 'เพลงกล่อมเบา ๆ', notes: [[0,0],[2,420],[4,840],[2,1260],[5,1680],[4,2100],[2,2520],[0,3000]] },
  rain: { name: 'สายฝนอุ่น', notes: [[4,0],[2,320],[5,640],[3,960],[6,1280],[4,1600],[7,1920],[4,2300],[2,2620],[0,2960]] },
  stars: { name: 'ดาวตกยามค่ำ', notes: [[0,0],[4,360],[5,720],[4,1080],[3,1480],[2,1840],[1,2200],[0,2560],[2,2980],[4,3340],[7,3740]] }
};
let kalimbaTimers = [];

function playKalimbaNote(idx) {
  const freq = KALIMBA_FREQS[idx];
  if (!freq) return;
  const status = document.getElementById('kalimbaStatus');
  if (status) status.textContent = `กำลังดีดโน้ต: ${KALIMBA_NAMES[idx]}`;

  const tine = document.querySelector(`.kalimba-tine[data-note="${idx}"]`);
  if (tine) {
    tine.classList.remove('struck');
    void tine.offsetWidth;
    tine.classList.add('struck');
    setTimeout(() => tine.classList.remove('struck'), 280);
    const pop = document.createElement('span');
    pop.className = 'kalimba-note-pop';
    pop.textContent = '♪';
    tine.appendChild(pop);
    setTimeout(() => pop.remove(), 680);
  }

  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    osc1.connect(gain);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.045, now);
    osc2.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.2);
    osc2.stop(now + 1.2);
  } catch (e) {}
}

function stopKalimbaDemo() {
  kalimbaTimers.forEach(id => clearTimeout(id));
  kalimbaTimers = [];
}

function playKalimbaDemo(songKey) {
  stopKalimbaDemo();
  const song = KALIMBA_SONGS[songKey];
  if (!song) return;
  const status = document.getElementById('kalimbaStatus');
  if (status) status.textContent = `กำลังบรรเลง: ${song.name}`;
  song.notes.forEach(([noteIdx, delay]) => {
    const t = setTimeout(() => playKalimbaNote(noteIdx), delay);
    kalimbaTimers.push(t);
  });
  const endDelay = song.notes[song.notes.length - 1][1] + 900;
  kalimbaTimers.push(setTimeout(() => {
    const s = document.getElementById('kalimbaStatus');
    if (s) s.textContent = `จบเพลง "${song.name}" แล้ว ลองดีดต่อเองได้เลย`;
  }, endDelay));
}

document.addEventListener('keydown', (e) => {
  if (!document.getElementById('view-games')?.classList.contains('active')) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (activeGameTab === 'kalimba' && ['1','2','3','4','5','6','7','8'].includes(e.key)) {
    playKalimbaNote(parseInt(e.key, 10) - 1);
  }
});

// =========================================================
// NEW GAME 10: CATCH WARM HEARTS (30s SKY CATCHER)
// =========================================================
const CATCH_BEST_KEY = 'jaioon_catch_heart_best_v1';
let catchRunning = false;
let catchScore = 0;
let catchTimeLeft = 30;
let catchBasketX = 50; // percentage
let catchItems = [];
let catchRafId = null;
let catchCountdownTimer = null;
let catchSpawnTimer = null;
let catchLastFrame = 0;
let catchControlsBound = false;

function getCatchBest() {
  return Number(safeGetStorage(CATCH_BEST_KEY) || 0) || 0;
}

function updateCatchBestUI() {
  const bestEl = document.getElementById('catchHeartBest');
  if (bestEl) bestEl.textContent = String(getCatchBest());
}

function setCatchBasketX(pct) {
  catchBasketX = Math.max(10, Math.min(90, pct));
  const basket = document.getElementById('catchBasket');
  if (basket) basket.style.left = `${catchBasketX}%`;
}

function bindCatchControls() {
  if (catchControlsBound) return;
  catchControlsBound = true;
  const arena = document.getElementById('catchHeartArena');
  if (arena) {
    const moveFromClientX = (clientX) => {
      if (!catchRunning) return;
      const rect = arena.getBoundingClientRect();
      if (!rect.width) return;
      setCatchBasketX(((clientX - rect.left) / rect.width) * 100);
    };
    arena.addEventListener('pointermove', (e) => moveFromClientX(e.clientX));
    arena.addEventListener('pointerdown', (e) => moveFromClientX(e.clientX));
  }
  document.addEventListener('keydown', (e) => {
    if (!catchRunning || activeGameTab !== 'catch-heart') return;
    if (!document.getElementById('view-games')?.classList.contains('active')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); setCatchBasketX(catchBasketX - 7); }
    if (e.key === 'ArrowRight') { e.preventDefault(); setCatchBasketX(catchBasketX + 7); }
  });
}

function makeCatchItemSvg(type) {
  if (type === 'star') {
    return '<svg viewBox="0 0 28 28" width="28" height="28"><path d="m14 2 3.3 6.8 7.5 1.1-5.4 5.3 1.3 7.5L14 19.2 7.3 22.7l1.3-7.5-5.4-5.3 7.5-1.1L14 2Z" fill="#FFD56B" stroke="#C98A2C" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  if (type === 'drop') {
    return '<svg viewBox="0 0 24 28" width="22" height="26"><path d="M12 2C12 2 3 12 3 18a9 9 0 0 0 18 0C21 12 12 2 12 2Z" fill="#B8D5EA" stroke="#6E95B3" stroke-width="1.6"/></svg>';
  }
  return '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M14 24s-9.5-5.7-9.5-12.6A5.6 5.6 0 0 1 14 7.8a5.6 5.6 0 0 1 9.5 3.6C23.5 18.3 14 24 14 24Z" fill="#F279A8" stroke="#C14B7B" stroke-width="1.5" stroke-linejoin="round"/></svg>';
}

function spawnCatchItem() {
  const layer = document.getElementById('catchItemsLayer');
  if (!layer || !catchRunning) return;
  const r = Math.random();
  const type = r < 0.18 ? 'star' : r < 0.30 ? 'drop' : 'heart';
  const el = document.createElement('div');
  el.className = 'catch-falling-item';
  el.innerHTML = makeCatchItemSvg(type);
  const x = 10 + Math.random() * 80;
  el.style.left = `${x}%`;
  el.style.top = '-28px';
  layer.appendChild(el);
  catchItems.push({
    type,
    x,
    y: -10,
    speed: (type === 'star' ? 38 : type === 'drop' ? 34 : 28) + Math.random() * 14,
    el
  });
}

function showCatchPop(xPct, text, positive) {
  const layer = document.getElementById('catchItemsLayer');
  if (!layer) return;
  const pop = document.createElement('div');
  pop.className = 'catch-pop' + (positive ? '' : ' neg');
  pop.textContent = text;
  pop.style.left = `${xPct}%`;
  layer.appendChild(pop);
  setTimeout(() => pop.remove(), 650);
}

function stopCatchHeartGame(showSummary = false) {
  catchRunning = false;
  if (catchRafId) { cancelAnimationFrame(catchRafId); catchRafId = null; }
  if (catchCountdownTimer) { clearInterval(catchCountdownTimer); catchCountdownTimer = null; }
  if (catchSpawnTimer) { clearInterval(catchSpawnTimer); catchSpawnTimer = null; }
  const layer = document.getElementById('catchItemsLayer');
  if (layer) layer.innerHTML = '';
  catchItems = [];
  const btn = document.getElementById('catchHeartStartBtn');
  if (btn) btn.textContent = 'เริ่มรับใจอุ่น';
  if (showSummary) {
    const best = getCatchBest();
    if (catchScore > best) safeSetStorage(CATCH_BEST_KEY, String(catchScore));
    updateCatchBestUI();
    const status = document.getElementById('catchHeartStatus');
    if (status) status.textContent = `หมดเวลา! เก็บได้ ${catchScore} คะแนน · เก่งมากเลย`;
    playTone(587.33, 0.14, 'sine', 0.05);
    setTimeout(() => playTone(783.99, 0.18, 'sine', 0.05), 110);
  }
}

function startCatchHeartGame() {
  stopCatchHeartGame(false);
  bindCatchControls();
  updateCatchBestUI();
  catchRunning = true;
  catchScore = 0;
  catchTimeLeft = 30;
  setCatchBasketX(50);
  const scoreEl = document.getElementById('catchHeartScore');
  const timeEl = document.getElementById('catchHeartTime');
  const statusEl = document.getElementById('catchHeartStatus');
  const btn = document.getElementById('catchHeartStartBtn');
  if (scoreEl) scoreEl.textContent = '0';
  if (timeEl) timeEl.textContent = '30';
  if (statusEl) statusEl.textContent = 'รับหัวใจ (+1) และดาวทอง (+3) หลบหยดฝนกันนะ!';
  if (btn) btn.textContent = 'เริ่มรอบใหม่';

  spawnCatchItem();
  catchSpawnTimer = setInterval(spawnCatchItem, 780);
  catchCountdownTimer = setInterval(() => {
    catchTimeLeft -= 1;
    const tEl = document.getElementById('catchHeartTime');
    if (tEl) tEl.textContent = String(Math.max(0, catchTimeLeft));
    if (catchTimeLeft <= 0) stopCatchHeartGame(true);
  }, 1000);

  catchLastFrame = performance.now();
  const loop = (now) => {
    if (!catchRunning) return;
    const dt = Math.min(0.05, (now - catchLastFrame) / 1000);
    catchLastFrame = now;
    const kept = [];
    for (const item of catchItems) {
      item.y += item.speed * dt;
      item.el.style.top = `${item.y}%`;
      if (item.y >= 76 && item.y <= 93 && Math.abs(item.x - catchBasketX) <= 13) {
        if (item.type === 'star') {
          catchScore += 3;
          showCatchPop(item.x, '+3', true);
          playTone(783.99, 0.1, 'sine', 0.045);
        } else if (item.type === 'drop') {
          catchScore = Math.max(0, catchScore - 1);
          showCatchPop(item.x, '-1', false);
          playTone(293.66, 0.09, 'sine', 0.035);
        } else {
          catchScore += 1;
          showCatchPop(item.x, '+1', true);
          playTone(587.33, 0.08, 'sine', 0.04);
        }
        const sEl = document.getElementById('catchHeartScore');
        if (sEl) sEl.textContent = String(catchScore);
        item.el.remove();
        continue;
      }
      if (item.y > 106) {
        item.el.remove();
        continue;
      }
      kept.push(item);
    }
    catchItems = kept;
    catchRafId = requestAnimationFrame(loop);
  };
  catchRafId = requestAnimationFrame(loop);
}

// New built-in mini-games: color sequence, star hunt, and flower garden.
let colorMemorySequence = [];
let colorMemoryLevel = 0;
let colorMemoryInputIndex = 0;
let colorMemoryBusy = false;
let colorMemoryRunId = 0;
let starHuntTimer = null;
let starHuntScore = 0;
let starHuntTimeLeft = 20;

function setColorMemoryStatus(message) {
  const el = document.getElementById('colorMemoryStatus');
  if (el) el.textContent = message;
}

function cancelColorMemorySequence() {
  colorMemoryRunId++;
  colorMemoryBusy = false;
  document.querySelectorAll('.color-memory-pad').forEach(pad => pad.classList.remove('lit'));
}

async function startColorMemoryGame() {
  cancelColorMemorySequence();
  const runId = colorMemoryRunId;
  colorMemorySequence = [];
  colorMemoryLevel = 0;
  const levelEl = document.getElementById('colorMemoryLevel');
  if (levelEl) levelEl.textContent = '0';
  await nextColorMemoryRound(runId);
}

async function nextColorMemoryRound(runId = colorMemoryRunId) {
  if (runId !== colorMemoryRunId) return;
  colorMemoryLevel++;
  colorMemorySequence.push(Math.floor(Math.random() * 4));
  colorMemoryInputIndex = 0;
  colorMemoryBusy = true;
  const levelEl = document.getElementById('colorMemoryLevel');
  if (levelEl) levelEl.textContent = String(colorMemoryLevel);
  setColorMemoryStatus('สังเกตลำดับสีให้ดีนะ…');
  await new Promise(resolve => setTimeout(resolve, 450));
  for (const colorIndex of colorMemorySequence) {
    if (runId !== colorMemoryRunId) return;
    const pad = document.querySelector(`.color-memory-pad[data-pad="${colorIndex}"]`);
    if (pad) pad.classList.add('lit');
    playTone([523, 587, 659, 784][colorIndex], 0.18, 'sine', 0.045);
    await new Promise(resolve => setTimeout(resolve, 420));
    if (pad) pad.classList.remove('lit');
    await new Promise(resolve => setTimeout(resolve, 180));
  }
  if (runId !== colorMemoryRunId) return;
  colorMemoryBusy = false;
  setColorMemoryStatus('ถึงตาคุณแล้ว! แตะสีตามลำดับที่เห็น');
}

function handleColorMemoryTap(index) {
  if (colorMemoryBusy || !colorMemorySequence.length || !Number.isInteger(index) || index < 0 || index > 3) return;
  const pad = document.querySelector(`.color-memory-pad[data-pad="${index}"]`);
  if (pad) { pad.classList.add('lit'); setTimeout(() => pad.classList.remove('lit'), 150); }
  if (colorMemorySequence[colorMemoryInputIndex] !== index) {
    cancelColorMemorySequence();
    colorMemorySequence = [];
    colorMemoryLevel = 0;
    const levelEl = document.getElementById('colorMemoryLevel');
    if (levelEl) levelEl.textContent = '0';
    setColorMemoryStatus('ไม่เป็นไรนะ ลองเริ่มรอบใหม่ได้เลย');
    playTone(220, 0.2, 'sine', 0.04);
    return;
  }
  colorMemoryInputIndex++;
  playTone([523, 587, 659, 784][index], 0.1, 'sine', 0.04);
  if (colorMemoryInputIndex === colorMemorySequence.length) {
    const runId = colorMemoryRunId;
    colorMemoryBusy = true;
    setColorMemoryStatus('ถูกต้อง! เพิ่มอีกหนึ่งสีในรอบถัดไป ✨');
    setTimeout(() => nextColorMemoryRound(runId), 700);
  }
}

function stopStarHunt(showMessage = false) {
  if (starHuntTimer) clearInterval(starHuntTimer);
  starHuntTimer = null;
  const target = document.getElementById('starHuntTarget');
  const start = document.getElementById('starHuntStartBtn');
  if (target) target.disabled = true;
  if (start) start.disabled = false;
  if (showMessage) {
    const status = document.getElementById('starHuntStatus');
    if (status) status.textContent = `หมดเวลาแล้ว! คุณเก็บดาวได้ ${starHuntScore} ดวง 🌟`;
  }
}

function placeStarTarget() {
  const target = document.getElementById('starHuntTarget');
  if (!target) return;
  target.style.left = `${10 + Math.random() * 80}%`;
  target.style.top = `${14 + Math.random() * 72}%`;
}

function startStarHunt() {
  stopStarHunt(false);
  starHuntScore = 0;
  starHuntTimeLeft = 20;
  const score = document.getElementById('starHuntScore');
  const time = document.getElementById('starHuntTime');
  const status = document.getElementById('starHuntStatus');
  const target = document.getElementById('starHuntTarget');
  const start = document.getElementById('starHuntStartBtn');
  if (score) score.textContent = '0';
  if (time) time.textContent = '20';
  if (status) status.textContent = 'เริ่มแล้ว! ตามหาดาวให้ไวเลย';
  if (target) target.disabled = false;
  if (start) start.disabled = true;
  placeStarTarget();
  starHuntTimer = setInterval(() => {
    starHuntTimeLeft = Math.max(0, starHuntTimeLeft - 1);
    if (time) time.textContent = String(starHuntTimeLeft);
    if (starHuntTimeLeft <= 0) stopStarHunt(true);
  }, 1000);
}

function hitStarTarget() {
  if (!starHuntTimer) return;
  starHuntScore++;
  const score = document.getElementById('starHuntScore');
  if (score) score.textContent = String(starHuntScore);
  playTone(740 + Math.min(starHuntScore, 8) * 25, 0.09, 'sine', 0.045);
  placeStarTarget();
}

function renderCustomGames() {
  renderGameTabs();
  if (activeGameTab && activeGameTab.startsWith('custom_')) {
    const id = activeGameTab.slice(7);
    const game = (siteConfig.customGames || []).find(g => String(g.id) === id);
    if (game) openCustomGame(game, false);
    else showGameLobby();
  }
}

// Drawing studio — freehand tools, history, saved gallery and optional Firebase sync.
function getDrawingGalleryStorageKey() {
  return `jaioon_drawing_gallery_${currentUser?.uid || 'guest'}`;
}

function readDrawingGallery() {
  try {
    const value = JSON.parse(safeGetStorage(getDrawingGalleryStorageKey()) || '[]');
    return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && item.id.length < 64 && item.id.includes('_') && typeof item.imageDataUrl === 'string' && item.imageDataUrl.startsWith('data:image/jpeg;base64,')) : [];
  } catch (error) { return []; }
}

function writeDrawingGallery(items) {
  safeSetStorage(getDrawingGalleryStorageKey(), JSON.stringify(items.slice(0, DRAWING_GALLERY_LIMIT)));
}

function updateDrawingSizeLabel(value) {
  const label = document.getElementById('drawingSizeValue');
  if (label) label.textContent = String(value);
}

function setDrawingTool(tool) {
  if (!['pen', 'marker', 'eraser'].includes(tool)) return;
  currentDrawingTool = tool;
  document.querySelectorAll('[data-draw-tool]').forEach(button => {
    const active = button.dataset.drawTool === tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const canvas = document.getElementById('builtinDoodleCanvas');
  if (canvas) canvas.style.cursor = tool === 'eraser' ? 'cell' : 'crosshair';
}

function setDrawingColor(color) {
  if (!/^#[0-9a-f]{6}$/i.test(String(color))) return;
  builtinDoodleColor = color;
  const input = document.getElementById('drawingColorInput');
  if (input && input.value.toLowerCase() !== color.toLowerCase()) input.value = color;
  document.querySelectorAll('.drawing-color-dot').forEach(button => button.classList.toggle('active', button.dataset.bcolor.toLowerCase() === color.toLowerCase()));
}

function setBuiltInDoodleColor(button) {
  if (!button?.dataset?.bcolor) return;
  setDrawingColor(button.dataset.bcolor);
  playTone(523, 0.06, 'sine', 0.03);
}

function getDoodleContext() {
  const canvas = document.getElementById('builtinDoodleCanvas');
  return canvas ? { canvas, ctx: canvas.getContext('2d') } : null;
}

function pushDrawingSnapshot() {
  const state = getDoodleContext();
  if (!state) return;
  drawingUndoStack.push(state.ctx.getImageData(0, 0, state.canvas.width, state.canvas.height));
  if (drawingUndoStack.length > 9) drawingUndoStack.shift();
  drawingRedoStack = [];
}

function restoreDrawingSnapshot(snapshot) {
  const state = getDoodleContext();
  if (!state || !snapshot) return;
  state.ctx.putImageData(snapshot, 0, 0);
}

function undoDrawing() {
  if (drawingUndoStack.length < 2) return showToast('ยังไม่มีรายการให้ย้อนกลับ');
  const state = getDoodleContext();
  if (!state) return;
  drawingRedoStack.push(drawingUndoStack.pop());
  restoreDrawingSnapshot(drawingUndoStack[drawingUndoStack.length - 1]);
  playTone(440, 0.06, 'sine', 0.025);
}

function redoDrawing() {
  if (!drawingRedoStack.length) return showToast('ไม่มีรายการให้ทำซ้ำ');
  const state = getDoodleContext();
  if (!state) return;
  const next = drawingRedoStack.pop();
  drawingUndoStack.push(next);
  if (drawingUndoStack.length > 9) drawingUndoStack.shift();
  restoreDrawingSnapshot(next);
  playTone(523, 0.06, 'sine', 0.025);
}

function initBuiltInDoodleCanvas() {
  const canvas = document.getElementById('builtinDoodleCanvas');
  if (!canvas) return;
  if (canvas.dataset.bound === '1') { renderDrawingGallery(); return; }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawingUndoStack = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  drawingRedoStack = [];
  canvas.dataset.bound = '1';
  const point = event => {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drawingPointerActive = true;
    drawingStrokeChanged = false;
    drawingRedoStack = [];
    canvas.setPointerCapture?.(event.pointerId);
    const p = point(event);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drawingPointerActive) return;
    const p = point(event);
    const size = Math.max(1, Number(document.getElementById('builtinBrushSize')?.value || 5));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (currentDrawingTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.lineWidth = size * 2.6;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = builtinDoodleColor;
      ctx.globalAlpha = currentDrawingTool === 'marker' ? 0.30 : 1;
      ctx.lineWidth = currentDrawingTool === 'marker' ? size * 2.2 : size;
    }
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
    drawingStrokeChanged = true;
  });
  const finishStroke = () => {
    if (!drawingPointerActive) return;
    drawingPointerActive = false;
    if (drawingStrokeChanged) pushDrawingSnapshot();
    drawingStrokeChanged = false;
  };
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  renderDrawingGallery();
}

function stampCloudOnDoodle() {
  const state = getDoodleContext();
  if (!state) return;
  const { canvas, ctx } = state;
  initBuiltInDoodleCanvas();
  const cx = 140 + Math.random() * (canvas.width - 280);
  const cy = 110 + Math.random() * (canvas.height - 220);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = builtinDoodleColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-24, 6, 20, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(-4, -10, 24, Math.PI, Math.PI * 2);
  ctx.arc(24, 4, 19, Math.PI * 1.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5C463B';
  ctx.beginPath();
  ctx.arc(-9, 4, 2.8, 0, Math.PI * 2);
  ctx.arc(9, 4, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5C463B';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 7, 5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
  pushDrawingSnapshot();
  playTone(659.25, 0.11, 'sine', 0.045);
}

function addDrawingText() {
  const textValue = prompt('พิมพ์ข้อความที่ต้องการใส่ในภาพ');
  if (textValue === null || !textValue.trim()) return;
  const state = getDoodleContext();
  if (!state) return;
  const { canvas, ctx } = state;
  const size = Math.max(14, Number(document.getElementById('builtinBrushSize')?.value || 5) * 3);
  ctx.save();
  ctx.fillStyle = builtinDoodleColor;
  ctx.font = `600 ${size}px Kodchasan, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = textValue.trim().slice(0, 180).split(/\n/).slice(0, 5);
  lines.forEach((line, index) => ctx.fillText(line.slice(0, 34), canvas.width / 2, canvas.height / 2 + (index - (lines.length - 1) / 2) * (size * 1.35), canvas.width - 80));
  ctx.restore();
  pushDrawingSnapshot();
}

function clearBuiltInDoodle() {
  const state = getDoodleContext();
  if (!state) return;
  if (!confirm('ล้างภาพบนผืนผ้าใบใช่ไหม? ผลงานที่บันทึกไว้ในแกลเลอรีจะไม่ถูกลบ')) return;
  state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
  state.ctx.fillStyle = '#FFFFFF';
  state.ctx.fillRect(0, 0, state.canvas.width, state.canvas.height);
  pushDrawingSnapshot();
  playTone(440, 0.08, 'sine', 0.03);
}

function createDrawingImageData() {
  const state = getDoodleContext();
  if (!state) return '';
  let scale = Math.min(1, 1100 / state.canvas.width);
  for (let attempt = 0; attempt < 7; attempt++) {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.max(500, Math.round(state.canvas.width * scale));
    exportCanvas.height = Math.max(290, Math.round(state.canvas.height * scale));
    const exportCtx = exportCanvas.getContext('2d');
    exportCtx.fillStyle = '#FFFFFF';
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    exportCtx.drawImage(state.canvas, 0, 0, exportCanvas.width, exportCanvas.height);
    for (const quality of [0.82, 0.72, 0.62]) {
      const url = exportCanvas.toDataURL('image/jpeg', quality);
      if (url.length <= 400000) return url;
    }
    scale *= 0.82;
  }
  return '';
}

function downloadCurrentDrawing() {
  const state = getDoodleContext();
  if (!state) return;
  const anchor = document.createElement('a');
  anchor.href = state.canvas.toDataURL('image/png');
  anchor.download = `jai-oon-drawing-${getBangkokDateKey()}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function formatDrawingDate(timestamp) {
  return new Date(Number(timestamp) || Date.now()).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
}

function renderDrawingGallery() {
  const grid = document.getElementById('savedDrawingGallery');
  if (!grid) return;
  const items = readDrawingGallery().sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  const count = document.getElementById('drawingGalleryCount');
  const status = document.getElementById('drawingGalleryStatus');
  if (count) count.textContent = `${items.length} ภาพ`;
  if (status) status.textContent = currentUser ? 'ผลงานของบัญชีนี้จะซิงก์กับ Firebase เมื่อเชื่อมต่อสำเร็จ' : 'โหมดผู้เยี่ยมชม: เก็บผลงานไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น';
  if (!items.length) {
    grid.innerHTML = '<div class="drawing-gallery-empty">ยังไม่มีภาพที่บันทึกไว้ ลองวาดภาพแรกของคุณแล้วกด “บันทึกผลงาน” นะ</div>';
    return;
  }
  grid.innerHTML = items.map(item => `<div class="drawing-gallery-card"><img src="${item.imageDataUrl}" alt="${escapeHtml(item.title || 'ภาพวาดใจอุ่น')}"><div class="drawing-gallery-meta"><strong>${escapeHtml(item.title || 'ภาพวาดของฉัน')}</strong><small>${escapeHtml(formatDrawingDate(item.createdAt))}${item.synced ? ' · ซิงก์แล้ว' : ' · บันทึกในเครื่อง'}</small></div><div class="drawing-gallery-actions"><button type="button" class="btn btn-soft btn-sm" onclick="openSavedDrawing('${item.id}')">เปิดดู</button><button type="button" class="btn btn-soft btn-sm" onclick="downloadSavedDrawing('${item.id}')">โหลด</button></div></div>`).join('');
}

function syncDrawingToCloud(item) {
  const uid = firebaseAuth?.currentUser?.uid;
  if (!uid || !firestore || !item?.id) return Promise.resolve(false);
  return firestore.collection('users').doc(uid).collection('private').doc(`drawing_${item.id}`).set({
    kind: 'drawing', title: String(item.title || 'ภาพวาดของฉัน').slice(0, 60),
    imageDataUrl: item.imageDataUrl, createdAtMs: Number(item.createdAt) || Date.now(),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true }).then(() => true).catch(error => {
    console.warn('Drawing cloud sync failed:', error?.code || 'write_failed');
    return false;
  });
}

async function loadCloudDrawingGallery() {
  const uid = firebaseAuth?.currentUser?.uid;
  if (!uid || !firestore) { renderDrawingGallery(); return; }
  try {
    const snap = await firestore.collection('users').doc(uid).collection('private').get();
    const remote = [];
    snap.forEach(doc => {
      const data = doc.data() || {};
      const drawingId = doc.id.startsWith('drawing_') ? doc.id.slice(8) : '';
      if (data.kind === 'drawing' && drawingId.includes('_') && typeof data.imageDataUrl === 'string' && data.imageDataUrl.startsWith('data:image/jpeg;base64,')) remote.push({
        id: drawingId, title: data.title || 'ภาพวาดของฉัน',
        imageDataUrl: data.imageDataUrl, createdAt: Number(data.createdAtMs) || Date.now(), synced: true
      });
    });
    const local = readDrawingGallery();
    const known = new Set(remote.map(item => item.id));
    const merged = [...remote, ...local.filter(item => !known.has(item.id))].sort((a, b) => Number(b.createdAt) - Number(a.createdAt)).slice(0, DRAWING_GALLERY_LIMIT);
    writeDrawingGallery(merged);
    for (const item of merged) {
      if (!item.synced) {
        item.synced = await syncDrawingToCloud(item);
        writeDrawingGallery(merged);
      }
    }
    renderDrawingGallery();
  } catch (error) {
    console.warn('Drawing gallery load failed:', error?.code || 'read_failed');
    renderDrawingGallery();
  }
}

async function saveCurrentDrawing() {
  const dataUrl = createDrawingImageData();
  if (!dataUrl) return showToast('บันทึกภาพไม่สำเร็จ ลองลดรายละเอียดภาพแล้วบันทึกอีกครั้ง');
  const titleInput = document.getElementById('drawingTitleInput');
  const title = String(titleInput?.value || '').trim().slice(0, 60) || `ภาพวาด ${formatDrawingDate(Date.now())}`;
  const item = { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, title, imageDataUrl: dataUrl, createdAt: Date.now(), synced: false };
  const previous = readDrawingGallery();
  const next = [item, ...previous].slice(0, DRAWING_GALLERY_LIMIT);
  writeDrawingGallery(next);
  const synced = await syncDrawingToCloud(item);
  item.synced = synced;
  writeDrawingGallery(next);
  const removed = previous.slice(DRAWING_GALLERY_LIMIT - 1);
  const uid = firebaseAuth?.currentUser?.uid;
  if (uid && firestore) {
    for (const old of removed) {
      try { await firestore.collection('users').doc(uid).collection('private').doc(`drawing_${old.id}`).delete(); } catch (error) {}
    }
  }
  renderDrawingGallery();
  showToast(synced ? 'บันทึกผลงานและซิงก์กับบัญชีแล้ว' : 'บันทึกผลงานไว้ในเบราว์เซอร์นี้แล้ว');
}

function openSavedDrawing(id) {
  const item = readDrawingGallery().find(entry => entry.id === id);
  if (!item) return;
  activePreviewDrawingId = id;
  const title = document.getElementById('drawingPreviewTitle');
  const date = document.getElementById('drawingPreviewDate');
  const image = document.getElementById('drawingPreviewImage');
  if (title) title.textContent = item.title || 'ภาพวาดของฉัน';
  if (date) date.textContent = `บันทึกเมื่อ ${formatDrawingDate(item.createdAt)}`;
  if (image) image.src = item.imageDataUrl;
  openModal('drawingPreviewModal');
}

function downloadSavedDrawing(id) {
  const item = readDrawingGallery().find(entry => entry.id === id);
  if (!item) return;
  const anchor = document.createElement('a');
  anchor.href = item.imageDataUrl;
  anchor.download = `${String(item.title || 'jai-oon-drawing').replace(/[^\p{L}\p{N}_-]+/gu, '-')}.jpg`;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
}

async function deleteSavedDrawing(id) {
  const item = readDrawingGallery().find(entry => entry.id === id);
  if (!item) return;
  if (!confirm(`ต้องการลบผลงาน “${item.title || 'ภาพวาดนี้'}” ใช่ไหม?`)) return;
  writeDrawingGallery(readDrawingGallery().filter(entry => entry.id !== id));
  const uid = firebaseAuth?.currentUser?.uid;
  if (uid && firestore) {
    try { await firestore.collection('users').doc(uid).collection('private').doc(`drawing_${id}`).delete(); } catch (error) {}
  }
  if (activePreviewDrawingId === id) { closeModal('drawingPreviewModal'); activePreviewDrawingId = null; }
  renderDrawingGallery();
  showToast('ลบผลงานแล้ว');
}

function openCustomGame(game, playSound = true) {
  if (!game) return;
  activeGameTab = 'custom_' + game.id;
  const title = document.getElementById('customGameTitle');
  const desc = document.getElementById('customGameDesc');
  const body = document.getElementById('customGameBody');
  if (!title || !desc || !body) return;
  title.textContent = `${gameTypeEmoji(game.type)} ${game.title}`;
  desc.textContent = game.desc || 'กิจกรรมฮีลใจพิเศษจากผู้ดูแล';
  body.innerHTML = '';

  if (game.type === 'wheel') {
    body.innerHTML = `<div class="game-breath-layout"><div id="customWheelResult" class="game-reply" style="width:100%;max-width:540px;padding:24px;font-size:1.08rem;font-weight:700;text-align:center;">กดปุ่มเพื่อสุ่มกิจกรรมพักใจ 🎡</div><button id="customWheelButton" class="btn btn-primary">🎡 หมุนวงล้อสุ่ม!</button></div>`;
    const activities = ['ดื่มน้ำเปล่าช้าๆ 1 แก้ว 💧', 'ยืดเส้นยืดสายเบาๆ 1 นาที 🌿', 'มองออกไปนอกหน้าต่างดูท้องฟ้า ☁️', 'ฟังเพลงที่ชอบสัก 1 เพลง 🎵', 'เขียนชมตัวเอง 1 อย่าง 💛', 'พักสายตาจากหน้าจอสักครู่ 🌙'];
    document.getElementById('customWheelButton').onclick = () => {
      const box = document.getElementById('customWheelResult');
      let count = 0;
      const timer = setInterval(() => {
        box.textContent = '✨ ' + activities[Math.floor(Math.random() * activities.length)];
        if (++count >= 12) { clearInterval(timer); playTone(659.25, 0.16); }
      }, 80);
    };
  } else if (game.type === 'doodle') {
    body.innerHTML = `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      ${['#528F78','#E28263','#8A76A8','#F59E0B','#3B82F6','#EC4899','#334155'].map(color => `<button type="button" class="game-color-dot" data-color="${color}" style="background:${color}" aria-label="เลือกสี ${color}"></button>`).join('')}
      <button id="clearCustomDraw" class="btn btn-soft btn-sm" style="margin-left:auto;">ล้างกระดาน</button>
    </div><canvas id="customDrawCanvas" class="custom-draw-canvas" width="900" height="360" aria-label="กระดานวาดรูป"></canvas>`;
    body.querySelectorAll('[data-color]').forEach(btn => btn.addEventListener('click', () => { customDrawColor = btn.dataset.color; }));
    document.getElementById('clearCustomDraw').onclick = () => clearCustomDrawCanvas();
    initCustomDrawCanvas();
  } else if (game.type === 'stars') {
    body.innerHTML = `<p class="section-desc" style="text-align:center;margin-bottom:12px;">แตะบนท้องฟ้าเพื่อจุดประกายดาวเล็กๆ ให้เต็มท้องฟ้า ✨</p><div class="game-canvas-frame" style="background:#111A35;"><canvas id="customStarCanvas" aria-label="ท้องฟ้าสำหรับแตะสร้างดาว"></canvas></div>`;
    initCustomStarCanvas();
  } else {
    const missions = ['ดื่มน้ำสักแก้ว แล้วพักไหล่ให้สบาย 💧', 'ยืดเส้นยืดสายเบาๆ สักครู่ 🌿', 'มองหาสิ่งน่ารัก 3 อย่างรอบตัว 🌷', 'ส่งข้อความดีๆ ให้คนที่ไว้ใจ 💌', 'พักสายตาและมองไกลๆ สัก 20 วินาที ☁️', 'เขียนสิ่งหนึ่งที่ตัวเองภูมิใจในวันนี้ 💛'];
    body.innerHTML = `<div class="game-breath-layout"><div id="customMissionResult" class="game-reply" style="width:100%;max-width:540px;padding:24px;font-size:1.02rem;text-align:center;">เปิดการ์ดเพื่อรับภารกิจดูแลใจเล็กๆ นะ</div><button id="customMissionButton" class="btn btn-secondary">🃏 เปิดการ์ดภารกิจ</button></div>`;
    document.getElementById('customMissionButton').onclick = () => {
      document.getElementById('customMissionResult').textContent = missions[Math.floor(Math.random() * missions.length)];
      playTone(587.33, 0.14);
    };
  }
  updateGameTabUI();
  if (playSound) playTone(523.25, 0.08, 'sine', 0.035);
  if (game.type === 'stars') requestAnimationFrame(resizeCustomStarCanvas);
}

// Game 1: floating bubbles. Touch / click any bubble to pop it.
function initBubbleGame() {
  gameBubbleCanvas = document.getElementById('bubbleCanvas');
  if (!gameBubbleCanvas) return;
  gameBubbleCtx = gameBubbleCanvas.getContext('2d');
  resizeBubbleCanvas();
  if (!gameBubbleCanvas.dataset.bound) {
    gameBubbleCanvas.addEventListener('pointerdown', handleBubblePop);
    gameBubbleCanvas.dataset.bound = '1';
  }
  if (!gameBubbleLoopStarted) {
    gameBubbleLoopStarted = true;
    requestAnimationFrame(animateBubbles);
  }
}
function resizeBubbleCanvas() {
  if (!gameBubbleCanvas) gameBubbleCanvas = document.getElementById('bubbleCanvas');
  if (!gameBubbleCanvas || !gameBubbleCanvas.parentElement) return;
  const box = gameBubbleCanvas.parentElement.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  gameBubbleCanvas.width = Math.round(box.width * dpr);
  gameBubbleCanvas.height = Math.round(box.height * dpr);
  gameBubbleCtx = gameBubbleCanvas.getContext('2d');
  gameBubbleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  gameBubbleCanvas._logicalWidth = box.width;
  gameBubbleCanvas._logicalHeight = box.height;
}
let gameBubbleRipples = [];
function playBubblePop(isGold = false, radius = 24) {
  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Realistic water droplet sound (Minnaert upward pitch-sweep resonance)
    const sizeFactor = Math.max(0.75, Math.min(1.35, 28 / Math.max(14, radius)));
    const startFreq = (380 + Math.random() * 140) * sizeFactor;
    const endFreq = startFreq * (2.55 + Math.random() * 0.45);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(endFreq * 0.85, now);
    filter.Q.setValueAtTime(3.2, now);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.088);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.075);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.165);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // Delicate secondary droplet resonance ("plip" shimmer)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    const secondStart = endFreq * (isGold ? 1.15 : 0.82);
    osc2.frequency.setValueAtTime(secondStart, now + 0.045);
    osc2.frequency.exponentialRampToValueAtTime(secondStart * 1.38, now + 0.13);
    gain2.gain.setValueAtTime(0.0001, now + 0.045);
    gain2.gain.exponentialRampToValueAtTime(isGold ? 0.14 : 0.075, now + 0.06);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.045);
    osc2.stop(now + 0.22);
  } catch (e) {
    playTone(880, 0.12, 'sine', 0.08);
  }
}
function handleBubblePop(event) {
  if (!gameBubbleCanvas) return;
  const rect = gameBubbleCanvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  for (let i = gameBubbles.length - 1; i >= 0; i--) {
    const bubble = gameBubbles[i];
    if (Math.hypot(x - bubble.x, y - bubble.y) <= bubble.r + 9) {
      const gold = bubble.gold;
      playBubblePop(gold, bubble.r);
      gameBubbleRipples.push({ x: bubble.x, y: bubble.y, r: bubble.r * 0.4, maxR: bubble.r * 2.1, alpha: 0.75, color: bubble.color });
      gameBubbleScore += gold ? 5 : 1;
      const score = document.getElementById('bubbleScore');
      if (score) score.textContent = gameBubbleScore;
      if (gold) {
        const lines = (siteConfig.customQuotes || DEFAULT_CONFIG.customQuotes || ['เธอทำได้ดีแล้วนะ 💛']);
        const toast = document.getElementById('bubbleGoldToast');
        if (toast) {
          toast.textContent = '✨ ' + lines[Math.floor(Math.random() * lines.length)];
          toast.style.display = 'block';
          clearTimeout(toast._hideTimer);
          toast._hideTimer = setTimeout(() => { toast.style.display = 'none'; }, 2800);
        }
      }
      gameBubbles.splice(i, 1);
      break;
    }
  }
}
function animateBubbles() {
  const visible = document.getElementById('view-games')?.classList.contains('active')
    && document.getElementById('game-panel-bubble')?.classList.contains('active');
  if (!visible) {
    gameBubbleLoopStarted = false;
    return;
  }
  if (gameBubbleCtx && gameBubbleCanvas && gameBubbleCanvas._logicalWidth) {
    const ctx = gameBubbleCtx, width = gameBubbleCanvas._logicalWidth, height = gameBubbleCanvas._logicalHeight;
    ctx.clearRect(0, 0, width, height);
    if (gameBubbles.length < 13 && Math.random() < 0.055) {
      const gold = Math.random() < 0.13;
      const radius = gold ? 25 : 17 + Math.random() * 17;
      gameBubbles.push({ x: radius + Math.random() * Math.max(1, width - radius * 2), y: height + radius, r: radius, speed: 0.55 + Math.random() * 0.75, drift: (Math.random() - 0.5) * 0.45, phase: Math.random() * Math.PI * 2, gold, color: gold ? '#F5C968' : GAME_BUBBLE_COLORS[Math.floor(Math.random() * GAME_BUBBLE_COLORS.length)] });
    }
    for (let i = gameBubbles.length - 1; i >= 0; i--) {
      const b = gameBubbles[i];
      b.y -= b.speed; b.x += Math.sin(b.y * 0.018 + b.phase) * b.drift;
      const grad = ctx.createRadialGradient(b.x - b.r * .32, b.y - b.r * .34, 2, b.x, b.y, b.r);
      grad.addColorStop(0, 'rgba(255,255,255,.92)'); grad.addColorStop(.25, b.color + '88'); grad.addColorStop(1, b.color + '22');
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = b.color; ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x - b.r * .28, b.y - b.r * .3, Math.max(2, b.r * .13), 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.fill();
      if (b.gold) { ctx.font = '17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✨', b.x, b.y); }
      if (b.y < -b.r - 8) gameBubbles.splice(i, 1);
    }
    // Expanding water-droplet ripples
    for (let i = gameBubbleRipples.length - 1; i >= 0; i--) {
      const rp = gameBubbleRipples[i];
      rp.r += 1.9;
      rp.alpha -= 0.032;
      if (rp.alpha <= 0) { gameBubbleRipples.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = rp.alpha;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
  requestAnimationFrame(animateBubbles);
}

// Game 2: worry lanterns (with warm ambient sky lanterns already floating).
let ambientLanternsSeeded = false;
function createAmbientLantern(width, height, startFromBottom = false) {
  const scale = 0.52 + Math.random() * 0.52;
  return {
    x: 24 + Math.random() * Math.max(40, width - 48),
    y: startFromBottom ? (height + 18 + Math.random() * 45) : (26 + Math.random() * Math.max(60, height - 42)),
    speed: 0.22 + scale * 0.32,
    scale,
    phase: Math.random() * Math.PI * 2,
    sway: 0.14 + Math.random() * 0.24,
    ambient: true,
    text: '',
    alpha: 1
  };
}
function seedAmbientLanterns(width, height) {
  if (!width || !height) return;
  const ambientCount = lanterns.filter(l => l.ambient).length;
  const target = 12;
  for (let i = ambientCount; i < target; i++) {
    lanterns.push(createAmbientLantern(width, height, false));
  }
  ambientLanternsSeeded = true;
}
function initLanternCanvas() {
  gameLanternCanvas = document.getElementById('lanternCanvas');
  if (!gameLanternCanvas) return;
  gameLanternCtx = gameLanternCanvas.getContext('2d');
  resizeLanternCanvas();
  if (!gameLanternLoopStarted) {
    gameLanternLoopStarted = true;
    requestAnimationFrame(animateLanterns);
  }
  if (!gameLanternResizeBound) {
    window.addEventListener('resize', resizeLanternCanvas);
    gameLanternResizeBound = true;
  }
}
function resizeLanternCanvas() {
  if (!gameLanternCanvas) gameLanternCanvas = document.getElementById('lanternCanvas');
  if (!gameLanternCanvas || !gameLanternCanvas.parentElement) return;
  const box = gameLanternCanvas.parentElement.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  gameLanternCanvas.width = Math.round(box.width * dpr);
  gameLanternCanvas.height = Math.round(box.height * dpr);
  gameLanternCtx = gameLanternCanvas.getContext('2d');
  gameLanternCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  gameLanternCanvas._logicalWidth = box.width;
  gameLanternCanvas._logicalHeight = box.height;
  starsBg = Array.from({ length: 64 }, () => ({ x: Math.random() * box.width, y: Math.random() * box.height * .82, r: .5 + Math.random() * 1.3, a: Math.random() * 6 }));
  if (!ambientLanternsSeeded) seedAmbientLanterns(box.width, box.height);
}
function releaseLantern(event) {
  if (event) event.preventDefault();
  const input = document.getElementById('lanternInput');
  const text = input ? input.value.trim() : '';
  if (!text) { showToast('พิมพ์เรื่องที่อยากปล่อยวางก่อนนะ 🏮'); return; }
  if (!gameLanternCanvas) initLanternCanvas();
  const width = gameLanternCanvas?._logicalWidth || 600;
  const height = gameLanternCanvas?._logicalHeight || 340;
  lanterns.push({
    x: width * (0.25 + Math.random() * 0.5),
    y: height - 18,
    speed: 0.58 + Math.random() * 0.28,
    scale: 1.12,
    phase: Math.random() * Math.PI * 2,
    sway: 0.28,
    ambient: false,
    text: text.slice(0, 30),
    alpha: 1
  });
  input.value = '';
  const reply = document.getElementById('lanternReplyBox');
  if (reply) { reply.hidden = false; clearTimeout(reply._hideTimer); reply._hideTimer = setTimeout(() => { reply.hidden = true; }, 3300); }
  playTone(523.25, 0.16, 'sine', 0.06);
}
function animateLanterns() {
  const visible = document.getElementById('view-games')?.classList.contains('active')
    && document.getElementById('game-panel-lantern')?.classList.contains('active');
  if (!visible) {
    gameLanternLoopStarted = false;
    return;
  }
  if (gameLanternCtx && gameLanternCanvas && gameLanternCanvas._logicalWidth) {
    const ctx = gameLanternCtx, width = gameLanternCanvas._logicalWidth, height = gameLanternCanvas._logicalHeight;
    if (!ambientLanternsSeeded) seedAmbientLanterns(width, height);
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#0E1730'); gradient.addColorStop(.64, '#1F2B4C'); gradient.addColorStop(1, '#3B4266');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    if (!starsBg.length) starsBg = Array.from({ length: 64 }, () => ({ x: Math.random() * width, y: Math.random() * height * .82, r: .5 + Math.random() * 1.3, a: Math.random() * 6 }));
    starsBg.forEach(s => { s.a += .015; ctx.fillStyle = `rgba(255,248,220,${.32 + Math.abs(Math.sin(s.a)) * .52})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); });
    for (let i = lanterns.length - 1; i >= 0; i--) {
      const l = lanterns[i];
      const sc = l.scale || 1;
      l.y -= l.speed;
      l.x += Math.sin(l.y * 0.022 + (l.phase || 0)) * (l.sway || 0.24);
      const topFade = Math.min(1, Math.max(0, (l.y + 34) / 76));
      const baseOpacity = l.ambient ? (0.45 + sc * 0.44) : 1;
      l.alpha = topFade * baseOpacity;
      const flicker = 0.92 + Math.sin(performance.now() * 0.006 + (l.phase || 0)) * 0.08;
      ctx.save();
      ctx.globalAlpha = Math.max(0, l.alpha);
      const glowR = (l.ambient ? 26 : 36) * sc * flicker;
      const glow = ctx.createRadialGradient(l.x, l.y, 2 * sc, l.x, l.y, glowR);
      glow.addColorStop(0, l.ambient ? 'rgba(255,208,128,.68)' : 'rgba(255,222,145,.88)');
      glow.addColorStop(1, 'rgba(255,155,65,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(l.x, l.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      const lw = 22 * sc, lh = 28 * sc;
      const bodyGrad = ctx.createLinearGradient(l.x, l.y - lh / 2, l.x, l.y + lh / 2);
      bodyGrad.addColorStop(0, l.ambient ? '#F4A657' : '#FFCA7A');
      bodyGrad.addColorStop(1, l.ambient ? '#FCE0A2' : '#FFF1C2');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(l.x - lw / 2, l.y - lh / 2, lw, lh, 6 * sc);
      else ctx.rect(l.x - lw / 2, l.y - lh / 2, lw, lh);
      ctx.fill();

      // Inner warm flame dot
      ctx.fillStyle = '#FFF9DF';
      ctx.beginPath();
      ctx.arc(l.x, l.y + lh * 0.22, 3.2 * sc, 0, Math.PI * 2);
      ctx.fill();

      if (l.text) {
        ctx.font = '600 12px Mali, Kodchasan, sans-serif';
        ctx.fillStyle = 'rgba(255,252,240,.96)';
        ctx.textAlign = 'center';
        ctx.fillText(l.text.slice(0, 24), l.x, l.y - lh / 2 - 9);
      }
      ctx.restore();
      if (l.y < -42) {
        if (l.ambient) {
          lanterns[i] = createAmbientLantern(width, height, true);
        } else {
          lanterns.splice(i, 1);
        }
      }
    }
  }
  requestAnimationFrame(animateLanterns);
}

// Game 3: Cute Weather Mood + Short Comfort Quote + Admin Custom Image Memory Match
let memoryLevel = 1;
let memoryPairs = 4;

function buildCuteFace(mood, cx = 40, cy = 38, scale = 1) {
  const ink = '#4E3942';
  if (mood === 'happy') {
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <path d="M-11,-2 Q-8,-6 -5,-2 M5,-2 Q8,-6 11,-2" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
      <ellipse cx="-12" cy="3" rx="3.4" ry="2" fill="#F49CB5" opacity=".75"/>
      <ellipse cx="12" cy="3" rx="3.4" ry="2" fill="#F49CB5" opacity=".75"/>
      <path d="M-4,3 Q0,8 4,3" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>
    </g>`;
  }
  if (mood === 'sleepy') {
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <path d="M-11,-1 Q-8,2 -5,-1 M5,-1 Q8,2 11,-1" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>
      <ellipse cx="-11" cy="3.5" rx="3" ry="1.7" fill="#F49CB5" opacity=".6"/>
      <ellipse cx="11" cy="3.5" rx="3" ry="1.7" fill="#F49CB5" opacity=".6"/>
      <circle cx="0" cy="4.5" r="2.2" fill="${ink}" opacity=".75"/>
    </g>`;
  }
  return `<g transform="translate(${cx},${cy}) scale(${scale})">
    <circle cx="-8" cy="-2" r="2.3" fill="${ink}"/>
    <circle cx="8" cy="-2" r="2.3" fill="${ink}"/>
    <path d="M-11,-6 L-5,-4 M11,-6 L5,-4" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M-10,1 Q-12,5 -10,6" fill="none" stroke="#62B2E8" stroke-width="2" stroke-linecap="round"/>
    <path d="M-4.5,6 Q0,2 4.5,6" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>
  </g>`;
}

const MEMORY_BUILTIN_DECK = [
  {
    key: 'rain_happy', type: 'svg', label: 'เมฆฝนยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M20,46 C12,46 8,40 8,33 C8,26 13,21 20,21 C23,12 31,7 41,7 C51,7 59,13 61,22 C68,22 72,28 72,34 C72,41 67,46 60,46 Z" fill="#E8F4FD" stroke="#6FA6D4" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('happy', 40, 31, 0.92)}<path d="M24,54 L20,64 M40,55 L36,66 M56,54 L52,64" stroke="#62B2E8" stroke-width="4" stroke-linecap="round"/></svg>`
  },
  {
    key: 'rain_sad', type: 'svg', label: 'เมฆฝนเศร้า',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M20,46 C12,46 8,40 8,33 C8,26 13,21 20,21 C23,12 31,7 41,7 C51,7 59,13 61,22 C68,22 72,28 72,34 C72,41 67,46 60,46 Z" fill="#CFD9E6" stroke="#7E90A8" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('sad', 40, 31, 0.92)}<path d="M23,54 L19,65 M36,55 L32,67 M49,55 L45,67 M61,54 L57,64" stroke="#5D92C4" stroke-width="3.6" stroke-linecap="round"/></svg>`
  },
  {
    key: 'thunder_happy', type: 'svg', label: 'เมฆสายฟ้ายิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><polygon points="44,41 33,57 41,57 35,72 52,52 44,52 50,41" fill="#FDE047" stroke="#D99B16" stroke-width="2.2" stroke-linejoin="round"/><path d="M19,45 C12,45 8,39 8,32 C8,25 13,20 20,20 C23,11 31,7 41,7 C51,7 59,13 61,21 C68,22 72,27 72,34 C72,40 67,45 60,45 Z" fill="#F5F3FF" stroke="#9B8AC4" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('happy', 40, 30, 0.92)}</svg>`
  },
  {
    key: 'thunder_sad', type: 'svg', label: 'เมฆสายฟ้าเศร้า',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><polygon points="44,41 33,57 41,57 35,72 52,52 44,52 50,41" fill="#FACC15" stroke="#CA8A04" stroke-width="2.2" stroke-linejoin="round"/><path d="M19,45 C12,45 8,39 8,32 C8,25 13,20 20,20 C23,11 31,7 41,7 C51,7 59,13 61,21 C68,22 72,27 72,34 C72,40 67,45 60,45 Z" fill="#C7CAD8" stroke="#6E748C" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('sad', 40, 30, 0.92)}</svg>`
  },
  {
    key: 'sun_happy', type: 'svg', label: 'อาทิตย์ยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><g stroke="#F5B43B" stroke-width="3.6" stroke-linecap="round"><path d="M40,6 V14 M40,66 V74 M6,40 H14 M66,40 H74 M16,16 L22,22 M58,58 L64,64 M64,16 L58,22 M22,58 L16,64"/></g><circle cx="40" cy="40" r="20" fill="#FFE07D" stroke="#E5A232" stroke-width="2.8"/>${buildCuteFace('happy', 40, 41, 0.95)}</svg>`
  },
  {
    key: 'sun_sad', type: 'svg', label: 'อาทิตย์เศร้า',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><g stroke="#D9AE66" stroke-width="3.2" stroke-linecap="round" opacity=".8"><path d="M40,7 V14 M40,66 V73 M7,40 H14 M66,40 H73 M17,17 L22,22 M58,58 L63,63 M63,17 L58,22 M22,58 L17,63"/></g><circle cx="40" cy="40" r="20" fill="#F6D690" stroke="#C79647" stroke-width="2.8"/>${buildCuteFace('sad', 40, 41, 0.95)}</svg>`
  },
  {
    key: 'drop_happy', type: 'svg', label: 'หยดน้ำยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M40,9 C40,9 16,35 16,50 C16,63 27,72 40,72 C53,72 64,63 64,50 C64,35 40,9 40,9 Z" fill="#A6DCFA" stroke="#53A4D6" stroke-width="2.8" stroke-linejoin="round"/><path d="M27,44 Q25,52 29,57" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".85"/>${buildCuteFace('happy', 40, 50, 0.9)}</svg>`
  },
  {
    key: 'drop_sad', type: 'svg', label: 'หยดน้ำเศร้า',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M40,9 C40,9 16,35 16,50 C16,63 27,72 40,72 C53,72 64,63 64,50 C64,35 40,9 40,9 Z" fill="#9BBCE0" stroke="#5E80AB" stroke-width="2.8" stroke-linejoin="round"/><path d="M27,44 Q25,51 28,55" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" opacity=".65"/>${buildCuteFace('sad', 40, 50, 0.9)}</svg>`
  },
  { key: 'msg_1', type: 'text', label: 'เก่งมากนะ', bg: '#FFE5F0' },
  { key: 'msg_2', type: 'text', label: 'กอดๆ นะ', bg: '#FFF1D2' },
  {
    key: 'rainbow_happy', type: 'svg', label: 'รุ้งสดใส',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M12,56 A28,28 0 0,1 68,56" fill="none" stroke="#F8A1B8" stroke-width="7" stroke-linecap="round"/><path d="M19,56 A21,21 0 0,1 61,56" fill="none" stroke="#FCD37A" stroke-width="7" stroke-linecap="round"/><path d="M26,56 A14,14 0 0,1 54,56" fill="none" stroke="#8FD8C8" stroke-width="7" stroke-linecap="round"/><circle cx="16" cy="57" r="9" fill="#FFFDF8" stroke="#D7C8D2" stroke-width="2"/><circle cx="64" cy="57" r="9" fill="#FFFDF8" stroke="#D7C8D2" stroke-width="2"/>${buildCuteFace('happy', 40, 56, 0.78)}</svg>`
  },
  {
    key: 'moon_happy', type: 'svg', label: 'จันทร์ยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M51,14 A26,26 0 1,0 64,56 A20,20 0 1,1 51,14 Z" fill="#FFE694" stroke="#D6A640" stroke-width="2.6" stroke-linejoin="round"/><circle cx="58" cy="25" r="3" fill="#FDE047"/><circle cx="64" cy="36" r="2" fill="#FDE047"/>${buildCuteFace('happy', 33, 44, 0.78)}</svg>`
  },
  { key: 'msg_3', type: 'text', label: 'พักหน่อยนะ', bg: '#E7F6F0' },
  {
    key: 'cloud_pink', type: 'svg', label: 'เมฆชมพู',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M18,56 C10,56 6,50 6,42 C6,35 11,29 19,29 C22,19 31,14 41,14 C51,14 60,20 62,30 C69,31 74,37 74,44 C74,51 68,56 61,56 Z" fill="#FFD9E8" stroke="#E085AA" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('happy', 40, 40, 0.96)}</svg>`
  },
  {
    key: 'star_happy', type: 'svg', label: 'ดาวน้อยยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M40,9 L48.5,27 L68,29.5 L53.5,43 L57,63 L40,53 L23,63 L26.5,43 L12,29.5 L31.5,27 Z" fill="#FFE584" stroke="#DEA336" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('happy', 40, 41, 0.85)}</svg>`
  },
  { key: 'msg_4', type: 'text', label: 'ไม่เป็นไรนะ', bg: '#ECE8FF' },
  {
    key: 'moon_sleepy', type: 'svg', label: 'จันทร์ง่วง',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><circle cx="40" cy="40" r="25" fill="#F4ECFF" stroke="#9F8BC9" stroke-width="2.8"/>${buildCuteFace('sleepy', 40, 42, 0.95)}<text x="56" y="23" font-size="11" font-weight="700" fill="#8C77BA">zZ</text></svg>`
  },
  {
    key: 'umbrella_cute', type: 'svg', label: 'ร่มกันฝน',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M12,42 C12,22 25,12 40,12 C55,12 68,22 68,42 Z" fill="#F8B4C8" stroke="#D16E8E" stroke-width="2.8" stroke-linejoin="round"/><path d="M40,42 V60 C40,66 32,66 32,61" fill="none" stroke="#8C675A" stroke-width="3.2" stroke-linecap="round"/>${buildCuteFace('happy', 40, 31, 0.88)}</svg>`
  },
  { key: 'msg_5', type: 'text', label: 'ยิ้มไว้หน่อย', bg: '#FFEAD8' },
  {
    key: 'flower_happy', type: 'svg', label: 'ดอกไม้ยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><g fill="#FFC6D9" stroke="#DC7FA0" stroke-width="2.2"><circle cx="40" cy="18" r="11"/><circle cx="59" cy="31" r="11"/><circle cx="52" cy="53" r="11"/><circle cx="28" cy="53" r="11"/><circle cx="21" cy="31" r="11"/></g><circle cx="40" cy="38" r="16" fill="#FFE68C" stroke="#E0A83C" stroke-width="2.4"/>${buildCuteFace('happy', 40, 39, 0.85)}</svg>`
  },
  {
    key: 'cocoa_warm', type: 'svg', label: 'โกโก้อุ่น',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M29,18 Q26,12 30,8 M41,16 Q38,10 42,6 M52,18 Q49,12 53,8" fill="none" stroke="#D8A790" stroke-width="2.4" stroke-linecap="round"/><path d="M58,34 C68,34 68,52 58,52" fill="none" stroke="#D97E6B" stroke-width="4" stroke-linecap="round"/><rect x="18" y="26" width="41" height="39" rx="12" fill="#F6B8A6" stroke="#C9735F" stroke-width="2.8"/>${buildCuteFace('happy', 38.5, 46, 0.9)}</svg>`
  },
  { key: 'msg_6', type: 'text', label: 'เธอทำได้นะ', bg: '#E3F2FD' },
  {
    key: 'heart_hug', type: 'svg', label: 'หัวใจอุ่น',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M40,68 C40,68 12,50 12,30 C12,18 22,12 31,15 C36,17 39,21 40,24 C41,21 44,17 49,15 C58,12 68,18 68,30 C68,50 40,68 40,68 Z" fill="#FFAEC8" stroke="#DA6C92" stroke-width="2.8" stroke-linejoin="round"/>${buildCuteFace('happy', 40, 38, 0.92)}</svg>`
  },
  {
    key: 'sprout_happy', type: 'svg', label: 'ต้นอ่อนยิ้ม',
    svg: `<svg class="mem-card-svg" viewBox="0 0 80 80"><path d="M40,64 V34" stroke="#629B79" stroke-width="4" stroke-linecap="round"/><path d="M40,38 C22,38 16,26 18,16 C30,15 40,22 40,38 Z" fill="#9FE0B8" stroke="#53916E" stroke-width="2.6" stroke-linejoin="round"/><path d="M40,34 C58,34 64,22 62,12 C50,11 40,18 40,34 Z" fill="#B5EBC8" stroke="#53916E" stroke-width="2.6" stroke-linejoin="round"/><ellipse cx="40" cy="64" rx="18" ry="6" fill="#E3C6A8" stroke="#B7926D" stroke-width="2"/>${buildCuteFace('happy', 40, 48, 0.72)}</svg>`
  }
];

function getMemoryPairsForLevel(lv) {
  if (lv <= 1) return 4;
  if (lv <= 2) return 5;
  if (lv <= 4) return 6;
  if (lv <= 7) return 8;
  if (lv <= 11) return 10;
  if (lv <= 16) return 12;
  if (lv <= 24) return 14;
  if (lv <= 35) return 16;
  return 18;
}

function getAllMemoryPool() {
  const adminCards = (siteConfig.customMemoryCards || []).map(c => ({
    key: 'adm_' + c.id,
    type: c.type || 'image',
    label: c.label || 'ภาพพิเศษ',
    src: c.src || '',
    bg: c.bg || '#FFE6F0',
    isAdmin: true
  }));
  // Prioritize admin-added cards first, followed by core weather/mood & comfort cards
  return [...adminCards, ...MEMORY_BUILTIN_DECK];
}

function updateMemoryLevelUI() {
  const levelEl = document.getElementById('memoryLevel'), fill = document.getElementById('memoryLevelFill');
  if (levelEl) levelEl.textContent = String(memoryLevel);
  if (fill) fill.style.width = Math.max(2, ((memoryLevel - 1) / 99) * 100) + '%';
  safeSetStorage('jaiOonMemoryLevel', String(memoryLevel));
}

function resetMemoryLevel() {
  memoryLevel = 1;
  updateMemoryLevelUI();
  initMemoryGame();
  showToast('กลับไปเริ่มเลเวล 1 แล้ว');
}

function initMemoryGame() {
  const savedLv = parseInt(safeGetStorage('jaiOonMemoryLevel') || '1', 10);
  memoryLevel = Math.max(1, Math.min(100, isNaN(savedLv) ? 1 : savedLv));
  const pool = getAllMemoryPool();
  memoryPairs = Math.min(pool.length, getMemoryPairsForLevel(memoryLevel));

  // Keep admin cards included, then pick a balanced mix of weather/happy-sad & quotes
  const adminSlice = pool.filter(c => c.isAdmin).slice(0, memoryPairs);
  const remainCount = memoryPairs - adminSlice.length;
  const builtinPool = pool.filter(c => !c.isAdmin);
  // Rotate starting offset by level so higher levels feel fresh while keeping core weather pairs early
  const shift = memoryLevel === 1 ? 0 : ((memoryLevel - 1) * 2) % builtinPool.length;
  const rotated = [...builtinPool.slice(shift), ...builtinPool.slice(0, shift)];
  const picked = [...adminSlice, ...rotated.slice(0, remainCount)];

  memoryCards = [...picked, ...picked]
    .sort(() => Math.random() - 0.5)
    .map((item, id) => ({ id, ...item, revealed: false, matched: false }));

  flippedIndices = [];
  memoryMoves = 0;
  memoryLocked = false;

  const moves = document.getElementById('memoryMoves');
  if (moves) moves.textContent = '0';
  const banner = document.getElementById('memoryWinBanner');
  if (banner) {
    banner.hidden = true;
    banner.textContent = `เก่งมากเลย! ผ่านเลเวล ${memoryLevel} แล้ว`;
  }
  const desc = document.querySelector('#game-panel-memory .game-panel-head p');
  if (desc) {
    desc.textContent = `เลเวล ${memoryLevel} • จับคู่ภาพเมฆฝน อารมณ์ และคำปลอบใจ ${memoryPairs} คู่ (${memoryPairs * 2} ใบ)`;
  }
  updateMemoryLevelUI();
  renderMemoryGrid();
}

function renderMemoryCardFace(card) {
  if (card.type === 'image' && card.src) {
    return `<div class="mem-card-inner"><img class="mem-card-img" src="${escapeHtml(card.src)}" alt="${escapeHtml(card.label)}">${card.label ? `<span class="mem-card-label">${escapeHtml(card.label)}</span>` : ''}</div>`;
  }
  if (card.type === 'text') {
    return `<div class="mem-card-inner"><div class="mem-card-quote" style="background:${escapeHtml(card.bg || '#FFE5F0')};"><span class="mem-quote-spark">♡</span><span>${escapeHtml(card.label)}</span></div></div>`;
  }
  return `<div class="mem-card-inner">${card.svg}<span class="mem-card-label">${escapeHtml(card.label)}</span></div>`;
}

function renderMemoryGrid() {
  const grid = document.getElementById('memoryGrid');
  if (!grid) return;
  const cols = memoryPairs <= 4 ? 4 : memoryPairs <= 5 ? 5 : memoryPairs <= 8 ? 4 : memoryPairs <= 10 ? 5 : 6;
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.innerHTML = '';
  memoryCards.forEach((card, idx) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mem-card' + (card.revealed ? ' revealed' : '') + (card.matched ? ' matched' : '');
    if (card.revealed || card.matched) {
      button.innerHTML = renderMemoryCardFace(card);
    }
    button.setAttribute('aria-label', card.revealed || card.matched ? `การ์ด ${card.label}` : 'การ์ดภาพคว่ำหน้า');
    button.disabled = card.matched;
    button.addEventListener('click', () => flipMemoryCard(idx));
    grid.appendChild(button);
  });
}

function flipMemoryCard(idx) {
  if (memoryLocked || !memoryCards[idx] || memoryCards[idx].revealed || memoryCards[idx].matched) return;
  memoryCards[idx].revealed = true;
  flippedIndices.push(idx);
  playTone(523.25, 0.08, 'sine', 0.05);
  renderMemoryGrid();
  if (flippedIndices.length === 2) {
    memoryMoves++;
    const count = document.getElementById('memoryMoves');
    if (count) count.textContent = String(memoryMoves);
    const [a, b] = flippedIndices;
    if (memoryCards[a].key === memoryCards[b].key) {
      memoryCards[a].matched = memoryCards[b].matched = true;
      flippedIndices = [];
      playTone(740, 0.16, 'sine', 0.07);
      renderMemoryGrid();
      if (memoryCards.every(c => c.matched)) {
        const banner = document.getElementById('memoryWinBanner');
        if (banner) {
          banner.hidden = false;
          banner.textContent = `เยี่ยมมาก! ผ่านเลเวล ${memoryLevel} แล้ว (${memoryPairs} คู่)`;
        }
        if (memoryLevel < 100) {
          memoryLevel++;
          updateMemoryLevelUI();
          setTimeout(() => {
            showToast(`ปลดล็อกเลเวล ${memoryLevel} แล้ว!`);
            initMemoryGame();
          }, 1350);
        } else {
          setTimeout(() => showToast('เก่งมาก! พิชิตครบ 100 เลเวลแล้ว'), 180);
        }
      }
    } else {
      memoryLocked = true;
      setTimeout(() => {
        memoryCards[a].revealed = false;
        memoryCards[b].revealed = false;
        flippedIndices = [];
        memoryLocked = false;
        renderMemoryGrid();
      }, 850);
    }
  }
}

// Admin-created mini games: wheel, drawing board, stars, and self-care cards.
function initCustomDrawCanvas() {
  const canvas = document.getElementById('customDrawCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let drawing = false;
  const point = event => { const rect = canvas.getBoundingClientRect(); return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height }; };
  canvas.onpointerdown = event => { drawing = true; canvas.setPointerCapture?.(event.pointerId); const p = point(event); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  canvas.onpointermove = event => { if (!drawing) return; const p = point(event); ctx.strokeStyle = customDrawColor; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineTo(p.x, p.y); ctx.stroke(); };
  canvas.onpointerup = canvas.onpointercancel = canvas.onpointerleave = () => { drawing = false; };
}
function clearCustomDrawCanvas() {
  const canvas = document.getElementById('customDrawCanvas');
  if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
}
function initCustomStarCanvas() {
  const canvas = document.getElementById('customStarCanvas');
  if (!canvas) return;
  resizeCustomStarCanvas();
  canvas.onclick = event => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(x, y, 1, x, y, 30 * dpr);
    gradient.addColorStop(0, 'rgba(255,245,170,.95)'); gradient.addColorStop(1, 'rgba(255,235,130,0)');
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(x, y, 30 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.font = `${18 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✦', x, y);
    playTone(659.25, .12, 'sine', .04);
  };
}
function resizeCustomStarCanvas() {
  const canvas = document.getElementById('customStarCanvas');
  if (!canvas || !canvas.parentElement) return;
  const box = canvas.parentElement.getBoundingClientRect(); if (!box.width || !box.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const previous = document.createElement('canvas'); previous.width = canvas.width; previous.height = canvas.height;
  previous.getContext('2d').drawImage(canvas, 0, 0);
  canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr);
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#111A35'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (previous.width && previous.height) ctx.drawImage(previous, 0, 0, previous.width, previous.height, 0, 0, canvas.width, canvas.height);
}

window.addEventListener('resize', () => {
  if (activeGameTab === 'bubble') resizeBubbleCanvas();
  if (activeGameTab === 'lantern') resizeLanternCanvas();
});

// =========================================================
// AI FRIEND
// =========================================================
function initAiFriend() {
  const list = document.getElementById('aiTopicList');
  list.innerHTML = AI_TOPICS.map(t => `
    <button class="ai-topic-btn ${t.id === currentAiTopic.id ? 'active' : ''}" onclick="selectAiTopic('${t.id}')">
      <span>${t.emoji}</span><span>${t.name}</span>
    </button>
  `).join('');

  document.getElementById('aiQuickChips').innerHTML = currentAiTopic.starters.map(s => `
    <button class="chip-btn" onclick="sendAiMessage('${escapeHtml(s)}')">${escapeHtml(s)}</button>
  `).join('');

  const connected = /^https:\/\//i.test(String(siteConfig.aiProxyUrl || '').trim());
  const badge = document.getElementById('aiEngineBadge');
  if (badge) badge.innerText = connected ? `OpenAI Backend · ${siteConfig.aiName}` : `ยังไม่ได้เชื่อม AI จริง · ${siteConfig.aiName}`;

  if (aiChatHistory.length === 0) {
    appendChatMsg('bot', connected
      ? `สวัสดี เราคือ ${siteConfig.aiName} นะ 🌱 เล่าเรื่องที่อยู่ในใจได้เลย เราจะพยายามฟังให้ตรงกับสิ่งที่เธอเล่า ไม่รีบตัดสินหรือรีบสรุปแทนเธอ`
      : `ตอนนี้หน้าคุยเปิดใช้งานได้ แต่ยังไม่ได้เชื่อมต่อบริการ AI จริงนะ ข้อความจึงยังไม่สามารถส่งไปให้ AI วิเคราะห์และตอบกลับได้ ผู้ดูแลต้องตั้งค่า AI Backend ที่ได้รับอนุญาตก่อน`);
  }
}

function selectAiTopic(topicId) {
  currentAiTopic = AI_TOPICS.find(t => t.id === topicId) || AI_TOPICS[0];
  aiChatHistory = [];
  document.getElementById('chatMessages').innerHTML = '';
  document.getElementById('crisisBanner').style.display = 'none';
  initAiFriend();
  playTone(523, 0.09);
}

function appendChatMsg(role, text, persist = true) {
  if (persist) aiChatHistory.push({ role, text });
  const box = document.getElementById('chatMessages');
  const row = document.createElement('div');
  row.className = `msg-row ${role}`;
  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.textContent = role === 'user' ? '🙂' : '🌱';
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = String(text || '');
  row.append(avatar, bubble);
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

function extractAiReply(json) {
  if (!json || typeof json !== 'object') return '';
  if (typeof json.reply === 'string') return json.reply.trim();
  if (typeof json.output_text === 'string') return json.output_text.trim();
  if (typeof json.answer === 'string') return json.answer.trim();
  const candidate = json.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (candidate) return candidate.trim();
  const content = json.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) return content.map(p => p.text || '').join('\n').trim();
  return '';
}


const AI_CONSENT_VERSION = "jaioon-ai-v1";
let currentAiConsent = null;
let currentGuardianAiConsentStatus = "pending";

function getAiConsentControls() {
  const enabled = document.getElementById("aiPrivacyConsent")?.checked === true;
  return {
    enabled,
    context: {
      moods: enabled && document.getElementById("aiContextMoods")?.checked === true,
      tests: enabled && document.getElementById("aiContextTests")?.checked === true,
      jar: enabled && document.getElementById("aiContextJar")?.checked === true
    }
  };
}

function setAiConsentStatus(message, isError = false) {
  const el = document.getElementById("aiConsentStatus");
  if (el) {
    el.textContent = message;
    el.style.color = isError ? "#b42345" : "";
  }
}

function updateAiGuardianStatusLabel() {
  const el = document.getElementById("aiGuardianConsentStatus");
  if (!el) return;
  el.textContent = currentGuardianAiConsentStatus === "verified"
    ? "สถานะความยินยอมจากผู้ปกครอง: ผู้ดูแลตรวจสอบแล้ว"
    : "สถานะความยินยอมจากผู้ปกครอง: ยังไม่ได้ตรวจสอบ — AI จะยังไม่รับข้อความจนกว่าผู้ดูแลจะตรวจสอบตามขั้นตอน";
}

async function loadAiConsentSettings() {
  currentAiConsent = null;
  currentGuardianAiConsentStatus = "pending";
  const user = firebaseAuth?.currentUser;
  if (!user || !firestore) {
    resetAiConsentUi();
    return;
  }
  try {
    const snap = await firestore.collection("users").doc(user.uid).get();
    const profile = snap.exists ? snap.data() || {} : {};
    currentGuardianAiConsentStatus = profile.guardianAiConsentStatus === "verified"
      ? "verified"
      : (profile.guardianAiConsentStatus === "revoked" ? "revoked" : "pending");
    const stored = profile.aiConsent || {};
    currentAiConsent = stored.version === AI_CONSENT_VERSION && stored.enabled === true
      ? {
          version: AI_CONSENT_VERSION,
          enabled: true,
          context: {
            moods: stored.context?.moods === true,
            tests: stored.context?.tests === true,
            jar: stored.context?.jar === true
          }
        }
      : { version: AI_CONSENT_VERSION, enabled: false, context: { moods: false, tests: false, jar: false } };
    const enabledInput = document.getElementById("aiPrivacyConsent");
    const moodsInput = document.getElementById("aiContextMoods");
    const testsInput = document.getElementById("aiContextTests");
    const jarInput = document.getElementById("aiContextJar");
    if (enabledInput) enabledInput.checked = currentAiConsent.enabled;
    if (moodsInput) moodsInput.checked = currentAiConsent.context.moods;
    if (testsInput) testsInput.checked = currentAiConsent.context.tests;
    if (jarInput) jarInput.checked = currentAiConsent.context.jar;
    setAiConsentStatus(currentAiConsent.enabled ? "ความยินยอมถูกบันทึกไว้ในบัญชีนี้แล้ว" : "ยังไม่ได้อนุญาตให้ใช้ AI", false);
    updateAiGuardianStatusLabel();
  } catch (error) {
    currentAiConsent = null;
    setAiConsentStatus("โหลดสถานะความยินยอมไม่สำเร็จ กรุณาเข้าสู่ระบบใหม่", true);
    updateAiGuardianStatusLabel();
  }
}

function resetAiConsentUi() {
  currentAiConsent = null;
  currentGuardianAiConsentStatus = "pending";
  ["aiPrivacyConsent", "aiContextMoods", "aiContextTests", "aiContextJar"].forEach(function (id) {
    const input = document.getElementById(id);
    if (input) input.checked = false;
  });
  setAiConsentStatus("เข้าสู่ระบบก่อนจึงจะบันทึกความยินยอมได้", false);
  updateAiGuardianStatusLabel();
}

async function saveAiConsentSettings() {
  const user = firebaseAuth?.currentUser;
  if (!user || !currentUser || !firestore) {
    setAiConsentStatus("กรุณาเข้าสู่ระบบก่อนบันทึกความยินยอม", true);
    return showToast("กรุณาเข้าสู่ระบบก่อนใช้ AI");
  }
  const selection = getAiConsentControls();
  const aiConsent = {
    version: AI_CONSENT_VERSION,
    enabled: selection.enabled,
    context: selection.context,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  try {
    await firestore.collection("users").doc(user.uid).update({
      aiConsent,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    currentAiConsent = {
      version: AI_CONSENT_VERSION,
      enabled: selection.enabled,
      context: { ...selection.context }
    };
    if (!selection.enabled) {
      ["aiContextMoods", "aiContextTests", "aiContextJar"].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.checked = false;
      });
    }
    setAiConsentStatus(selection.enabled ? "บันทึกการอนุญาตแล้ว หากต้องการหยุดใช้ให้ยกเลิกเครื่องหมายและบันทึกอีกครั้ง" : "ยกเลิกการอนุญาตใช้ AI แล้ว", false);
    updateAiGuardianStatusLabel();
    showToast(selection.enabled ? "บันทึกการอนุญาตใช้ AI แล้ว" : "ยกเลิกการอนุญาตใช้ AI แล้ว");
  } catch (error) {
    setAiConsentStatus("บันทึกไม่สำเร็จ กรุณาตรวจ Firestore Rules แล้วลองใหม่", true);
    showToast("บันทึกความยินยอมไม่สำเร็จ");
  }
}

async function deleteMyAccount() {
  const user = firebaseAuth?.currentUser;
  if (!user || !currentUser || !firestore) return showToast("กรุณาเข้าสู่ระบบก่อน");
  const passwordInput = document.getElementById("deleteAccountPassword");
  const password = String(passwordInput?.value || "");
  if (!password) {
    passwordInput?.focus();
    return showToast("กรุณากรอกรหัสผ่านปัจจุบันเพื่อยืนยัน");
  }
  if (!confirm("ยืนยันลบบัญชีและข้อมูลทั้งหมดใช่ไหม? การดำเนินการนี้ย้อนกลับไม่ได้")) return;
  const button = document.getElementById("deleteAccountBtn");
  if (button) { button.disabled = true; button.textContent = "กำลังยืนยันและลบข้อมูล…"; }
  const uid = user.uid;
  try {
    if (!user.email) throw new Error("ไม่พบอีเมลบัญชีสำหรับยืนยันตัวตน");
    const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
    await user.reauthenticateWithCredential(credential);

    const privateCollection = firestore.collection("users").doc(uid).collection("private");
    while (true) {
      const privateDocs = await privateCollection.limit(400).get();
      if (privateDocs.empty) break;
      const batch = firestore.batch();
      privateDocs.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }

    const casesQuery = firestore.collection("supportCases").where("ownerUid", "==", uid).limit(400);
    while (true) {
      const cases = await casesQuery.get();
      if (cases.empty) break;
      const batch = firestore.batch();
      cases.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }

    await firestore.collection("users").doc(uid).delete();

    safeRemoveStorage(getUserBucketKey());
    safeRemoveStorage(getDrawingGalleryStorageKey());
    safeRemoveStorage(getUserPrefsKey());
    safeRemoveStorage(STORAGE_KEYS.SESSION);

    await user.delete();
    currentUser = null;
    cloudUserDataReady = false;
    resetAiConsentUi();
    clearTransientPrivateViews();
    updateAuthButton();
    refreshAuthModal();
    renderJar();
    renderJourney();
    if (typeof renderStats === "function") renderStats();
    if (passwordInput) passwordInput.value = "";
    showToast("ลบบัญชีและข้อมูลที่ผูกกับบัญชีนี้เรียบร้อยแล้ว");
  } catch (error) {
    const message = error?.code === "auth/wrong-password" || error?.code === "auth/invalid-credential"
      ? "รหัสผ่านไม่ถูกต้อง"
      : error?.code === "auth/requires-recent-login"
        ? "กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ จากนั้นลองลบอีกครั้ง"
        : error?.code === "permission-denied"
          ? "ลบข้อมูลไม่สำเร็จ กรุณาให้ผู้ดูแลเผยแพร่ Firestore Rules เวอร์ชันใหม่ก่อน"
          : (error?.message || "ลบบัญชีไม่สำเร็จ");
    showToast("ลบบัญชีไม่สำเร็จ: " + message);
  } finally {
    if (button) { button.disabled = false; button.textContent = "ลบบัญชีและข้อมูลทั้งหมด"; }
  }
}

async function sendAiMessage(presetText = null) {
  const input = document.getElementById('chatInput');
  const sendBtn = document.getElementById('aiSendBtn');
  const message = String(presetText !== null ? presetText : input.value).trim();
  if (!message || window.aiSending) return;

  if (!firebaseAuth?.currentUser || !currentUser) {
    showToast('กรุณาเข้าสู่ระบบก่อนใช้ AI เพื่อให้ระบบจำกัดข้อมูลไว้เฉพาะบัญชีของคุณ');
    return;
  }
  const consent = document.getElementById('aiPrivacyConsent');
  if (!consent?.checked) {
    showToast('กรุณาเลือกยินยอมใช้ AI และบันทึกการอนุญาตก่อนเริ่มคุย');
    consent?.focus();
    return;
  }
  const selectedConsent = getAiConsentControls();
  if (
    !currentAiConsent ||
    currentAiConsent.enabled !== true ||
    JSON.stringify(currentAiConsent.context) !== JSON.stringify(selectedConsent.context)
  ) {
    showToast('กรุณากด “บันทึกการอนุญาต” ก่อนส่งข้อความ');
    return;
  }
  if (currentGuardianAiConsentStatus !== "verified") {
    showToast('บัญชีนี้ยังรอผู้ดูแลตรวจสอบความยินยอมจากผู้ปกครอง จึงยังใช้ AI ไม่ได้');
    return;
  }

  const endpoint = String(siteConfig.aiProxyUrl || '').trim();
  const riskWords = ['อยากตาย', 'ไม่อยากอยู่', 'ทำร้ายตัวเอง', 'กรีดแขน', 'ฆ่าตัวตาย', 'จบชีวิต', 'suicide'];
  if (riskWords.some(w => message.toLowerCase().includes(w))) {
    document.getElementById('crisisBanner').style.display = 'block';
  }
  if (!/^https:\/\//i.test(endpoint)) {
    if (presetText === null) input.value = '';
    appendChatMsg('user', message);
    appendChatMsg('bot', 'ยังส่งข้อความให้ AI ไม่ได้ เพราะเว็บไซต์ยังไม่ได้เชื่อมต่อ AI Backend จริง กรุณาแจ้งผู้ดูแลให้ตั้งค่าและทดสอบระบบก่อนนะ', false);
    return;
  }

  window.aiSending = true;
  if (presetText === null) input.value = '';
  if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'กำลังส่ง…'; }
  appendChatMsg('user', message);
  playTone(523, 0.08);

  const box = document.getElementById('chatMessages');
  const typing = document.createElement('div');
  typing.className = 'msg-row bot';
  typing.id = 'aiTypingRow';
  typing.innerHTML = '<div class="msg-avatar">🌱</div><div class="msg-bubble" style="opacity:.7;">กำลังอ่านสิ่งที่เธอเล่า…</div>';
  box.appendChild(typing);
  box.scrollTop = box.scrollHeight;

  const AI_ERROR_TEXT = {
    rate_limited: 'ส่งข้อความถี่เกินไป กรุณารอสักครู่แล้วลองใหม่',
    ai_rate_limited: 'บริการ AI มีผู้ใช้มาก กรุณาลองใหม่ภายหลัง',
    request_too_large: 'ข้อความยาวเกินไป',
    origin_not_allowed: 'เว็บไซต์นี้ยังไม่ได้รับอนุญาตให้ใช้ AI Backend',
    backend_not_configured: 'AI Backend ยังไม่ได้ตั้งค่า API Key',
    authentication_required: 'กรุณาเข้าสู่ระบบใหม่ก่อนใช้ AI',
    invalid_or_expired_token: 'เซสชันหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
    profile_not_found: 'ไม่พบโปรไฟล์บัญชีใน Firebase',
    guardian_consent_pending: 'บัญชียังรอการตรวจสอบความยินยอมจากผู้ปกครอง',
    ai_consent_required: 'ยังไม่ได้บันทึกความยินยอมให้ใช้ AI หรือผู้ดูแลเพิ่งตรวจสอบและต้องให้ยินยอมใหม่',
    ai_disabled_by_admin: 'ผู้ดูแลปิดใช้ AI ชั่วคราว',
    firestore_access_denied: 'ระบบไม่มีสิทธิ์อ่านข้อมูลบัญชีนี้',
    firestore_unavailable: 'Firebase ยังไม่พร้อมให้บริการ'
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);
    let response;
    try {
      const firebaseToken = await firebaseAuth.currentUser.getIdToken();
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + firebaseToken
        },
        credentials: 'omit',
        signal: controller.signal,
        body: JSON.stringify({
          action: 'chat',
          topic: currentAiTopic?.id || 'chill',
          messages: aiChatHistory.slice(-12).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }))
        })
      });
    } finally { clearTimeout(timeoutId); }

    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(AI_ERROR_TEXT[json.error] || json.error || `บริการ AI ตอบกลับด้วยสถานะ ${response.status}`);
    const reply = extractAiReply(json);
    if (!reply) throw new Error('Backend เชื่อมต่อได้ แต่ไม่พบข้อความตอบกลับจาก AI');
    if (json.crisis === true) document.getElementById('crisisBanner').style.display = 'block';
    document.getElementById('aiTypingRow')?.remove();
    appendChatMsg('bot', reply);
    playTone(659, 0.09, 'sine', 0.05);
  } catch (error) {
    document.getElementById('aiTypingRow')?.remove();
    const reason = error?.name === 'AbortError' ? 'ระบบใช้เวลานานเกินไป กรุณาลองใหม่อีกครั้ง' : (error?.message || 'เชื่อมต่อไม่สำเร็จ');
    appendChatMsg('bot', `ขอโทษนะ ตอนนี้ AI ยังตอบกลับไม่ได้ (${reason}) ข้อความของเธอยังอยู่ในหน้าคุยนี้ แต่ระบบไม่ได้สร้างคำตอบเดา ๆ แทน AI`, false);
    console.error('Jai-Oon AI connection error:', error?.name || 'request_failed');
  } finally {
    window.aiSending = false;
    if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'ส่ง 💌'; }
    input.focus();
  }
}

function reportAiIssue() {
  const email = String(siteConfig.aiSafetyEmail || '').trim();
  if (!email) return showToast('ผู้ดูแลยังไม่ได้ตั้งค่าอีเมลรับรายงานปัญหา');
  const reason = prompt('ระบุประเภทปัญหาที่พบ (ไม่ต้องใส่ข้อความส่วนตัวหรือข้อมูลระบุตัวตน)', 'คำตอบไม่ตรงประเด็น');
  if (reason === null) return;
  const subject = encodeURIComponent('[Jai-Oon] รายงานปัญหาคำตอบ AI');
  const body = encodeURIComponent(`ประเภทปัญหา: ${reason.trim().slice(0, 300)}\nวันที่: ${new Date().toLocaleString('th-TH')}\n\nหมายเหตุ: ระบบไม่ได้แนบข้อความระบายหรือประวัติสนทนา`);
  window.location.href = `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}

function clearAiConversation() {
  aiChatHistory = [];
  const box = document.getElementById('chatMessages');
  if (box) box.innerHTML = '';
  document.getElementById('crisisBanner').style.display = 'none';
  initAiFriend();
}

// =========================================================
// ARTICLES LIBRARY
// =========================================================
let activeArticleCat = 'ทั้งหมด';

function renderArticles() {
  const arts = siteConfig.customArticles || [];
  const cats = ['ทั้งหมด', ...new Set(arts.map(a => a.cat))];

  document.getElementById('articleFilterBar').innerHTML = cats.map(c => `
    <button class="btn ${c === activeArticleCat ? 'btn-primary' : 'btn-soft'} btn-sm" onclick="activeArticleCat='${escapeHtml(c)}'; renderArticles();">${escapeHtml(c)}</button>
  `).join('');

  const filtered = activeArticleCat === 'ทั้งหมด' ? arts : arts.filter(a => a.cat === activeArticleCat);
  document.getElementById('articlesGrid').innerHTML = filtered.map(a => `
    <div class="card hoverable" style="cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;gap:12px;" onclick="openArticle('${a.id}')">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-size:1.8rem;">${a.emoji || '🌿'}</span>
          <span class="badge">${escapeHtml(a.cat)} • ${escapeHtml(a.time || '3 นาที')}</span>
        </div>
        <h4>${escapeHtml(a.title)}</h4>
        <p style="font-size:0.86rem;color:var(--text-muted);margin-top:6px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(a.body)}</p>
      </div>
      <span style="font-size:0.85rem;font-weight:600;color:var(--primary);">อ่านบทความเต็ม →</span>
    </div>
  `).join('');
}

function openArticle(id) {
  const art = siteConfig.customArticles.find(a => a.id === id);
  if (!art) return;
  document.getElementById('artModalCat').innerText = `${art.emoji || '🌿'} ${art.cat}`;
  document.getElementById('artModalTitle').innerText = art.title;
  document.getElementById('artModalMeta').innerText = `เวลาอ่านประมาณ ${art.time || '3 นาที'}`;
  document.getElementById('artModalBody').innerText = art.body;
  openModal('articleModal');
}

// =========================================================
// MY JOURNEY (MOOD TIMELINE + SVG CHART + BOAT VOYAGE HISTORY)
// =========================================================
function renderJourney() {
  const data = loadUserData();
  const moods = data.moods || [];
  const chartMoods = Array.isArray(journeyDemoMoods) ? journeyDemoMoods : moods;
  const todayKey = getBangkokDateKey();
  const todayMood = moods.find(m => m.date === todayKey);
  const moodStatus = document.getElementById('todayMoodStatus');
  if (moodStatus) moodStatus.textContent = todayMood ? `จดวันนี้แล้ว · ${todayMood.label || 'เรียบร้อย'}` : 'ยังไม่ได้จดวันนี้';
  if (todayMood) {
    selectedMoodObj = { score: todayMood.score, emoji: todayMood.emoji, label: todayMood.label };
    document.querySelectorAll('.mood-btn').forEach(b => b.classList.toggle('selected', Number(b.dataset.mood) === Number(todayMood.score)));
  } else {
    selectedMoodObj = null;
    document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('selected'));
  }
  const tests = data.tests || [];
  const jar = data.jar || [];

  document.getElementById('journeyUserDesc').innerText = currentUser
    ? `บันทึกส่วนตัวของ ${currentUser.name} (@${currentUser.username}) — เก็บไว้ดูพัฒนาการใจย้อนหลัง`
    : 'โหมดผู้เยี่ยมชม: บันทึกไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น ไม่ซิงก์กับ Cloud โปรดหลีกเลี่ยงการบันทึกข้อมูลส่วนตัวบนเครื่องสาธารณะ';

  document.getElementById('statMoodCount').innerText = moods.length;
  document.getElementById('statTestCount').innerText = tests.length;
  document.getElementById('statJarCount').innerText = jar.length;
  document.getElementById('statMoodAvg').innerText = moods.length
    ? (moods.reduce((s, m) => s + m.score, 0) / moods.length).toFixed(1)
    : '-';

  const chartBox = document.getElementById('moodChartContainer');
  chartBox?.classList.toggle('journey-demo-preview', Array.isArray(journeyDemoMoods));
  const previewBtn = document.getElementById('demoMoodPreviewBtn');
  if (previewBtn) previewBtn.textContent = journeyDemoMoods ? 'ดูข้อมูลจริงของฉัน' : '✨ ลองดูกราฟตัวอย่าง';
  const recent = chartMoods.slice(0, 10).reverse();
  if (recent.length < 2) {
    chartBox.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:24px;">บันทึกอารมณ์อย่างน้อย 2 ครั้งเพื่อดูกราฟแนวโน้มอารมณ์ 📈</p>`;
  } else {
    const w = 680, h = 210, padX = 44, padY = 28;
    const stepX = (w - padX * 2) / (recent.length - 1);
    const pts = recent.map((m, i) => ({
      x: padX + i * stepX,
      y: h - padY - ((m.score - 1) / 4) * (h - padY * 2),
      m
    }));
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const areaD = `${lineD} L ${pts[pts.length - 1].x} ${h - padY} L ${pts[0].x} ${h - padY} Z`;

    chartBox.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:460px;max-height:220px;">
        ${[1, 2, 3, 4, 5].map(v => {
          const y = h - padY - ((v - 1) / 4) * (h - padY * 2);
          return `<line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" stroke="var(--border)" stroke-dasharray="4 4"/>
                  <text x="14" y="${y + 4}" font-size="11" fill="var(--text-muted)">${v}</text>`;
        }).join('')}
        <path d="${areaD}" fill="var(--primary-soft)"/>
        <path d="${lineD}" fill="none" stroke="var(--primary)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        ${pts.map(p => `
          <circle cx="${p.x}" cy="${p.y}" r="6" fill="var(--surface-solid)" stroke="var(--primary)" stroke-width="3"/>
          <text x="${p.x}" y="${p.y - 12}" text-anchor="middle" font-size="15">${p.m.emoji}</text>
          <text x="${p.x}" y="${h - 6}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${p.m.date.slice(5)}</text>
        `).join('')}
      </svg>`;
  }

  const mList = document.getElementById('moodHistoryList');
  mList.innerHTML = moods.length === 0
    ? '<p style="color:var(--text-muted);font-size:0.88rem;">ยังไม่มีบันทึกอารมณ์ในขณะนี้</p>'
    : moods.slice(0, 8).map(m => `
      <div style="padding:12px;border-radius:14px;background:var(--surface-2);display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <strong>${m.emoji} ${m.label}</strong>
          <div style="font-size:0.82rem;color:var(--text-muted);">${m.note ? escapeHtml(m.note) : 'ไม่ได้เขียนโน้ตเพิ่มเติม'}</div>
        </div>
        <span style="font-size:0.76rem;color:var(--text-muted);white-space:nowrap;">${m.date} ${m.time || ''}</span>
      </div>`).join('');

  const tList = document.getElementById('testHistoryList');
  tList.innerHTML = tests.length === 0
    ? '<p style="color:var(--text-muted);font-size:0.88rem;">ยังไม่มีประวัติการล่องเรือสำรวจใจ</p>'
    : tests.slice(0, 8).map(t => `
      <div style="padding:12px;border-radius:14px;background:var(--surface-2);">
        <div style="display:flex;justify-content:space-between;font-size:0.84rem;gap:8px;">
          <strong>${escapeHtml(t.title)}</strong>
          <span style="color:var(--text-muted);white-space:nowrap;">${t.date}</span>
        </div>
        ${t.boat ? `<div style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">เรือคู่ใจ: ${escapeHtml(t.boat)}</div>` : ''}
        ${t.archetype ? `<div style="font-size:0.84rem;font-weight:600;margin-top:3px;">${escapeHtml(t.archetype)}</div>` : ''}
        <div style="font-size:0.82rem;color:var(--primary);margin-top:3px;">${escapeHtml(t.stage)} (${t.pct}%)</div>
      </div>`).join('');
}

function addDemoMoodHistory() {
  if (Array.isArray(journeyDemoMoods)) {
    journeyDemoMoods = null;
    renderJourney();
    showToast('กลับมาแสดงข้อมูลจริงของบัญชีแล้ว');
    return;
  }
  const sample = [
    { daysAgo: 6, score: 4, emoji: '🙂', label: 'โอเคเลย' },
    { daysAgo: 5, score: 3, emoji: '😐', label: 'เฉยๆ' },
    { daysAgo: 4, score: 2, emoji: '😔', label: 'เหนื่อย/เศร้า' },
    { daysAgo: 3, score: 2, emoji: '😔', label: 'เหนื่อย/เศร้า' },
    { daysAgo: 2, score: 4, emoji: '🙂', label: 'โอเคเลย' },
    { daysAgo: 1, score: 5, emoji: '😄', label: 'สดใสมาก' }
  ];
  journeyDemoMoods = sample.map((item, index) => ({
    id: -(index + 1),
    date: getBangkokDateKey(new Date(Date.now() - item.daysAgo * 86400000)),
    time: '18:00',
    score: item.score, emoji: item.emoji, label: item.label
  }));
  renderJourney();
  showToast('กำลังแสดงกราฟตัวอย่างเท่านั้น ไม่ได้บันทึกข้อมูลลงบัญชี');
}

// =========================================================
// AUTHENTICATION
// =========================================================
function switchAuthTab(tab) {
  document.getElementById('loginForm').style.display = tab === 'login' ? 'block' : 'none';
  document.getElementById('registerForm').style.display = tab === 'register' ? 'block' : 'none';
  document.getElementById('tabLoginBtn').className = tab === 'login' ? 'btn btn-primary btn-sm' : 'btn btn-soft btn-sm';
  document.getElementById('tabRegBtn').className = tab === 'register' ? 'btn btn-primary btn-sm' : 'btn btn-soft btn-sm';
}

const USER_PREFS_DEFAULT = {
  avatarPreset: 'cloud',
  avatarImage: '',
  fontScale: 'normal',
  reduceMotion: false
};

const USER_AVATAR_SVGS = {
  cloud: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#FCE7F0"/><path d="M11 26c-3 0-5-2.2-5-5s2.2-5 5-5c1.1-3.5 4.2-5.5 7.8-5.5 4.1 0 7.4 2.8 8 6.8 3 0 5.2 2 5.2 4.7s-2.4 4-5.4 4H11Z" fill="#FFFDF9" stroke="#D96393" stroke-width="1.8"/><circle cx="16.5" cy="21" r="1.4" fill="#664452"/><circle cx="23.5" cy="21" r="1.4" fill="#664452"/><path d="M18 23.8q2 1.6 4 0" fill="none" stroke="#664452" stroke-width="1.4" stroke-linecap="round"/></svg>',
  cat: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#FEF2DC"/><path d="M12 18 14 10l6 4 6-4 2 8a9 9 0 0 1-16 0Z" fill="#FFFDF9" stroke="#C98A42" stroke-width="1.8" stroke-linejoin="round"/><circle cx="16.5" cy="21" r="1.4" fill="#5A4230"/><circle cx="23.5" cy="21" r="1.4" fill="#5A4230"/><path d="M18 24q2 1.5 4 0" fill="none" stroke="#5A4230" stroke-width="1.4" stroke-linecap="round"/></svg>',
  bear: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#F2EAE4"/><circle cx="13" cy="14" r="3.6" fill="#C9A081"/><circle cx="27" cy="14" r="3.6" fill="#C9A081"/><circle cx="20" cy="22" r="9.5" fill="#D9B496" stroke="#8C6248" stroke-width="1.6"/><circle cx="16.5" cy="20.5" r="1.3" fill="#4E3524"/><circle cx="23.5" cy="20.5" r="1.3" fill="#4E3524"/><ellipse cx="20" cy="24.2" rx="3.4" ry="2.4" fill="#F8E9DC"/><circle cx="20" cy="23.4" r="1.2" fill="#4E3524"/></svg>',
  bunny: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#EEE7FB"/><ellipse cx="15.5" cy="13" rx="3.2" ry="7" fill="#FFFDF9" stroke="#8D6BC4" stroke-width="1.6"/><ellipse cx="24.5" cy="13" rx="3.2" ry="7" fill="#FFFDF9" stroke="#8D6BC4" stroke-width="1.6"/><circle cx="20" cy="24" r="8.5" fill="#FFFDF9" stroke="#8D6BC4" stroke-width="1.6"/><circle cx="17" cy="23" r="1.3" fill="#523E70"/><circle cx="23" cy="23" r="1.3" fill="#523E70"/><circle cx="20" cy="25.8" r="1.2" fill="#F39AB8"/></svg>',
  star: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#E6F2FD"/><path d="M20 8l3.5 7 7.7 1.1-5.6 5.4 1.3 7.7-6.9-3.6-6.9 3.6 1.3-7.7-5.6-5.4 7.7-1.1Z" fill="#FFE082" stroke="#D19A22" stroke-width="1.6" stroke-linejoin="round"/><circle cx="17.3" cy="20" r="1.2" fill="#5E4612"/><circle cx="22.7" cy="20" r="1.2" fill="#5E4612"/></svg>'
};

let draftUserAvatarPreset = 'cloud';
let draftUserAvatarImage = '';

function getUserPrefsKey() {
  return `jaioon_user_prefs_${currentUser?.uid || 'guest'}`;
}

function loadUserPreferences() {
  try {
    const raw = JSON.parse(safeGetStorage(getUserPrefsKey()));
    if (raw && typeof raw === 'object') {
      return {
        avatarPreset: Object.prototype.hasOwnProperty.call(USER_AVATAR_SVGS, raw.avatarPreset) || raw.avatarPreset === 'initial' ? raw.avatarPreset : 'cloud',
        avatarImage: typeof raw.avatarImage === 'string' && raw.avatarImage.startsWith('data:image/') ? raw.avatarImage : '',
        fontScale: ['normal', 'lg', 'xl'].includes(raw.fontScale) ? raw.fontScale : 'normal',
        reduceMotion: Boolean(raw.reduceMotion)
      };
    }
  } catch (e) {}
  return { ...USER_PREFS_DEFAULT };
}

function saveUserPreferencesLocal(prefs) {
  safeSetStorage(getUserPrefsKey(), JSON.stringify(prefs));
}

async function saveUserPreferencesCloud(prefs) {
  if (!currentUser?.uid || !firebaseAuth?.currentUser || !firestore || !CLOUD_CONFIGURED) return;
  try {
    await firestore.collection('users').doc(firebaseAuth.currentUser.uid)
      .collection('private').doc('preferences').set({
        avatarPreset: prefs.avatarPreset,
        avatarImage: prefs.avatarImage || '',
        fontScale: prefs.fontScale,
        reduceMotion: Boolean(prefs.reduceMotion),
        theme: currentTheme,
        sfxEnabled: Boolean(sfxEnabled),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
  } catch (err) {
    console.warn('Cloud prefs write failed:', err?.code || err);
  }
}

async function loadCloudUserPreferences() {
  if (!currentUser?.uid || !firebaseAuth?.currentUser || !firestore || !CLOUD_CONFIGURED) return;
  try {
    const snap = await firestore.collection('users').doc(firebaseAuth.currentUser.uid)
      .collection('private').doc('preferences').get();
    if (!snap.exists) {
      applyUserPreferences();
      return;
    }
    const cloud = snap.data() || {};
    const merged = {
      avatarPreset: Object.prototype.hasOwnProperty.call(USER_AVATAR_SVGS, cloud.avatarPreset) || cloud.avatarPreset === 'initial' ? cloud.avatarPreset : 'cloud',
      avatarImage: typeof cloud.avatarImage === 'string' && cloud.avatarImage.startsWith('data:image/') ? cloud.avatarImage : '',
      fontScale: ['normal', 'lg', 'xl'].includes(cloud.fontScale) ? cloud.fontScale : 'normal',
      reduceMotion: Boolean(cloud.reduceMotion)
    };
    saveUserPreferencesLocal(merged);
    if (['light', 'warm', 'dark'].includes(cloud.theme)) setTheme(cloud.theme);
    if (typeof cloud.sfxEnabled === 'boolean') {
      sfxEnabled = cloud.sfxEnabled;
      safeSetStorage(STORAGE_KEYS.SFX, sfxEnabled);
      const sfxBtn = document.getElementById('sfxToggleBtn');
      if (sfxBtn) sfxBtn.innerText = sfxEnabled ? '🔔' : '🔕';
    }
    applyUserPreferences();
  } catch (err) {
    console.warn('Cloud prefs read failed:', err?.code || err);
  }
}

function applyUserPreferences(prefsOverride = null) {
  const prefs = prefsOverride || loadUserPreferences();
  document.documentElement.dataset.fontScale = ['normal', 'lg', 'xl'].includes(prefs.fontScale) ? prefs.fontScale : 'normal';
  document.documentElement.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false';
  updateAuthButton();
}

function getInitialChar(name) {
  const cleaned = String(name || 'U').trim();
  return cleaned ? Array.from(cleaned)[0].toUpperCase() : 'U';
}

function buildUserAvatarHtml(name, prefs, isLarge = false) {
  const safeImg = prefs && typeof prefs.avatarImage === 'string' && prefs.avatarImage.startsWith('data:image/') ? prefs.avatarImage : '';
  const preset = prefs?.avatarPreset || 'cloud';
  let inner = '';
  if (safeImg) {
    inner = `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(name || 'avatar')}">`;
  } else if (preset === 'initial') {
    inner = `<span>${escapeHtml(getInitialChar(name))}</span>`;
  } else {
    inner = USER_AVATAR_SVGS[preset] || USER_AVATAR_SVGS.cloud;
  }
  const sz = isLarge ? ' is-lg' : '';
  return `<span class="user-avatar-holder${sz}"><span class="user-avatar-circle${sz}">${inner}</span><span class="user-online-dot" aria-hidden="true"></span></span>`;
}

function switchUserSettingsTab(tab) {
  const valid = ['profile', 'prefs', 'account'].includes(tab) ? tab : 'profile';
  document.querySelectorAll('.user-settings-tab[data-uset-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.usetTab === valid);
  });
  document.querySelectorAll('#authLoggedInBox .user-settings-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `uset-tab-${valid}`);
  });
}

function syncAvatarPresetSelectionUI() {
  document.querySelectorAll('.user-avatar-option[data-avatar-preset]').forEach(btn => {
    btn.classList.toggle('selected', !draftUserAvatarImage && btn.dataset.avatarPreset === draftUserAvatarPreset);
  });
  const demo = document.getElementById('userAvatarInitialDemo');
  const nameVal = document.getElementById('userPrefNameInput')?.value || currentUser?.name || 'U';
  if (demo) demo.textContent = getInitialChar(nameVal);
  const preview = document.getElementById('userSettingsAvatarPreview');
  if (preview) {
    preview.outerHTML = `<div id="userSettingsAvatarPreview" class="user-avatar-holder is-lg">${buildUserAvatarHtml(nameVal, { avatarPreset: draftUserAvatarPreset, avatarImage: draftUserAvatarImage }, true).replace(/^<span class="user-avatar-holder is-lg">|<\/span>$/g, '')}</div>`;
  }
  const clearBtn = document.getElementById('clearUserAvatarBtn');
  if (clearBtn) clearBtn.style.display = draftUserAvatarImage ? 'inline-flex' : 'none';
  const photoLabel = document.getElementById('userAvatarBtnLabel');
  if (photoLabel) photoLabel.textContent = draftUserAvatarImage ? 'เปลี่ยนรูปภาพอื่น' : 'เปลี่ยนรูปภาพ';
}

function selectUserAvatarPreset(preset) {
  draftUserAvatarPreset = Object.prototype.hasOwnProperty.call(USER_AVATAR_SVGS, preset) || preset === 'initial' ? preset : 'cloud';
  draftUserAvatarImage = '';
  syncAvatarPresetSelectionUI();
}

function handleUserAvatarUpload(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  if (file.size > 5000000) return showToast('ไฟล์รูปใหญ่เกินไป กรุณาเลือกไฟล์ไม่เกิน 5 MB');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const size = 160;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      draftUserAvatarImage = c.toDataURL('image/webp', 0.85);
      syncAvatarPresetSelectionUI();
      showToast('อัปโหลดรูปแล้ว กด "บันทึกโปรไฟล์และรูปประจำตัว" เพื่อยืนยัน');
    };
    img.onerror = () => showToast('ไม่สามารถอ่านไฟล์รูปนี้ได้ กรุณาเลือกรูปอื่น');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function clearUserCustomAvatar() {
  draftUserAvatarImage = '';
  const input = document.getElementById('userAvatarFileInput');
  if (input) input.value = '';
  syncAvatarPresetSelectionUI();
}

async function saveUserProfileSettings() {
  if (!currentUser) return;
  const newName = (document.getElementById('userPrefNameInput')?.value || '').trim();
  if (!newName || newName.length > 80) return showToast('กรุณากรอกชื่อที่แสดง 1–80 ตัวอักษร');

  const prefs = {
    ...loadUserPreferences(),
    avatarPreset: draftUserAvatarPreset,
    avatarImage: draftUserAvatarImage
  };
  saveUserPreferencesLocal(prefs);

  currentUser.name = newName;
  safeSetStorage(STORAGE_KEYS.SESSION, JSON.stringify(currentUser));

  if (firebaseAuth?.currentUser) {
    try { await firebaseAuth.currentUser.updateProfile({ displayName: newName }); } catch (_) {}
    if (firestore && CLOUD_CONFIGURED) {
      try {
        await firestore.collection('users').doc(firebaseAuth.currentUser.uid).update({
          name: newName,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (err) {
        console.warn('Profile doc update skipped:', err?.code || err);
      }
    }
    await saveUserPreferencesCloud(prefs);
  }

  updateAuthButton();
  refreshAuthModal();
  renderJourney();
  if (typeof renderStats === 'function') renderStats();
  showToast('บันทึกโปรไฟล์และรูปประจำตัวเรียบร้อยแล้ว');
}

function previewUserFontScale(scale) {
  document.documentElement.dataset.fontScale = ['normal', 'lg', 'xl'].includes(scale) ? scale : 'normal';
}

function markUserPrefChanged() {}

async function handleUserPrefSwitchChange(key, checked) {
  const next = Boolean(checked);
  if (key === 'sfx') {
    sfxEnabled = next;
    safeSetStorage(STORAGE_KEYS.SFX, sfxEnabled);
    const sfxBtn = document.getElementById('sfxToggleBtn');
    if (sfxBtn) sfxBtn.innerText = sfxEnabled ? '🔔' : '🔕';
    if (sfxEnabled) playTone(659.25, 0.12);
    return;
  }
  if (key === 'reduceMotion') {
    const prefs = { ...loadUserPreferences(), reduceMotion: next };
    saveUserPreferencesLocal(prefs);
    applyUserPreferences(prefs);
    await saveUserPreferencesCloud(prefs);
    return;
  }
  if (key === 'autoGuideOff') {
    setPageGuideAutoOff(next, { silent: true });
  }
}

async function saveUserAppPreferences() {
  const fontScale = document.getElementById('userPrefFontScale')?.value || 'normal';
  const reduceMotion = Boolean(document.getElementById('userPrefReduceMotion')?.checked);
  const nextSfx = Boolean(document.getElementById('userPrefSfx')?.checked);
  const autoOff = Boolean(document.getElementById('userPrefAutoGuideOff')?.checked);

  sfxEnabled = nextSfx;
  safeSetStorage(STORAGE_KEYS.SFX, sfxEnabled);
  const sfxBtn = document.getElementById('sfxToggleBtn');
  if (sfxBtn) sfxBtn.innerText = sfxEnabled ? '🔔' : '🔕';
  setPageGuideAutoOff(autoOff, { silent: true });

  const prefs = {
    ...loadUserPreferences(),
    fontScale: ['normal', 'lg', 'xl'].includes(fontScale) ? fontScale : 'normal',
    reduceMotion
  };
  saveUserPreferencesLocal(prefs);
  applyUserPreferences(prefs);
  await saveUserPreferencesCloud(prefs);
  showToast('บันทึกการตั้งค่าการใช้งานแล้ว');
}

async function changeUserPassword() {
  const currPass = document.getElementById('userCurrPass')?.value || '';
  const newPass = document.getElementById('userNewPass')?.value || '';
  const confirmPass = document.getElementById('userConfirmPass')?.value || '';
  if (!currPass || newPass.length < 8) return showToast('กรอกรหัสผ่านเดิม และรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร');
  if (newPass !== confirmPass) return showToast('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน');
  const user = firebaseAuth?.currentUser;
  if (!user || !user.email) return showToast('กรุณาเข้าสู่ระบบด้วยบัญชี Firebase ก่อนเปลี่ยนรหัสผ่าน');
  try {
    const cred = firebase.auth.EmailAuthProvider.credential(user.email, currPass);
    await user.reauthenticateWithCredential(cred);
    await user.updatePassword(newPass);
    document.getElementById('userCurrPass').value = '';
    document.getElementById('userNewPass').value = '';
    document.getElementById('userConfirmPass').value = '';
    showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว');
  } catch (error) {
    const code = error?.code || '';
    const msg = (code === 'auth/wrong-password' || code === 'auth/invalid-credential')
      ? 'รหัสผ่านปัจจุบันไม่ถูกต้อง'
      : code === 'auth/weak-password'
        ? 'รหัสผ่านใหม่ไม่ปลอดภัยพอ (ควรยาวอย่างน้อย 8 ตัวอักษร)'
        : 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง';
    showToast(msg);
  }
}

function refreshAuthModal() {
  const loggedIn = !!currentUser;
  const registrationStatus = document.getElementById('registrationStatus');
  if (registrationStatus) registrationStatus.innerHTML = PRIVACY_NOTICE_PUBLISHED
    ? '<strong>ก่อนสมัคร:</strong> ตรวจอ่านประกาศความเป็นส่วนตัวและทำตามขั้นตอนความยินยอมที่ผู้รับผิดชอบกำหนด บัญชีนี้ยังไม่มีระบบกู้รหัสผ่านทางอีเมล โปรดเก็บข้อมูลเข้าสู่ระบบไว้ให้ปลอดภัย'
    : '<strong>ปิดรับสมัครชั่วคราว:</strong> ประกาศความเป็นส่วนตัวยังเป็นฉบับร่าง ต้องให้ผู้รับผิดชอบตรวจสอบและเผยแพร่ก่อน จึงจะสมัครสมาชิกได้ บัญชีนี้ยังไม่มีระบบกู้รหัสผ่านทางอีเมล โปรดจำชื่อผู้ใช้และรหัสผ่านไว้';

  const card = document.getElementById('authModalCard');
  if (card) card.classList.toggle('is-settings-mode', loggedIn);
  const title = document.getElementById('authModalTitle');
  if (title) title.textContent = loggedIn ? 'โปรไฟล์และการตั้งค่าของฉัน' : '👤 บัญชีพื้นที่ส่วนตัว (ใจอุ่น)';
  const sub = document.getElementById('authModalSubtitle');
  if (sub) sub.style.display = loggedIn ? 'none' : 'block';

  document.getElementById('authLoggedInBox').style.display = loggedIn ? 'block' : 'none';
  document.getElementById('authFormsBox').style.display = loggedIn ? 'none' : 'block';
  if (loggedIn) {
    const prefs = loadUserPreferences();
    draftUserAvatarPreset = prefs.avatarPreset;
    draftUserAvatarImage = prefs.avatarImage;
    document.getElementById('currentUserDisplay').textContent = currentUser.name;
    document.getElementById('currentUserEmail').textContent = `@${currentUser.username}`;
    const nameInput = document.getElementById('userPrefNameInput');
    if (nameInput) nameInput.value = currentUser.name || '';
    const fontSel = document.getElementById('userPrefFontScale');
    if (fontSel) fontSel.value = prefs.fontScale || 'normal';
    const sfxChk = document.getElementById('userPrefSfx');
    if (sfxChk) sfxChk.checked = Boolean(sfxEnabled);
    const motionChk = document.getElementById('userPrefReduceMotion');
    if (motionChk) motionChk.checked = Boolean(prefs.reduceMotion);
    const guideChk = document.getElementById('userPrefAutoGuideOff');
    if (guideChk) guideChk.checked = safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) === '1';
    const sumEl = document.getElementById('userAccountStatsSummary');
    if (sumEl) {
      const d = loadUserData();
      sumEl.innerHTML = `<strong>สรุปข้อมูลในบัญชีของฉัน</strong><br>เช็กอินอารมณ์ ${d.moods.length} ครั้ง · ล่องเรือประเมิน ${d.tests.length} ครั้ง · โน้ตในขวดใจ ${d.jar.length} แผ่น<br><span style="font-size:0.78rem;color:var(--text-muted);">ข้อมูลส่วนตัวถูกแยกเก็บเฉพาะบัญชีของคุณเท่านั้น</span>`;
    }
    syncAvatarPresetSelectionUI();
  }
}

function updateAuthButton() {
  const btn = document.getElementById('authBtn');
  if (btn) {
    if (currentUser) {
      const prefs = loadUserPreferences();
      const displayName = currentUser.name || currentUser.username || 'บัญชีของฉัน';
      btn.className = 'icon-pill auth-avatar-pill stats-no-icon-rewrite';
      btn.innerHTML = `${buildUserAvatarHtml(displayName, prefs, false)}<span class="auth-avatar-name">${escapeHtml(displayName)}</span><span class="auth-avatar-caret" aria-hidden="true">▾</span>`;
      btn.title = 'โปรไฟล์และการตั้งค่าของฉัน';
      btn.setAttribute('aria-label', `เข้าสู่ระบบแล้วในชื่อ ${displayName} — กดเพื่อตั้งค่าบัญชี`);
    } else {
      btn.className = 'icon-pill primary';
      btn.textContent = 'เข้าสู่ระบบ';
      btn.title = 'เข้าสู่ระบบหรือสมัครสมาชิก';
      btn.setAttribute('aria-label', 'เข้าสู่ระบบ');
    }
  }
  const jBtn = document.getElementById('journeyAccountBtn');
  if (jBtn) jBtn.textContent = currentUser ? 'ตั้งค่าบัญชี' : 'เข้าสู่ระบบ / บัญชี';
}

async function handleRegister() {
  const name = document.getElementById('regName').value.trim();
  const username = document.getElementById('regUser').value.trim().toLowerCase();
  const pass = document.getElementById('regPass').value;

  const dataConsent = document.getElementById('regDataConsent')?.checked === true;
  const guardianConsent = document.getElementById('regGuardianConsent')?.checked === true;
  if (!name || !/^[a-z0-9._-]{3,24}$/.test(username) || pass.length < 8) {
    return showToast('กรุณากรอกชื่อผู้ใช้ 3–24 ตัว และรหัสผ่านอย่างน้อย 8 ตัวอักษร');
  }
  if (!PRIVACY_NOTICE_PUBLISHED) return showToast('ผู้ดูแลยังไม่ได้เผยแพร่ประกาศความเป็นส่วนตัวฉบับสมบูรณ์ จึงยังเปิดรับสมัครไม่ได้');
  if (getSystemControl().allowRegistration === false) return showToast('ผู้ดูแลระบบปิดรับสมัครสมาชิกชั่วคราว');
  if (!dataConsent) return showToast('กรุณาอ่านและยืนยันประกาศความเป็นส่วนตัวก่อนสมัคร');
  if (!guardianConsent) return showToast('กรุณายืนยันว่าได้ดำเนินการเรื่องความยินยอมของผู้ปกครองเมื่อจำเป็นแล้ว');
  if (!CLOUD_CONFIGURED || !firebaseAuth || !firestore) {
    return showToast('ยังสมัครสมาชิกถาวรไม่ได้ กรุณารอผู้ดูแลตั้งค่า Firebase ก่อน');
  }

  if (CLOUD_CONFIGURED && firebaseAuth && firestore) {
    window.__jaioonRegistering = true;
    try {
      const credential = await firebaseAuth.createUserWithEmailAndPassword(usernameToAuthEmail(username), pass);
      await credential.user.updateProfile({ displayName: name });
      await firestore.collection("users").doc(credential.user.uid).set({
        name, username,
        privacyNoticeVersion: '2026-12-v1',
        dataStorageAcknowledged: true,
        guardianConsentAcknowledged: guardianConsent,
        guardianAiConsentStatus: 'pending',
        consentAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      currentUser = { uid: credential.user.uid, name, username };
      safeSetStorage(STORAGE_KEYS.SESSION, JSON.stringify(currentUser));
      await loadCloudUserData();
      await loadAiConsentSettings();
      document.getElementById('regPass').value = '';
      updateAuthButton();
    if (typeof applyUserPreferences === 'function') applyUserPreferences();
      closeModal('authModal');
      renderJar();
      renderJourney();
      if (typeof renderStats === 'function') renderStats();
      window.__jaioonRegistering = false;
      showToast(`สร้างบัญชีสำเร็จ ยินดีต้อนรับคุณ ${name}`);
      return;
    } catch (error) {
      window.__jaioonRegistering = false;
      const message = error.code === "auth/email-already-in-use" ? "ชื่อผู้ใช้นี้ถูกใช้แล้ว" :
        error.code === "auth/weak-password" ? "รหัสผ่านยังไม่ปลอดภัยพอ" :
        error.code === "auth/operation-not-allowed" ? "เจ้าของระบบต้องเปิด Email/Password ใน Firebase Authentication ก่อน" :
        "สร้างบัญชีไม่สำเร็จ กรุณาตรวจการตั้งค่า Firebase แล้วลองอีกครั้ง";
      return showToast(message);
    }
  }

  return showToast('ไม่สามารถสมัครสมาชิกได้ในขณะนี้ กรุณาตรวจสอบการเชื่อมต่อ Firebase');
}

async function handleLogin() {
  const username = document.getElementById('loginUser').value.trim().toLowerCase();
  const pass = document.getElementById('loginPass').value;

  if (CLOUD_CONFIGURED && firebaseAuth) {
    try {
      const credential = await firebaseAuth.signInWithEmailAndPassword(usernameToAuthEmail(username), pass);
      const profile = await firestore.collection("users").doc(credential.user.uid).get();
      const p = profile.exists ? profile.data() : {};
      currentUser = { uid: credential.user.uid, name: p.name || credential.user.displayName || username, username: p.username || username };
      safeSetStorage(STORAGE_KEYS.SESSION, JSON.stringify(currentUser));
      await loadCloudUserData();
      document.getElementById('loginPass').value = '';
      updateAuthButton();
    if (typeof applyUserPreferences === 'function') applyUserPreferences();
      closeModal('authModal');
      renderJar();
      renderJourney();
      if (typeof renderStats === 'function') renderStats();
      showToast(`เข้าสู่ระบบสำเร็จ ยินดีต้อนรับกลับมา ${currentUser.name}`);
      return;
    } catch (error) {
      return showToast('เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจชื่อผู้ใช้และรหัสผ่าน');
    }
  }

  return showToast('ระบบบัญชีถาวรยังไม่พร้อมใช้งาน กรุณาให้ผู้ดูแลตั้งค่า Firebase ก่อน');
}
async function logoutUser() {
  if (firebaseAuth && firebaseAuth.currentUser) {
    try { await firebaseAuth.signOut(); }
    catch (error) { return showToast('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง'); }
  }
  clearTransientPrivateViews();
  const loginPass = document.getElementById('loginPass');
  const registerPass = document.getElementById('regPass');
  if (loginPass) loginPass.value = '';
  if (registerPass) registerPass.value = '';
  currentUser = null;
  safeRemoveStorage(STORAGE_KEYS.SESSION);
  if (typeof applyUserPreferences === 'function') applyUserPreferences({ ...USER_PREFS_DEFAULT });
  updateAuthButton();
  refreshAuthModal();
  renderJar();
  renderJourney();
  if (typeof statsSampleMode !== 'undefined') statsSampleMode = false;
  if (typeof renderStats === 'function') renderStats();
  showToast('ออกจากระบบแล้ว กลับสู่โหมดผู้เยี่ยมชม');
}

// =========================================================
// PUBLIC SITE BRANDING & MEMBER SUPPORT HELPERS
// (Admin portal lives separately in admin.html + assets/js/admin.js)
// =========================================================
const DEFAULT_BRAND_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 29c-5 0-8-4-8-9s4-9 9-9c2-6 7-9 13-9s11 4 13 10c6 0 10 4 10 10s-5 10-11 10H10Z" transform="translate(1 5)" fill="#fffdf8" stroke="#D96393" stroke-width="2.2"/><ellipse cx="14.5" cy="30" rx="2.3" ry="1.4" fill="#F8A8C4" opacity=".75"/><ellipse cx="33.5" cy="30" rx="2.3" ry="1.4" fill="#F8A8C4" opacity=".75"/><path d="M17 27q2 2 4 0m6 0q2 2 4 0M22 32q3 2 6 0" fill="none" stroke="#664452" stroke-width="1.8" stroke-linecap="round"/></svg>';

function formatCareDate(value) {
  try {
    const d = value?.toDate ? value.toDate() : value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? 'ไม่ระบุวันที่' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  } catch (_) { return 'ไม่ระบุวันที่'; }
}

function statusLabel(status) {
  return ({ new: 'รับเรื่องแล้ว', reviewing: 'กำลังตรวจสอบ', referred: 'ประสานต่อ', closed: 'ปิดเคส' })[status] || 'รับเรื่องแล้ว';
}

async function submitSupportCase() {
  if (!PRIVACY_NOTICE_PUBLISHED) return showToast('ผู้ดูแลยังไม่ได้เผยแพร่ประกาศความเป็นส่วนตัวฉบับสมบูรณ์');
  if (getSystemControl().enableSupport === false) return showToast('ระบบส่งคำขอช่วยเหลือปิดปรับปรุงชั่วคราว');
  if (!currentUser?.uid || !firebaseAuth?.currentUser || !firestore || !CLOUD_CONFIGURED) {
    document.getElementById('supportLoginNotice')?.style && (document.getElementById('supportLoginNotice').style.display = 'block');
    return showToast('กรุณาเข้าสู่ระบบด้วยบัญชีที่เชื่อม Firebase ก่อน');
  }
  const category = document.getElementById('supportCategory')?.value || 'อื่น ๆ';
  const summary = String(document.getElementById('supportSummary')?.value || '').trim();
  const message = String(document.getElementById('supportMessage')?.value || '').trim();
  const share = document.getElementById('supportShareConsent')?.checked === true;
  const guardian = document.getElementById('supportGuardianConsent')?.checked === true;
  const shareGuardian = document.getElementById('supportShareGuardianConsent')?.checked === true;
  if (summary.length < 4 || message.length < 10) return showToast('กรุณากรอกสรุปอย่างน้อย 4 ตัวอักษร และรายละเอียดอย่างน้อย 10 ตัวอักษร');
  if (!share) return showToast('กรุณายืนยันก่อนว่าต้องการแชร์ข้อความนี้กับทีมดูแล');
  const btn = document.getElementById('supportSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'กำลังส่งคำขอ…'; }
  try {
    const caseNumber = `JO-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
    await firestore.collection('supportCases').add({
      caseNumber,
      ownerUid: firebaseAuth.currentUser.uid,
      ownerName: String(currentUser.name || 'สมาชิก').slice(0, 80),
      ownerUsername: String(currentUser.username || '').slice(0, 24),
      category: String(category).slice(0, 60),
      summary: summary.slice(0, 100),
      message: message.slice(0, 3000),
      status: 'new',
      shareWithCareTeam: true,
      consentDiscussGuardian: guardian,
      consentShareWithGuardian: shareGuardian,
      consentVersion: 'member-care-2026-12-v1',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    document.getElementById('supportSummary').value = '';
    document.getElementById('supportMessage').value = '';
    document.getElementById('supportShareConsent').checked = false;
    document.getElementById('supportGuardianConsent').checked = false;
    document.getElementById('supportShareGuardianConsent').checked = false;
    showToast(`ส่งคำขอแล้ว · เลขที่ ${caseNumber}`);
    await renderMySupportCases();
  } catch (error) {
    console.error('Create support case:', error);
    showToast('ส่งคำขอไม่สำเร็จ กรุณาตรวจการเชื่อม Firebase และ Firestore Rules');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'ส่งคำขอให้ทีมดูแล'; }
  }
}

async function renderMySupportCases() {
  const box = document.getElementById('mySupportCases');
  const loginNotice = document.getElementById('supportLoginNotice');
  if (!box) return;
  if (loginNotice) loginNotice.style.display = currentUser?.uid ? 'none' : 'block';
  if (!currentUser?.uid || !firestore) {
    box.innerHTML = '<p class="section-desc">เข้าสู่ระบบเพื่อส่งและติดตามคำขอของคุณ</p>';
    return;
  }
  try {
    const snap = await firestore.collection('supportCases').where('ownerUid', '==', currentUser.uid)
      .orderBy('createdAt', 'desc').limit(30).get();
    if (snap.empty) { box.innerHTML = '<p class="section-desc">ยังไม่มีคำขอที่ส่งไว้</p>'; return; }
    box.innerHTML = snap.docs.map(doc => {
      const d = doc.data();
      return `<div class="support-case-item"><div><strong>${escapeHtml(d.caseNumber || doc.id)}</strong><div>${escapeHtml(d.summary || d.category || 'คำขอช่วยเหลือ')}</div><small class="support-case-meta">${escapeHtml(formatCareDate(d.createdAt))} · ${escapeHtml(d.category || '')}</small></div><span class="case-status ${escapeHtml(d.status || 'new')}">${escapeHtml(statusLabel(d.status))}</span></div>`;
    }).join('');
  } catch (error) {
    console.error('Load own support cases:', error);
    box.innerHTML = '<p class="section-desc">โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่</p>';
  }
}

function getSystemControl() {
  const def = (DEFAULT_CONFIG && DEFAULT_CONFIG.systemControl) || {
    maintenanceMode: false,
    maintenanceMessage: 'เว็บไซต์กำลังปิดปรับปรุงระบบชั่วคราว กรุณากลับมาใช้งานใหม่ภายหลัง',
    bannerEnabled: false,
    bannerLevel: 'info',
    bannerText: '',
    allowRegistration: true,
    enableAi: true,
    enableSupport: true,
    enableGames: true,
    enableStats: true,
    statsLockDays: 30
  };
  return { ...def, ...(siteConfig && siteConfig.systemControl ? siteConfig.systemControl : {}) };
}

function getStatsLockDays() {
  const raw = Number(getSystemControl().statsLockDays);
  return Math.max(1, Math.min(365, Math.round(raw || 30)));
}

function applySiteConfig() {
  const root = document.documentElement;
  root.style.setProperty('--primary', siteConfig.primaryColor);
  root.style.setProperty('--primary-soft', `${siteConfig.primaryColor}29`);
  root.style.setProperty('--secondary', siteConfig.secondaryColor);
  root.style.setProperty('--secondary-soft', `${siteConfig.secondaryColor}2E`);
  root.style.setProperty('--radius', `${siteConfig.radius}px`);

  document.body.classList.remove('card-style-glass', 'card-style-flat', 'card-style-shadow');
  document.body.classList.add(`card-style-${siteConfig.cardStyle}`);

  const titleEl = document.getElementById('siteTitle');
  if (titleEl) titleEl.innerText = siteConfig.siteTitle;
  const subEl = document.getElementById('siteSubtitle');
  if (subEl) subEl.innerText = siteConfig.siteSubtitle;

  const logoEl = document.getElementById('brandLogo');
  if (logoEl) {
    if (!siteConfig.brandLogo || siteConfig.brandLogo === '☁️') {
      logoEl.innerHTML = DEFAULT_BRAND_SVG;
    } else {
      logoEl.innerText = siteConfig.brandLogo;
    }
  }

  const heroHeadingEl = document.getElementById('heroHeading');
  if (heroHeadingEl) heroHeadingEl.innerText = siteConfig.heroHeading;
  const annEl = document.getElementById('announcementText');
  if (annEl) annEl.innerText = siteConfig.announcement;

  Object.entries(siteConfig.sections || {}).forEach(([secId, visible]) => {
    const el = document.querySelector(`[data-section-id="${secId}"]`);
    if (el) el.style.display = visible ? '' : 'none';
  });

  // Live System Controls from admin.html
  const sc = getSystemControl();
  const maintOverlay = document.getElementById('siteMaintenanceOverlay');
  const maintMsg = document.getElementById('siteMaintenanceMessage');
  if (maintOverlay) maintOverlay.style.display = sc.maintenanceMode === true ? 'flex' : 'none';
  if (maintMsg) maintMsg.textContent = sc.maintenanceMessage || 'เว็บไซต์กำลังปิดปรับปรุงระบบชั่วคราว กรุณากลับมาใช้งานใหม่ภายหลัง';

  const banner = document.getElementById('siteAlertBanner');
  if (banner) {
    const text = String(sc.bannerText || '').trim();
    if (sc.bannerEnabled && text) {
      banner.style.display = 'block';
      banner.className = `site-alert-banner level-${['info', 'warn', 'good'].includes(sc.bannerLevel) ? sc.bannerLevel : 'info'}`;
      banner.textContent = text;
    } else {
      banner.style.display = 'none';
    }
  }

  const moduleMap = { ai: sc.enableAi !== false, games: sc.enableGames !== false, stats: sc.enableStats !== false, support: sc.enableSupport !== false };
  Object.entries(moduleMap).forEach(([viewName, enabled]) => {
    document.querySelectorAll(`[data-view="${viewName}"]`).forEach(btn => {
      btn.style.display = enabled ? '' : 'none';
    });
    if (!enabled && typeof currentViewName !== 'undefined' && currentViewName === viewName) {
      switchView('home', true);
    }
  });
  if (typeof renderStats === 'function') renderStats();

  renderSkyBackdrop();
  renderMascot(false);
  initAiFriend();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}


// =========================================================
// CUTE CARTOON WELCOME & USAGE GUIDE (น้องเมฆปุยพาทัวร์เว็บใจอุ่น)
// =========================================================
const TOUR_STORAGE_KEY = 'jaioon_cartoon_tour_mute_v2';
let cartoonTourIdx = 0;

const JAIOON_PAGE_MANUAL = [{"id":"home","icon":"🏠","label":"หน้าหลัก","title":"เริ่มต้นที่หน้าหลัก","intro":"หน้าแรกเน้น 3 ตัวเลือกหลักกดง่าย และเข้าถึงเมนูทั้งหมดได้โดยตรงจากแถบด้านล่าง","steps":["ลงเรือ 35 ข้อ — ล่องเรือสำรวจความรู้สึก 5 ด้านพร้อมสรุปตัวตน","เพื่อน AI ใจอุ่น — พูดคุยและระบายความรู้สึกอย่างสบายใจ","เกมพักใจ — มินิเกมเบาใจ เช่น ฟองสบู่ โคมลอย จับคู่ วาดรูป คาลิมบา และรับใจอุ่น","เมนูทั้งหมด 8 ปุ่ม (หน้าหลัก ลงเรือ ขวดใจ เกม AI สถิติ เส้นทาง ช่วยเหลือ) อยู่ที่แถบด้านล่างโดยตรง"]},{"id":"assess","icon":"⛵","label":"ล่องเรือสำรวจใจ","title":"สำรวจความรู้สึกผ่านแบบคำถาม","intro":"เลือกหัวข้อที่อยากทบทวน แล้วค่อย ๆ ตอบตามความรู้สึกในช่วงนี้","steps":["เลือกแบบสำรวจรวม หรือเลือกหัวข้อเฉพาะที่สนใจ","ตั้งชื่อเรือและเลือกแบบเรือได้ตามชอบ","ตอบตามความรู้สึกจริง ข้ามหรือหยุดพักได้","อ่านผลในฐานะข้อสังเกตเบื้องต้น ไม่ใช่การวินิจฉัยโรค"]},{"id":"jar","icon":"🫙","label":"ขวดระบายใจ","title":"เขียนแล้วเก็บไว้ในขวดใจ","intro":"ใช้เขียนสิ่งที่อยากบันทึก แยกหมวด และย้อนกลับมาอ่านได้","steps":["เลือกหมวดความรู้สึกก่อนเขียน","เขียนเฉพาะสิ่งที่สบายใจจะแบ่งปัน ไม่ต้องใส่ชื่อหรือข้อมูลของคนอื่น","กดหย่อนลูกแก้วเพื่อบันทึก","ใช้ตัวกรองเพื่อหาเรื่องเก่า แตะการ์ดเพื่ออ่าน และลบรายการที่ไม่ต้องการได้"]},{"id":"games","icon":"🎮","label":"พักใจและเกม","title":"เลือกกิจกรรมที่อยากเล่น","intro":"เกมสั้น ๆ สำหรับพักจากหน้าจอเรียนและทำกิจกรรมสร้างสรรค์","steps":["เลือกเกมจากรายการ แล้วกดเข้าเล่น","เกมจับคู่มีระดับและจำนวนครั้งที่เปิดการ์ด","กระดานวาดรูปมีสี เครื่องมือวาด ยางลบ ย้อนกลับ และบันทึกผลงาน","ผลงานที่กดบันทึกจะอยู่ในแกลเลอรีของบัญชีหรือเบราว์เซอร์ที่ใช้งาน"]},{"id":"ai","icon":"🤖","label":"เพื่อน AI","title":"คุยกับเพื่อน AI","intro":"พื้นที่สนทนาเพื่อช่วยเรียบเรียงความคิดและรับฟังเบื้องต้น","steps":["เลือกหมวดเรื่องที่อยากพูดคุย","อ่านคำชี้แจงความเป็นส่วนตัวและทำตามเงื่อนไขก่อนส่งข้อความ","หลีกเลี่ยงชื่อจริง ที่อยู่ เบอร์โทร รหัสผ่าน และข้อมูลระบุตัวตน","AI ไม่ใช่แพทย์ นักจิตวิทยา หรือบริการฉุกเฉิน หากต้องการความช่วยเหลือเร่งด่วนให้ติดต่อผู้ใหญ่ที่ไว้ใจหรือผู้เชี่ยวชาญ"]},{"id":"stats","icon":"📈","label":"สถิติ","title":"ติดตามอารมณ์แบบเรียลไทม์และรายงาน PDF","intro":"เช็กความรู้สึกที่ผ่านมาแบบเรียลไทม์ว่าอาการลดลง ทรงตัว หรือหนักมากขึ้น","steps":["บันทึกอารมณ์และอาการร่วมได้ทุกวัน ระบบจะอัปเดตแนวโน้มแบบเรียลไทม์ทันที","สถิติเชิงลึกและรายงาน PDF จะปลดล็อกเมื่อบันทึกครบ 1 เดือน (30 วัน) และดูได้ต่อเนื่องสูงสุด 12 เดือน (1 ปี)","เลือกช่วงเวลา 1, 3, 6 หรือ 12 เดือน หรือเจาะจงดูรายเดือนได้","กดบันทึกเป็น PDF (ฉบับทางการ A4) เพื่อนำไปพิมพ์ส่งหรือปรึกษาแพทย์/ผู้เชี่ยวชาญ"]},{"id":"articles","icon":"📚","label":"บทความ","title":"อ่านบทความดูแลใจ","intro":"เลือกอ่านเนื้อหาสั้น ๆ ตามหัวข้อที่สนใจ","steps":["เลือกหมวดหมู่จากแถบตัวกรอง","กดการ์ดบทความเพื่ออ่านฉบับเต็ม","ใช้เนื้อหาเป็นข้อมูลประกอบ ไม่จำเป็นต้องทำตามทุกข้อ"]},{"id":"journey","icon":"📈","label":"เส้นทางใจ","title":"ทบทวนบันทึกที่ผ่านมา","intro":"ดูจำนวนเช็กอิน คะแนนเฉลี่ย กราฟแนวโน้ม และประวัติการสำรวจใจ","steps":["กราฟจะแสดงจากข้อมูลที่บันทึกจริงเมื่อมีข้อมูลเพียงพอ","ปุ่มกราฟตัวอย่างใช้ดูหน้าตากราฟเท่านั้น ไม่เพิ่มข้อมูลตัวอย่างลงในบัญชี","ประวัติอารมณ์และแบบสำรวจเป็นข้อมูลส่วนตัวของเจ้าของบัญชี","หากใช้เครื่องสาธารณะควรออกจากระบบเมื่อใช้งานเสร็จ"]},{"id":"support","icon":"💛","label":"ขอความช่วยเหลือ","title":"ส่งคำขอให้ทีมใจอุ่น","intro":"ใช้เมื่ออยากให้ทีมดูแลรับทราบเรื่องที่ต้องการความช่วยเหลือ","steps":["เลือกหัวข้อและเขียนเฉพาะรายละเอียดที่จำเป็น","อ่านเงื่อนไขการแชร์ข้อมูลก่อนส่ง","ส่งเฉพาะข้อมูลที่คุณยินยอมให้ทีมดูแลเห็น","หากเป็นเรื่องเร่งด่วนหรือเกี่ยวข้องกับความปลอดภัย ให้ติดต่อผู้ใหญ่ที่ไว้ใจหรือหน่วยช่วยเหลือโดยตรง ไม่ต้องรอการตอบกลับจากเว็บ"]}];
const PAGE_GUIDE_AUTO_OFF_KEY = 'jaioon_page_guide_auto_off_v1';
const TOUR_SEEN_KEY = 'jaioon_welcome_tour_seen_v1';
let pageGuideTimer = null;
let welcomeTourOpenedThisSession = false;
let initialAuthStateResolved = false;
let helpManualCurrentPage = 'home';

function getCurrentViewName() {
  const active = document.querySelector('.view-section.active');
  return active ? active.id.replace('view-', '') : 'home';
}

function closePageGuide() {
  clearTimeout(pageGuideTimer);
  const card = document.getElementById('pageGuideToast');
  if (card) card.hidden = true;
}

function setPageGuideAutoOff(checked, opts = {}) {
  if (checked) {
    safeSetStorage(PAGE_GUIDE_AUTO_OFF_KEY, '1');
    safeSetStorage(TOUR_STORAGE_KEY, '1');
    closePageGuide();
    if (!opts.silent) showToast('ปิดคำแนะนำอัตโนมัติแล้ว ยังเปิดอ่านคู่มือจากมุมขวาบนได้');
  } else {
    safeRemoveStorage(PAGE_GUIDE_AUTO_OFF_KEY);
    safeRemoveStorage(TOUR_STORAGE_KEY);
    showPageGuide(getCurrentViewName());
  }
}

function showPageGuide(viewName) {
  const guide = JAIOON_PAGE_MANUAL.find(item => item.id === viewName);
  const card = document.getElementById('pageGuideToast');
  if (!guide || !card || safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) === '1' || safeGetStorage(TOUR_STORAGE_KEY) === '1') return closePageGuide();
  if (document.getElementById('cartoonTourModal')?.classList.contains('open')) return closePageGuide();
  clearTimeout(pageGuideTimer);
  pageGuideTimer = setTimeout(() => {
    if (safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) === '1' || safeGetStorage(TOUR_STORAGE_KEY) === '1' || document.getElementById('cartoonTourModal')?.classList.contains('open')) return;
    document.getElementById('pageGuideTitle').textContent = guide.title;
    document.getElementById('pageGuideDescription').textContent = guide.intro;
    document.getElementById('pageGuideSteps').innerHTML = guide.steps.map((step, index) => `<li><span>${index + 1}</span>${escapeHtml(step)}</li>`).join('');
    document.getElementById('pageGuideMute').checked = false;
    card.hidden = false;
  }, 420);
}

function renderHelpManual(selectedId) {
  const selected = JAIOON_PAGE_MANUAL.find(item => item.id === selectedId) || JAIOON_PAGE_MANUAL[0];
  helpManualCurrentPage = selected.id;
  const nav = document.getElementById('helpManualNav');
  const body = document.getElementById('helpManualBody');
  if (!nav || !body) return;
  nav.innerHTML = JAIOON_PAGE_MANUAL.map(item => `<button type="button" class="help-manual-link ${item.id === selected.id ? 'active' : ''}" onclick="renderHelpManual('${item.id}')"><span>${item.icon}</span>${escapeHtml(item.label)}</button>`).join('');
  body.innerHTML = `<div class="help-manual-kicker">คู่มือการใช้งานใจอุ่น</div><h2>${selected.icon} ${escapeHtml(selected.title)}</h2><p class="help-manual-intro">${escapeHtml(selected.intro)}</p><ol>${selected.steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol><p class="help-manual-footnote">คำแนะนำนี้เป็นคู่มือการใช้เว็บไซต์ ไม่ใช่คำแนะนำทางการแพทย์หรือบริการฉุกเฉิน</p>`;
}

function openHelpManual() {
  renderHelpManual(getCurrentViewName());
  const mute = document.getElementById('helpManualAutoOff');
  if (mute) mute.checked = safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) === '1';
  closePageGuide();
  openModal('helpManualModal');
}

function showWelcomeTourForGuest() {
  if (welcomeTourOpenedThisSession) return;
  if (currentUser) { safeSetStorage(TOUR_SEEN_KEY, '1'); return; }
  if (safeGetStorage(TOUR_SEEN_KEY) === '1' || safeGetStorage(TOUR_STORAGE_KEY) === '1' || safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) === '1') { safeSetStorage(TOUR_SEEN_KEY, '1'); return; }
  welcomeTourOpenedThisSession = true;
  safeSetStorage(TOUR_SEEN_KEY, '1');
  setTimeout(() => { if (!currentUser) openCartoonTour(0); }, 520);
}


function buildTourCloudChar(x, y, scale = 1, expr = 'happy', prop = '') {
  const ink = '#5B3E4B';
  let eyes = `<path d="M-16,-2 Q-11,-9 -6,-2 M6,-2 Q11,-9 16,-2" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  let mouth = `<path d="M-5,6 Q0,12 5,6" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
  if (expr === 'sparkle') {
    eyes = `<circle cx="-11" cy="-2" r="4" fill="${ink}"/><circle cx="-12.5" cy="-3.5" r="1.4" fill="#FFF"/><circle cx="11" cy="-2" r="4" fill="${ink}"/><circle cx="9.5" cy="-3.5" r="1.4" fill="#FFF"/>`;
    mouth = `<path d="M-5,5 Q0,11 5,5" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
  } else if (expr === 'cozy') {
    eyes = `<path d="M-15,0 Q-11,4 -7,0 M7,0 Q11,4 15,0" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`;
    mouth = `<path d="M-4,7 Q0,11 4,7" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  return `
    <g transform="translate(${x},${y}) scale(${scale})">
      <ellipse cx="0" cy="40" rx="38" ry="7" fill="rgba(110,71,87,0.12)"/>
      <g class="ct-float">
        <!-- Fluffy cartoon cloud body -->
        <path d="M-36,24 C-49,24 -56,14 -56,3 C-56,-9 -47,-18 -35,-19 C-32,-35 -18,-45 -2,-45 C13,-45 25,-36 30,-23 C33,-24 36,-24 39,-24 C52,-24 60,-13 60,0 C60,14 49,24 35,24 Z"
              fill="#FFFDF9" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
        <!-- Tiny waving cartoon arms -->
        <path class="ct-wave" d="M-46,4 Q-62,-6 -58,-18" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M46,6 Q59,12 56,22" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
        <!-- Cute rosy cheeks -->
        <ellipse cx="-21" cy="6" rx="7.5" ry="4.5" fill="#F8A4BE" opacity="0.72"/>
        <ellipse cx="21" cy="6" rx="7.5" ry="4.5" fill="#F8A4BE" opacity="0.72"/>
        ${eyes}
        ${mouth}
        <!-- Sprout on head -->
        <path d="M-2,-45 Q-2,-59 -13,-61 Q-14,-50 -2,-48 Z" fill="#82C6A1" stroke="${ink}" stroke-width="2"/>
        <path d="M-2,-45 Q1,-60 12,-59 Q12,-49 -2,-48 Z" fill="#A2DAB9" stroke="${ink}" stroke-width="2"/>
        ${prop}
      </g>
    </g>`;
}

const CARTOON_TOUR_SLIDES = [
  {
    chapter: 'ตอนที่ 1 / 6 • ยินดีต้อนรับ',
    speaker: 'น้องเมฆปุยทักทาย!',
    title: 'หวัดดี! ยินดีต้อนรับสู่ "ใจอุ่น" พื้นที่พักใจของเธอนะ',
    desc: 'ที่นี่คือสมุดไดอารี่ส่วนตัวสำหรับวัยเรียน ไม่ว่าจะเหนื่อยเรื่องเรียน เรื่องเพื่อน หรือแค่อยากหาที่พักใจ เดี๋ยวเมฆปุยพาเดินดูทีละมุมว่าไปตรงไหนได้บ้าง!',
    tips: ['เป็นความลับส่วนตัว', 'เปลี่ยนธีม ขาว/อบอุ่น/มืด ได้', 'ไม่ต้องล็อกอินก็เล่นได้เลย'],
    where: 'เริ่มต้นง่ายๆ แค่กด "ถัดไป" ให้เมฆปุยพาชมให้ครบ 6 มุม',
    targetView: 'home',
    spotSelectors: ['#mascotContainer'],
    avoidSelectors: ['.hero-card', '.topbar'],
    preferCorner: 'bottom-left',
    spotLabel: 'แตะน้องเมฆปุยตรงนี้ทักทายได้!',
    jumpLabel: 'อยู่หน้าหลักเลย',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <!-- Pastel rainbow arch -->
        <path d="M75,205 A195,180 0 0,1 465,205" fill="none" stroke="#FBC5D8" stroke-width="18" stroke-linecap="round" opacity="0.65"/>
        <path d="M96,205 A174,158 0 0,1 444,205" fill="none" stroke="#FFE2A4" stroke-width="16" stroke-linecap="round" opacity="0.7"/>
        <path d="M116,205 A154,138 0 0,1 424,205" fill="none" stroke="#BCEAD5" stroke-width="15" stroke-linecap="round" opacity="0.7"/>
        <!-- Soft floating hills -->
        <path d="M0,188 Q140,148 270,174 T540,168 L540,220 L0,220 Z" fill="#FFE7F0" opacity="0.85"/>
        <!-- Twinkling stars & mini hearts -->
        <path class="ct-twinkle" d="M88,48 L92,58 L102,62 L92,66 L88,76 L84,66 L74,62 L84,58 Z" fill="#FFD166" stroke="#C98A2C" stroke-width="1.5"/>
        <path class="ct-twinkle" style="animation-delay:-1s" d="M448,46 L451,54 L459,57 L451,60 L448,68 L445,60 L437,57 L445,54 Z" fill="#FF9EBF" stroke="#C75882" stroke-width="1.4"/>
        <path class="ct-float-slow" d="M142,102 C142,95 152,92 156,99 C160,92 170,95 170,102 C170,111 156,119 156,119 C156,119 142,111 142,102 Z" fill="#FF9FC0" stroke="#6E4757" stroke-width="2"/>
        <!-- Cute Heart Diary Prop -->
        <g class="ct-bob" transform="translate(362,118) rotate(8)">
          <rect x="0" y="0" width="66" height="58" rx="12" fill="#FFF7D6" stroke="#5B3E4B" stroke-width="2.8"/>
          <rect x="0" y="0" width="13" height="58" rx="6" fill="#F29BB8" stroke="#5B3E4B" stroke-width="2.4"/>
          <path d="M39,24 C39,19 46,17 49,22 C52,17 59,19 59,24 C59,31 49,37 49,37 C49,37 39,31 39,24 Z" transform="translate(-10,4)" fill="#F07AA8" stroke="#5B3E4B" stroke-width="1.8"/>
          <line x1="22" y1="45" x2="54" y2="45" stroke="#D1A6B8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <!-- Speech tag "HELLO!" -->
        <g class="ct-float-slow" transform="translate(106,128) rotate(-7)">
          <rect x="0" y="0" width="84" height="32" rx="16" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.4"/>
          <text x="42" y="21" text-anchor="middle" font-family="Mali, sans-serif" font-size="13" font-weight="700" fill="#C94F83">สวัสดีน้า!</text>
        </g>
        ${buildTourCloudChar(270, 126, 1.12, 'happy')}
      </svg>`
  },
  {
    chapter: 'ตอนที่ 2 / 6 • เมนู "หน้าหลัก"',
    speaker: 'มุมที่ 1: หน้าหลัก',
    title: 'เช็กสภาพอากาศในใจ แล้วสุ่มการ์ดกำลังใจ',
    desc: 'เข้าเว็บมาทุกวัน ลองเลือกสภาพอากาศที่ตรงกับใจตอนนี้ (ฟ้าใสถึงฝนตก) จดโน้ตสั้นๆ หรือแตะ "การ์ดสุ่มกำลังใจ" เพื่อรับข้อความฮีลใจประจำวันได้เลย',
    tips: ['เช็กอินอากาศในใจ 5 ระดับ', 'จดโน้ตสั้นๆ ประจำวัน', 'แตะการ์ดสุ่มข้อความฮีลใจ'],
    where: 'อยู่ที่เมนู "หน้าหลัก" (แท็บแรกสุด)',
    targetView: 'home',
    spotSelectors: ['[data-section-id="mood"]'],
    avoidSelectors: ['[data-section-id="mood"]', '.topbar'],
    preferCorner: 'bottom-right',
    spotLabel: 'เลือกอากาศในใจตรงนี้ทุกวันเลย!',
    jumpLabel: 'ลองเช็กอินหน้าหลัก →',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,188 Q160,158 320,180 T540,172 L540,220 L0,220 Z" fill="#FFF0D8"/>
        <!-- Weather stickers row floating in comic -->
        <g class="ct-float" transform="translate(88,68)">
          <circle cx="0" cy="0" r="24" fill="#FFE07D" stroke="#5B3E4B" stroke-width="2.6"/>
          <g stroke="#E5A232" stroke-width="3" stroke-linecap="round"><path d="M0,-34 V-28 M0,28 V34 M-34,0 H-28 M28,0 H34 M-23,-23 L-19,-19 M19,19 L23,23 M23,-23 L19,-19 M-19,19 L-23,23"/></g>
          <path d="M-8,-2 Q-5,-6 -2,-2 M2,-2 Q5,-6 8,-2 M-4,5 Q0,9 4,5" fill="none" stroke="#5B3E4B" stroke-width="2" stroke-linecap="round"/>
        </g>
        <g class="ct-float-slow" transform="translate(168,128)">
          <path d="M-24,10 C-33,10 -37,3 -37,-4 C-37,-11 -31,-16 -24,-16 C-21,-26 -11,-31 -1,-31 C10,-31 19,-24 21,-15 C28,-14 33,-9 33,-2 C33,5 28,10 20,10 Z" fill="#DCEBFB" stroke="#5B3E4B" stroke-width="2.5"/>
          <path d="M-12,18 L-15,28 M0,19 L-3,29 M12,18 L9,28" stroke="#62B2E8" stroke-width="3.4" stroke-linecap="round"/>
          <circle cx="-8" cy="-4" r="2.2" fill="#5B3E4B"/><circle cx="8" cy="-4" r="2.2" fill="#5B3E4B"/>
          <path d="M-4,3 Q0,0 4,3" fill="none" stroke="#5B3E4B" stroke-width="1.8" stroke-linecap="round"/>
        </g>
        <!-- Flip encouragement card -->
        <g class="ct-bob" transform="translate(362,64) rotate(7)">
          <rect x="0" y="0" width="96" height="68" rx="14" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.6"/>
          <rect x="6" y="6" width="84" height="56" rx="10" fill="#FFE7F0" stroke="#E879A5" stroke-width="1.6" stroke-dasharray="4 3"/>
          <path d="M48,25 C48,20 55,18 58,23 C61,18 68,20 68,25 C68,32 58,38 58,38 C58,38 48,32 48,25 Z" transform="translate(-10,2)" fill="#E879A5" stroke="#5B3E4B" stroke-width="1.8"/>
          <text x="48" y="54" text-anchor="middle" font-family="Mali, sans-serif" font-size="10.5" font-weight="700" fill="#7D3B58">เก่งมากนะ!</text>
        </g>
        <!-- Music notes -->
        <text class="ct-twinkle" x="348" y="168" font-size="22" font-weight="700" fill="#E879A5">♪</text>
        <text class="ct-twinkle" style="animation-delay:-0.9s" x="448" y="156" font-size="18" font-weight="700" fill="#F2A17E">♫</text>
        ${buildTourCloudChar(280, 128, 1.0, 'cozy', '<g transform="translate(32,2)"><rect x="0" y="0" width="22" height="19" rx="5" fill="#F2A17E" stroke="#5B3E4B" stroke-width="2"/><path d="M22,4 C28,4 28,13 22,13" fill="none" stroke="#5B3E4B" stroke-width="2"/><path d="M6,-5 Q8,-10 6,-14 M14,-5 Q16,-10 14,-14" fill="none" stroke="#C59885" stroke-width="1.8" stroke-linecap="round"/></g>')}
      </svg>`
  },
  {
    chapter: 'ตอนที่ 3 / 6 • เมนู "ล่องเรือประเมิน"',
    speaker: 'มุมที่ 2: ล่องเรือประเมิน',
    title: 'ตั้งชื่อเรือคู่ใจ แล้วออกล่องเรือสำรวจหัวใจตัวเอง',
    desc: 'เลือกหมวดที่อยากเช็ก (หรือแบบรวม 35 ข้อ) เลือกทรงเรือและสีที่ชอบ ตอบคำถามสบายๆ ระหว่างเรือแล่นไปหาประภาคาร ตอนถึงฝั่งจะสรุปว่าเธอเป็นคนสไตล์ไหน พร้อมวิธีดูแลใจ!',
    tips: ['เลือกเรือได้ 4 แบบ + 5 สี', 'ตั้งชื่อเรือสลักบนลำเรือ', 'สรุปตัวตน + กราฟสุขภาพใจ'],
    where: 'กดไปที่เมนู "ล่องเรือประเมิน" ด้านบน',
    targetView: 'assess',
    spotSelectors: ['#view-assess .featured-test-card'],
    avoidSelectors: ['#view-assess .featured-test-card', '.topbar'],
    preferCorner: 'bottom-right',
    spotLabel: 'กดปุ่มนี้ลงเรือสำรวจใจ 35 ข้อ!',
    jumpLabel: 'ไปท่าเรือสำรวจใจ →',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <!-- Sunset pastel sky & ocean -->
        <rect width="540" height="145" fill="url(#tourSkySea)"/>
        <defs>
          <linearGradient id="tourSkySea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#D7ECFA"/><stop offset="100%" stop-color="#FFEAD8"/></linearGradient>
        </defs>
        <circle cx="430" cy="54" r="24" fill="#FFE699" opacity="0.85"/>
        <!-- Cute Lighthouse island -->
        <g transform="translate(410,94)">
          <path d="M0,52 Q42,24 98,34 L125,52 Z" fill="#92C2A8" stroke="#5B3E4B" stroke-width="2.2"/>
          <path d="M46,36 L50,0 L62,0 L66,36 Z" fill="#FFFDF8" stroke="#5B3E4B" stroke-width="2.2"/>
          <line x1="48" y1="18" x2="64" y2="18" stroke="#E879A5" stroke-width="5"/>
          <rect x="49" y="-10" width="14" height="10" rx="2" fill="#FFE584" stroke="#5B3E4B" stroke-width="2"/>
          <polygon points="46,-10 56,-20 66,-10" fill="#E879A5" stroke="#5B3E4B" stroke-width="2"/>
        </g>
        <!-- Water -->
        <rect y="142" width="540" height="78" fill="#7FBAD4"/>
        <path d="M20,164 Q80,158 140,164 T260,164 T380,164 T500,164" fill="none" stroke="#FFF" stroke-width="2.2" opacity="0.45"/>
        <path d="M50,192 Q120,186 190,192 T330,192 T470,192" fill="none" stroke="#FFF" stroke-width="2" opacity="0.35"/>
        <!-- Cartoon Cloud Captain in a Wooden Boat -->
        <g class="ct-bob" transform="translate(210,126)">
          <!-- Cloud passenger -->
          <g transform="translate(-8,-26) scale(0.68)">
            <path d="M-36,24 C-49,24 -56,14 -56,3 C-56,-9 -47,-18 -35,-19 C-32,-35 -18,-45 -2,-45 C13,-45 25,-36 30,-23 C33,-24 36,-24 39,-24 C52,-24 60,-13 60,0 C60,14 49,24 35,24 Z" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="3.5"/>
            <path d="M-15,-2 Q-10,-8 -5,-2 M5,-2 Q10,-8 15,-2 M-4,6 Q0,11 4,6" fill="none" stroke="#5B3E4B" stroke-width="3" stroke-linecap="round"/>
            <ellipse cx="-21" cy="6" rx="7" ry="4" fill="#F8A4BE" opacity="0.75"/><ellipse cx="21" cy="6" rx="7" ry="4" fill="#F8A4BE" opacity="0.75"/>
            <!-- Tiny sailor hat -->
            <path d="M-24,-42 Q0,-64 24,-42 Z" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="3"/>
            <rect x="-26" y="-45" width="52" height="8" rx="4" fill="#5D92C4" stroke="#5B3E4B" stroke-width="2.5"/>
          </g>
          <!-- Boat hull -->
          <path d="M-86,2 Q0,16 90,0 L72,34 Q0,48 -68,34 Z" fill="#D4956A" stroke="#5B3E4B" stroke-width="3" stroke-linejoin="round"/>
          <path d="M-86,2 Q0,16 90,0" fill="none" stroke="#F4CFA4" stroke-width="4" stroke-linecap="round"/>
          <rect x="-26" y="13" width="52" height="16" rx="8" fill="#FFFDF8" stroke="#5B3E4B" stroke-width="1.8"/>
          <text x="0" y="24" text-anchor="middle" font-family="Mali, sans-serif" font-size="9.5" font-weight="700" fill="#5B3E4B">เรือใจอุ่น</text>
          <!-- Warm bow lantern -->
          <path d="M74,2 Q86,-28 96,-22" fill="none" stroke="#5B3E4B" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="96" cy="-12" r="14" fill="#FFE68C" opacity="0.45"/>
          <rect x="90" y="-19" width="12" height="14" rx="4" fill="#FFF3C4" stroke="#5B3E4B" stroke-width="2"/>
        </g>
      </svg>`
  },
  {
    chapter: 'ตอนที่ 4 / 6 • เมนู "ขวดระบายใจ"',
    speaker: 'มุมที่ 3: ขวดโหลลูกแก้วแรงโน้มถ่วง',
    title: 'ระบายความในใจเป็นลูกแก้วสี หย่อนลงขวดแก้ว 10 แบบ!',
    desc: 'พิมพ์เรื่องที่อัดอั้นหรือเรื่องดีๆ เลือกสีความรู้สึก แล้วกดหย่อนลงขวดแก้วใส ลูกแก้วจะกลิ้งตกลงตามแรงโน้มถ่วง! เปลี่ยนทรงขวดได้ถึง 10 แบบ (มีขวดหัวใจ หูแมว ดาว เสี้ยวจันทร์ด้วยนะ) แตะลูกแก้วเพื่ออ่านซ้ำหรือเขย่าขวดเล่นได้เลย',
    tips: ['ขวดแก้วใส 10 ทรง + 4 สีแก้ว', 'ลูกแก้วกลิ้งตามแรงโน้มถ่วง', 'ลากคนหรือเขย่าขวดได้!'],
    where: 'กดไปที่เมนู "ขวดระบายใจ" ด้านบน',
    targetView: 'jar',
    spotSelectors: ['#jarStage'],
    avoidSelectors: ['#jarStage', '#jarStylePicker', '#jarNoteInput', '.topbar'],
    preferCorner: 'bottom-right',
    spotLabel: 'ขวดแก้วใส 10 แบบ & ลูกแก้วแรงโน้มถ่วง!',
    jumpLabel: 'ไปลองหย่อนลูกแก้ว →',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,188 Q180,164 360,182 T540,174 L540,220 L0,220 Z" fill="#FDECF4"/>
        <!-- Crystal Jar with bouncing glass marbles -->
        <g transform="translate(358,116)">
          <ellipse cx="0" cy="76" rx="54" ry="9" fill="rgba(110,71,87,0.16)"/>
          <!-- Popped cork -->
          <g class="ct-bob" transform="translate(18,-78) rotate(14)">
            <rect x="-22" y="-12" width="44" height="20" rx="6" fill="#DDA776" stroke="#5B3E4B" stroke-width="2.4"/>
          </g>
          <!-- Dropping marble -->
          <circle class="ct-drop" cx="0" cy="-42" r="11" fill="#F6B8C2" stroke="#5B3E4B" stroke-width="2"/>
          <!-- Clear Jar Body -->
          <path d="M-24,-52 L24,-52 L24,-34 C52,-26 60,-6 60,22 C60,56 40,74 0,74 C-40,74 -60,56 -60,22 C-60,-6 -52,-26 -24,-34 Z"
                fill="rgba(255,255,255,0.62)" stroke="#5B3E4B" stroke-width="2.8" stroke-linejoin="round"/>
          <!-- Colorful glowing marbles stacked at bottom -->
          <circle cx="-26" cy="52" r="14" fill="#9CCEF5" stroke="#5B3E4B" stroke-width="2"/>
          <circle cx="0" cy="54" r="14" fill="#FBE08C" stroke="#5B3E4B" stroke-width="2"/>
          <circle cx="26" cy="52" r="14" fill="#D4BEF7" stroke="#5B3E4B" stroke-width="2"/>
          <circle cx="-14" cy="30" r="13.5" fill="#F9B5C9" stroke="#5B3E4B" stroke-width="2"/>
          <circle cx="15" cy="30" r="13.5" fill="#F9C7AE" stroke="#5B3E4B" stroke-width="2"/>
          <circle cx="1" cy="8" r="12.5" fill="#A6DFC5" stroke="#5B3E4B" stroke-width="2"/>
          <!-- Glass highlights -->
          <path d="M-44,-10 C-48,14 -46,38 -38,52" fill="none" stroke="#FFF" stroke-width="5.5" stroke-linecap="round" opacity="0.88"/>
          <rect x="-30" y="-56" width="60" height="9" rx="4.5" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.2"/>
          <!-- Cute bow -->
          <path d="M-24,-36 Q0,-30 24,-36" fill="none" stroke="#E879A5" stroke-width="4" stroke-linecap="round"/>
        </g>
        <!-- Mini heart bottle silhouette beside -->
        <g class="ct-float-slow" transform="translate(462,138) scale(0.45)">
          <path d="M-20,-48 L20,-48 L20,-24 C45,-40 85,-14 82,26 C79,66 38,104 0,126 C-38,104 -79,66 -82,26 C-85,-14 -45,-40 -20,-24 Z" fill="rgba(255,224,238,0.72)" stroke="#C95E8B" stroke-width="5"/>
        </g>
        ${buildTourCloudChar(162, 124, 1.05, 'sparkle', '<circle cx="48" cy="-4" r="12" fill="#A8D8FA" stroke="#5B3E4B" stroke-width="2.2"/><circle cx="44" cy="-8" r="3" fill="#FFF"/>')}
      </svg>`
  },
  {
    chapter: 'ตอนที่ 5 / 6 • เมนู "พักใจ & เกม"',
    speaker: 'มุมที่ 4: มุมเกมคลายเครียด',
    title: 'พักสมองกับ 4 กิจกรรมเบาๆ',
    desc: 'ถ้าอยากพักจากเรื่องเรียน แวะมาเล่นเกมบีบฟองสบู่ ปล่อยโคมลอย จับคู่ภาพเมฆฝนและคำปลอบใจ หรือเข้าไปวาดภาพในสตูดิโอที่มีเครื่องมือและแกลเลอรีเก็บผลงานได้',
    tips: ['บีบฟองสบู่และปล่อยโคมลอย', 'จับคู่ภาพเมฆฝน 100 เลเวล', 'วาดรูปและบันทึกผลงานย้อนหลัง'],
    where: 'กดไปที่เมนู "พักใจ & เกม" ด้านบน',
    targetView: 'games',
    spotSelectors: ['#gameLobbyGrid .game-lobby-card:nth-child(1)', '#gameLobbyGrid .game-lobby-card:nth-child(2)', '#gameLobbyGrid .game-lobby-card:nth-child(3)', '#gameLobbyGrid .game-lobby-card:nth-child(4)'],
    avoidSelectors: ['#gameLobbyGrid .game-lobby-card:nth-child(1)', '#gameLobbyGrid .game-lobby-card:nth-child(2)', '#gameLobbyGrid .game-lobby-card:nth-child(3)', '#gameLobbyGrid .game-lobby-card:nth-child(4)', '.topbar'],
    preferCorner: 'bottom-right',
    spotLabel: 'เลือกกดเข้าเล่นทีละเกมตรงนี้ได้เลย!',
    jumpLabel: 'ไปเล่นเกมพักใจ →',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,190 Q170,162 340,184 T540,174 L540,220 L0,220 Z" fill="#EFEAFF"/>
        <!-- Floating water-drop bubbles -->
        <g class="ct-float" transform="translate(92,82)">
          <circle cx="0" cy="0" r="24" fill="rgba(166,222,250,0.55)" stroke="#53A4D6" stroke-width="2.6"/>
          <ellipse cx="-8" cy="-8" rx="6" ry="3.5" transform="rotate(-30 -8 -8)" fill="#FFF"/>
        </g>
        <g class="ct-float-slow" transform="translate(148,54)">
          <circle cx="0" cy="0" r="14" fill="rgba(255,214,138,0.65)" stroke="#E5A232" stroke-width="2.2"/>
          <circle cx="-4" cy="-4" r="3" fill="#FFF"/>
        </g>
        <!-- Floating warm lantern -->
        <g class="ct-float-slow" transform="translate(442,76)">
          <circle cx="0" cy="0" r="32" fill="#FFE694" opacity="0.35"/>
          <rect x="-15" y="-20" width="30" height="38" rx="9" fill="#FFCA7A" stroke="#5B3E4B" stroke-width="2.5"/>
          <circle cx="0" cy="8" r="5" fill="#FFF7D6"/>
          <line x1="-15" y1="-8" x2="15" y2="-8" stroke="#E69A42" stroke-width="1.5"/>
        </g>
        <!-- Cute Memory Card Pair (Raincloud + Thunder) -->
        <g class="ct-bob" transform="translate(324,96) rotate(-7)">
          <rect x="0" y="0" width="58" height="66" rx="14" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.6"/>
          <polygon points="31,32 23,45 29,45 25,57 38,41 32,41 36,32" fill="#FDE047" stroke="#C98A16" stroke-width="1.6"/>
          <path d="M16,36 C10,36 7,31 7,26 C7,21 11,17 16,17 C18,11 24,8 31,8 C38,8 44,12 45,18 C50,19 53,23 53,27 C53,32 49,36 44,36 Z" fill="#F5F3FF" stroke="#5B3E4B" stroke-width="2"/>
          <path d="M23,24 Q25,21 27,24 M33,24 Q35,21 37,24 M28,29 Q30,32 32,29" fill="none" stroke="#5B3E4B" stroke-width="1.6" stroke-linecap="round"/>
        </g>
        <g class="ct-bob" style="animation-delay:-1s" transform="translate(390,114) rotate(8)">
          <rect x="0" y="0" width="58" height="66" rx="14" fill="#FFE6F0" stroke="#5B3E4B" stroke-width="2.6"/>
          <text x="29" y="31" text-anchor="middle" font-family="Mali, sans-serif" font-size="11" font-weight="700" fill="#A93F70">♡</text>
          <text x="29" y="48" text-anchor="middle" font-family="Mali, sans-serif" font-size="10.5" font-weight="700" fill="#5B3E4B">กอดๆ นะ</text>
        </g>
        ${buildTourCloudChar(210, 128, 1.04, 'happy')}
      </svg>`
  },
  {
    chapter: 'ตอนที่ 6 / 6 • เพื่อน AI & เส้นทางใจ',
    speaker: 'มุมที่ 5: เพื่อนคุย & บันทึกการเติบโต',
    title: 'มีเพื่อน AI คอยรับฟัง บทความดีๆ และกราฟเส้นทางใจของเธอ',
    desc: 'อยากระบายเมื่อไหร่ทัก "เพื่อน AI" ได้เลย เลือกหัวข้อที่กำลังเจออยู่ได้ มีคลัง "บทความ" อ่านง่าย และหน้า "เส้นทางใจ" ที่รวบรวมกราฟอารมณ์กับผลล่องเรือไว้ให้ดูพัฒนาการของตัวเองด้วยนะ',
    tips: ['เพื่อน AI รับฟังไม่ตัดสิน', 'คลังบทความดูแลใจวัยเรียน', 'กราฟเส้นทางใจย้อนหลัง'],
    where: 'พร้อมแล้ว! กดปุ่มชมพูเพื่อเริ่มใช้งาน "ใจอุ่น" ได้เลย',
    targetView: 'ai',
    spotSelectors: ['#aiTopicList'],
    avoidSelectors: ['#aiTopicList', '#chatInput', '.topbar'],
    preferCorner: 'bottom-right',
    spotLabel: 'เลือกหัวข้อแล้วคุยกับเพื่อน AI ตรงนี้!',
    jumpLabel: 'ไปคุยกับเพื่อน AI →',
    svg: () => `
      <svg viewBox="0 0 540 220" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,188 Q165,160 330,184 T540,170 L540,220 L0,220 Z" fill="#E9F7F1"/>
        <!-- Cute little AI Robot Friend -->
        <g class="ct-bob" transform="translate(358,124)">
          <ellipse cx="0" cy="44" rx="34" ry="7" fill="rgba(91,62,75,0.14)"/>
          <line x1="0" y1="-44" x2="0" y2="-30" stroke="#5B3E4B" stroke-width="3" stroke-linecap="round"/>
          <circle cx="0" cy="-47" r="6" fill="#FFE07D" stroke="#5B3E4B" stroke-width="2.4"/>
          <rect x="-34" y="-30" width="68" height="58" rx="18" fill="#DDF5EB" stroke="#5B3E4B" stroke-width="3"/>
          <rect x="-24" y="-18" width="48" height="30" rx="11" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.2"/>
          <path d="M-13,-4 Q-9,-9 -5,-4 M5,-4 Q9,-9 13,-4" fill="none" stroke="#5B3E4B" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M-5,4 Q0,9 5,4" fill="none" stroke="#E879A5" stroke-width="2.4" stroke-linecap="round"/>
          <ellipse cx="-16" cy="2" rx="4" ry="2.4" fill="#F8A4BE" opacity="0.8"/>
          <ellipse cx="16" cy="2" rx="4" ry="2.4" fill="#F8A4BE" opacity="0.8"/>
          <!-- Robot holding tiny heart -->
          <path d="M-14,34 C-14,30 -8,28 -6,32 C-4,28 2,30 2,34 C2,40 -6,45 -6,45 C-6,45 -14,40 -14,34 Z" transform="translate(6,-4)" fill="#F07AA8" stroke="#5B3E4B" stroke-width="1.8"/>
        </g>
        <!-- Floating Heart Chat Bubble between Cloud & AI -->
        <g class="ct-float" transform="translate(242,46)">
          <rect x="0" y="0" width="64" height="34" rx="17" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.4"/>
          <path d="M22,34 L16,44 L30,34" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.4" stroke-linejoin="round"/>
          <text x="32" y="22" text-anchor="middle" font-family="Mali, sans-serif" font-size="11.5" font-weight="700" fill="#E879A5">สู้ๆ นะ ♡</text>
        </g>
        <!-- Mini Journey Mood Chart Card -->
        <g class="ct-float-slow" transform="translate(56,64) rotate(-6)">
          <rect x="0" y="0" width="78" height="58" rx="12" fill="#FFFDF9" stroke="#5B3E4B" stroke-width="2.4"/>
          <polyline points="12,44 28,34 44,38 64,18" fill="none" stroke="#E879A5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="12" cy="44" r="3.5" fill="#F2A17E"/><circle cx="28" cy="34" r="3.5" fill="#FFE07D"/><circle cx="44" cy="38" r="3.5" fill="#A6DCFA"/><circle cx="64" cy="18" r="4" fill="#E879A5"/>
        </g>
        ${buildTourCloudChar(186, 128, 1.05, 'happy')}
      </svg>`
  }
];

let tourPrevViewName = 'home';
let tourManualPos = null; // { left, top } when user drags or cycles corner manually
let tourCornerIdx = 0;
let tourRafPending = false;
let tourDragState = { active: false, dx: 0, dy: 0 };

function clearTourNavSpot() {
  document.querySelectorAll('.nav-btn.tour-spot, .mobile-nav button.tour-spot').forEach(el => {
    el.classList.remove('tour-spot');
  });
  const ring = document.getElementById('tourSpotlightRing');
  const tag = document.getElementById('tourSpotTag');
  if (ring) ring.classList.remove('active');
  if (tag) tag.classList.remove('active');
}

function getVisibleTourRect(selectors) {
  if (!Array.isArray(selectors) || !selectors.length) return null;
  const visibleRects = [];
  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        const st = window.getComputedStyle(el);
        if (st.display !== 'none' && st.visibility !== 'hidden') {
          visibleRects.push(r);
        }
      }
    });
  });
  if (!visibleRects.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  visibleRects.forEach(r => {
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  });
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function rectOverlapArea(a, b) {
  if (!a || !b) return 0;
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

function getSafeViewportBounds() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const topbar = document.querySelector('.topbar');
  const mobNav = document.getElementById('mobileNav');
  const topH = topbar ? topbar.getBoundingClientRect().bottom : 64;
  let botReserved = 14;
  if (mobNav && window.getComputedStyle(mobNav).display !== 'none') {
    botReserved = Math.max(76, vh - mobNav.getBoundingClientRect().top + 10);
  }
  return {
    minX: 12,
    maxX: vw - 12,
    minY: Math.max(12, topH + 10),
    maxY: vh - botReserved
  };
}

function placeFloatingTourCard(targetRect, slide) {
  const card = document.getElementById('cartoonTourModal');
  if (!card || !card.classList.contains('open')) return;

  const bounds = getSafeViewportBounds();
  const cw = card.offsetWidth || Math.min(348, window.innerWidth - 24);
  const ch = card.offsetHeight || 280;
  const clampX = (x) => Math.max(bounds.minX, Math.min(bounds.maxX - cw, x));
  const clampY = (y) => Math.max(bounds.minY, Math.min(bounds.maxY - ch, y));

  // Respect manual drag position if user moved the card on this step
  if (tourManualPos) {
    card.style.left = `${clampX(tourManualPos.left)}px`;
    card.style.top = `${clampY(tourManualPos.top)}px`;
    return;
  }

  // On compact mobile screens: dock cleanly at top or bottom away from targetRect
  if (window.innerWidth <= 640) {
    const cx = clampX((window.innerWidth - cw) / 2);
    const targetMidY = targetRect ? (targetRect.top + targetRect.bottom) / 2 : window.innerHeight * 0.4;
    const midScreen = (bounds.minY + bounds.maxY) / 2;
    const cy = targetMidY > midScreen ? bounds.minY : clampY(bounds.maxY - ch);
    card.style.left = `${cx}px`;
    card.style.top = `${cy}px`;
    return;
  }

  // Build avoid list so the floating guide NEVER covers the spotlighted target or key content!
  const avoidRects = [];
  (slide.avoidSelectors || []).forEach(sel => {
    const r = getVisibleTourRect([sel]);
    if (r) avoidRects.push(r);
  });

  const gap = 22;
  const candidates = [];
  const addCand = (name, x, y, bonus = 0) => {
    const lx = clampX(x);
    const ty = clampY(y);
    candidates.push({ name, left: lx, top: ty, right: lx + cw, bottom: ty + ch, bonus });
  };

  // Directional candidates directly adjacent to the spotlighted element (feels attached yet non-overlapping)
  if (targetRect) {
    addCand('right', targetRect.right + gap, targetRect.top, 200);
    addCand('left', targetRect.left - cw - gap, targetRect.top, 200);
    addCand('below-right', targetRect.right - cw, targetRect.bottom + gap + 34, 150);
    addCand('below-left', targetRect.left, targetRect.bottom + gap + 34, 150);
    addCand('above-right', targetRect.right - cw, targetRect.top - ch - gap - 34, 120);
    addCand('above-left', targetRect.left, targetRect.top - ch - gap - 34, 120);
  }

  // Always include the 4 safe viewport corners as fallback choices
  const pref = slide.preferCorner || 'bottom-right';
  addCand('bottom-right', bounds.maxX - cw, bounds.maxY - ch, pref === 'bottom-right' ? 400 : 80);
  addCand('bottom-left',  bounds.minX,      bounds.maxY - ch, pref === 'bottom-left'  ? 400 : 80);
  addCand('top-right',    bounds.maxX - cw, bounds.minY,      pref === 'top-right'    ? 400 : 60);
  addCand('top-left',     bounds.minX,      bounds.minY,      pref === 'top-left'     ? 400 : 60);

  let best = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    const targetOverlap = targetRect ? rectOverlapArea(c, {
      left: targetRect.left - 12, top: targetRect.top - 12,
      right: targetRect.right + 12, bottom: targetRect.bottom + 42
    }) : 0;
    let avoidOverlap = 0;
    for (const ar of avoidRects) avoidOverlap += rectOverlapArea(c, ar);
    // Heavy penalty for covering spotlight target, moderate for other key content
    const score = targetOverlap * 18 + avoidOverlap * 2.5 - c.bonus;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }

  card.style.left = `${Math.round(best.left)}px`;
  card.style.top = `${Math.round(best.top)}px`;
}

function positionTourSpotlight() {
  const modal = document.getElementById('cartoonTourModal');
  const ring = document.getElementById('tourSpotlightRing');
  const tag = document.getElementById('tourSpotTag');
  const arrow = document.getElementById('tourSpotArrow');
  const label = document.getElementById('tourSpotLabel');
  if (!modal || !modal.classList.contains('open') || !ring || !tag) return;

  const slide = CARTOON_TOUR_SLIDES[cartoonTourIdx];
  if (!slide) return;

  const rect = getVisibleTourRect(slide.spotSelectors);
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!rect) {
    ring.classList.remove('active');
    tag.classList.remove('active');
    placeFloatingTourCard(null, slide);
    return;
  }

  const padX = 8, padY = 8;
  const rLeft = Math.max(6, rect.left - padX);
  const rTop = Math.max(6, rect.top - padY);
  const rW = Math.min(vw - rLeft - 6, rect.width + padX * 2);
  const rH = Math.min(vh - rTop - 6, rect.height + padY * 2);
  const cx = rLeft + rW / 2;

  ring.style.left = `${rLeft}px`;
  ring.style.top = `${rTop}px`;
  ring.style.width = `${rW}px`;
  ring.style.height = `${rH}px`;
  ring.style.borderRadius = rH > 88 ? '24px' : '999px';
  ring.classList.add('active');

  if (label) label.textContent = slide.spotLabel || 'อยู่ตรงนี้เลย!';
  const spaceAbove = rTop - 72;
  const placeTagAbove = spaceAbove > 46 && (rTop + rH > vh - 110);

  tag.classList.remove('arrow-up', 'arrow-down');
  if (placeTagAbove) {
    tag.classList.add('arrow-down');
    if (arrow) arrow.textContent = '↓';
    tag.style.top = `${Math.max(12, rTop - 42)}px`;
  } else {
    tag.classList.add('arrow-up');
    if (arrow) arrow.textContent = '↑';
    tag.style.top = `${Math.min(vh - 48, rTop + rH + 12)}px`;
  }

  tag.classList.add('active');
  const tagHalf = Math.min(145, (tag.offsetWidth || 200) / 2);
  const safeCx = Math.max(tagHalf + 10, Math.min(vw - tagHalf - 10, cx));
  tag.style.left = `${safeCx}px`;

  placeFloatingTourCard({ left: rLeft, top: rTop, right: rLeft + rW, bottom: rTop + rH, width: rW, height: rH }, slide);
}

function scheduleTourReposition() {
  if (tourRafPending) return;
  tourRafPending = true;
  requestAnimationFrame(() => {
    tourRafPending = false;
    positionTourSpotlight();
  });
}

function scrollTourTargetIntoView(slide) {
  if (!slide || !Array.isArray(slide.spotSelectors)) return;
  for (const sel of slide.spotSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const topbarH = document.querySelector('.topbar')?.offsetHeight || 68;
        const targetTop = window.scrollY + r.top - topbarH - 28;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        return;
      }
    }
  }
}

function previewTourBackgroundView(viewName) {
  if (!viewName) return;
  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');
  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  if (viewName === 'jar') renderJar();
  if (viewName === 'games') {
    renderCustomGames();
    setTimeout(() => {
      if (activeGameTab === 'bubble') initBubbleGame();
      if (activeGameTab === 'lantern') initLanternCanvas();
    }, 50);
  }
}

function renderCartoonTourSlide() {
  const slide = CARTOON_TOUR_SLIDES[cartoonTourIdx];
  if (!slide) return;

  tourManualPos = null; // Auto-reposition cleanly to avoid the new step's target!

  const pill = document.getElementById('tourChapterPill');
  const speaker = document.getElementById('tourSpeakerTag');
  const title = document.getElementById('tourTitle');
  const desc = document.getElementById('tourDesc');
  const chips = document.getElementById('tourTipChips');
  const stage = document.getElementById('tourComicStage');
  const prevBtn = document.getElementById('tourPrevBtn');
  const nextBtn = document.getElementById('tourNextBtn');
  const dots = document.getElementById('tourDots');

  if (pill) pill.textContent = slide.chapter.replace('ตอนที่ ', '');
  if (speaker) speaker.textContent = slide.speaker;
  if (title) title.textContent = slide.title;
  if (desc) desc.textContent = slide.desc;
  if (chips) chips.innerHTML = slide.tips.map(t => `<span class="tour-tip-chip">✦ ${escapeHtml(t)}</span>`).join('');
  if (stage) {
    stage.innerHTML = slide.svg();
    stage.classList.remove('tour-stage-enter');
    void stage.offsetWidth;
    stage.classList.add('tour-stage-enter');
  }
  if (prevBtn) prevBtn.style.visibility = cartoonTourIdx === 0 ? 'hidden' : 'visible';
  if (nextBtn) {
    nextBtn.textContent = cartoonTourIdx === CARTOON_TOUR_SLIDES.length - 1 ? 'เริ่มใช้เลย ♡' : 'ถัดไป →';
  }
  if (dots) {
    dots.innerHTML = CARTOON_TOUR_SLIDES.map((_, i) =>
      `<button type="button" class="tour-dot ${i === cartoonTourIdx ? 'active' : ''}" aria-label="ตอนที่ ${i + 1}" onclick="goCartoonTourSlide(${i})"></button>`
    ).join('');
  }

  // Switch to the matching view so user sees the real page uncovered + highlight its nav button
  if (slide.targetView) previewTourBackgroundView(slide.targetView);
  document.querySelectorAll('.nav-btn.tour-spot, .mobile-nav button.tour-spot').forEach(el => el.classList.remove('tour-spot'));
  if (slide.targetView) {
    document.querySelectorAll(`[data-view="${slide.targetView}"]`).forEach(el => el.classList.add('tour-spot'));
  }

  // Smoothly scroll target into view & position ring + non-overlapping floating card
  scrollTourTargetIntoView(slide);
  requestAnimationFrame(() => positionTourSpotlight());
  setTimeout(positionTourSpotlight, 260);
  setTimeout(positionTourSpotlight, 520);
}

function cycleTourCorner() {
  const card = document.getElementById('cartoonTourModal');
  if (!card) return;
  const b = getSafeViewportBounds();
  const cw = card.offsetWidth || 348, ch = card.offsetHeight || 280;
  const corners = [
    { left: b.maxX - cw, top: b.maxY - ch },
    { left: b.minX,      top: b.maxY - ch },
    { left: b.minX,      top: b.minY },
    { left: b.maxX - cw, top: b.minY }
  ];
  tourCornerIdx = (tourCornerIdx + 1) % corners.length;
  tourManualPos = corners[tourCornerIdx];
  positionTourSpotlight();
  playTone(540, 0.06, 'sine', 0.035);
}

function initTourDrag() {
  const handle = document.getElementById('tourDragHandle');
  const card = document.getElementById('cartoonTourModal');
  if (!handle || !card || handle.dataset.dragBound) return;
  handle.dataset.dragBound = '1';

  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = card.getBoundingClientRect();
    tourDragState = { active: true, dx: e.clientX - r.left, dy: e.clientY - r.top };
    card.classList.add('dragging');
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!tourDragState.active) return;
    const b = getSafeViewportBounds();
    const cw = card.offsetWidth || 348, ch = card.offsetHeight || 280;
    const left = Math.max(b.minX, Math.min(b.maxX - cw, e.clientX - tourDragState.dx));
    const top = Math.max(b.minY, Math.min(b.maxY - ch, e.clientY - tourDragState.dy));
    tourManualPos = { left, top };
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  });
  const endDrag = () => {
    if (!tourDragState.active) return;
    tourDragState.active = false;
    card.classList.remove('dragging');
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
}

function openCartoonTour(startIdx = 0) {
  const activeSec = document.querySelector('.view-section.active');
  tourPrevViewName = activeSec ? activeSec.id.replace('view-', '') : 'home';
  cartoonTourIdx = Math.max(0, Math.min(CARTOON_TOUR_SLIDES.length - 1, startIdx));
  const modal = document.getElementById('cartoonTourModal');
  if (!modal) return;
  const chk = document.getElementById('tourDontShowChk');
  if (chk) chk.checked = !!safeGetStorage(TOUR_STORAGE_KEY);
  initTourDrag();
  modal.classList.add('open');
  renderCartoonTourSlide();
  playTone(587.33, 0.12, 'sine', 0.05);
}

function goCartoonTourSlide(idx) {
  cartoonTourIdx = Math.max(0, Math.min(CARTOON_TOUR_SLIDES.length - 1, idx));
  renderCartoonTourSlide();
  playTone(500 + cartoonTourIdx * 45, 0.09, 'sine', 0.045);
}

function stepCartoonTour(dir) {
  const next = cartoonTourIdx + dir;
  if (next < 0) return;
  if (next >= CARTOON_TOUR_SLIDES.length) {
    closeCartoonTour(true);
    return;
  }
  cartoonTourIdx = next;
  renderCartoonTourSlide();
  playTone(500 + cartoonTourIdx * 45, 0.09, 'sine', 0.045);
}

function closeCartoonTour(celebrate = false) {
  const modal = document.getElementById('cartoonTourModal');
  if (modal) modal.classList.remove('open');
  clearTourNavSpot();
  tourManualPos = null;

  const chk = document.getElementById('tourDontShowChk');
  safeSetStorage(TOUR_SEEN_KEY, '1');
  if (chk && chk.checked) {
    safeSetStorage(TOUR_STORAGE_KEY, '1');
    safeSetStorage(PAGE_GUIDE_AUTO_OFF_KEY, '1');
  } else {
    safeRemoveStorage(TOUR_STORAGE_KEY);
    safeRemoveStorage(PAGE_GUIDE_AUTO_OFF_KEY);
  }

  if (celebrate) {
    previewTourBackgroundView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    playTone(523.25, 0.11, 'sine', 0.05);
    setTimeout(() => playTone(659.25, 0.13, 'sine', 0.05), 85);
    setTimeout(() => playTone(783.99, 0.18, 'sine', 0.06), 175);
    showToast('ยินดีต้อนรับสู่ใจอุ่นนะ ค่อยๆ ใช้งานตามสบายได้เลย ♡');
  }
  if (safeGetStorage(PAGE_GUIDE_AUTO_OFF_KEY) !== '1') setTimeout(() => showPageGuide(getCurrentViewName()), 520);
}

document.addEventListener('keydown', (e) => {
  const modal = document.getElementById('cartoonTourModal');
  if (!modal || !modal.classList.contains('open')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); stepCartoonTour(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepCartoonTour(-1); }
  else if (e.key === 'Escape') { e.preventDefault(); closeCartoonTour(false); }
});
window.addEventListener('resize', () => {
  if (document.getElementById('cartoonTourModal')?.classList.contains('open')) scheduleTourReposition();
});
window.addEventListener('scroll', () => {
  if (document.getElementById('cartoonTourModal')?.classList.contains('open')) scheduleTourReposition();
}, { passive: true });

// =========================================================
// INITIALIZE APP (Apps Script & Browser Safe Boot)
// =========================================================
let _appInitialized = false;
function initJaiOonApp() {
  if (_appInitialized) return;
  _appInitialized = true;
  try {
    document.querySelectorAll('button:not([type])').forEach(button => {
      if (!button.closest('form')) button.type = 'button';
    });
    const sfxBtn = document.getElementById('sfxToggleBtn');
    if (sfxBtn) sfxBtn.innerText = sfxEnabled ? '🔔' : '🔕';
    setTheme(currentTheme);
    applySiteConfig();
    updateAuthButton();
    if (typeof applyUserPreferences === 'function') applyUserPreferences();
    renderAssessmentCatalog();
    renderJar();
    renderGameTabs();
    bindHorizontalScroller(document.getElementById('gameLobbyGrid'));
    bindHorizontalScroller(document.getElementById('gameTabsBar'));
    updateCatchBestUI();
    initMemoryGame();
    renderCustomGames();
    renderArticles();
    renderJourney();
    if (typeof renderStats === 'function') renderStats();
    renderSkyBackdrop();
    initBuiltInDoodleCanvas();
    const mascot = document.getElementById('mascotStage');
    mascot?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const r = mascot.getBoundingClientRect();
        pokeMascot({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
      }
    });

  } catch (err) {
    console.error('Jai-Oon init error:', err);
  }
}

initFirebaseV4();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initJaiOonApp);
} else {
  initJaiOonApp();
}

// =========================================================
// LONGITUDINAL MOOD STATISTICS & OFFICIAL CLINICAL PDF REPORT
// =========================================================
const STATS_LOCK_DAYS = 30;
const STATS_MAX_MONTHS = 12;
const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const THAI_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const STATS_MOOD_META = {
  5: { score: 5, label: 'สดใสมาก', emoji: '😄', color: '#2F8F63' },
  4: { score: 4, label: 'สบายใจ/โอเค', emoji: '🙂', color: '#3B7FB8' },
  3: { score: 3, label: 'เฉยๆ/ทรงตัว', emoji: '😐', color: '#B78329' },
  2: { score: 2, label: 'เหนื่อย/เศร้า', emoji: '😔', color: '#C86A42' },
  1: { score: 1, label: 'หนักมาก/ไม่ไหว', emoji: '😢', color: '#B8425E' }
};

let statsSelectedMood = null;
let statsSelectedTags = [];
let statsRangeMonths = 12;
let statsMonthFilter = 'all';
let statsSampleMode = false;
let statsSampleCache = null;
let statsLastReportRef = null;

function parseStatsDateKey(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)) {
    return entry.dateKey;
  }
  if (typeof entry.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
    return entry.date;
  }
  if (typeof entry.id === 'number' && entry.id > 1577836800000 && entry.id < 4102444800000) {
    return getBangkokDateKey(new Date(entry.id));
  }
  return null;
}

function getBangkokMidnightTs(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return NaN;
  return Date.parse(`${dateKey}T00:00:00+07:00`);
}

function formatThaiDateBE(dateOrTs, includeTime = false) {
  const d = typeof dateOrTs === 'number' ? new Date(dateOrTs) : (dateOrTs || new Date());
  if (Number.isNaN(d.getTime())) return '-';
  const key = getBangkokDateKey(d);
  const parts = key.split('-').map(Number);
  const base = `${parts[2]} ${THAI_MONTHS_SHORT[parts[1] - 1]} ${parts[0] + 543}`;
  if (!includeTime) return base;
  const timeStr = d.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
  return `${base} เวลา ${timeStr} น.`;
}

function formatThaiMonthBE(monthKey, full = false) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return '-';
  const parts = monthKey.split('-').map(Number);
  const names = full ? THAI_MONTHS_FULL : THAI_MONTHS_SHORT;
  const yr = full ? (parts[0] + 543) : String(parts[0] + 543).slice(-2);
  return `${names[parts[1] - 1]} ${yr}`;
}

function getStatsRecentMonthKeys(count) {
  const clamped = Math.max(1, Math.min(STATS_MAX_MONTHS, Number(count) || 12));
  const todayKey = getBangkokDateKey();
  const [y, m] = todayKey.split('-').map(Number);
  const keys = [];
  for (let i = clamped - 1; i >= 0; i--) {
    let year = y;
    let month = m - i;
    while (month <= 0) {
      month += 12;
      year -= 1;
    }
    keys.push(`${year}-${String(month).padStart(2, '0')}`);
  }
  return keys;
}

function normalizeMoodEntries(list) {
  return (Array.isArray(list) ? list : [])
    .map(m => {
      const dateKey = parseStatsDateKey(m);
      const ts = getBangkokMidnightTs(dateKey);
      const score = Math.max(1, Math.min(5, Math.round(Number(m.score) || 3)));
      const meta = STATS_MOOD_META[score] || STATS_MOOD_META[3];
      return {
        id: m.id || ts,
        dateKey,
        ts,
        monthKey: dateKey ? dateKey.slice(0, 7) : '',
        time: m.time || '',
        score,
        label: m.label || meta.label,
        emoji: m.emoji || meta.emoji,
        tags: Array.isArray(m.tags) ? m.tags.filter(t => typeof t === 'string' && t.trim()) : [],
        note: typeof m.note === 'string' ? m.note.trim() : ''
      };
    })
    .filter(m => m.dateKey && !Number.isNaN(m.ts))
    .sort((a, b) => (b.ts - a.ts) || (Number(b.id) - Number(a.id)));
}

function normalizeTestEntries(list) {
  return (Array.isArray(list) ? list : [])
    .map(t => {
      const dateKey = parseStatsDateKey(t);
      const ts = getBangkokMidnightTs(dateKey);
      const pct = Math.max(0, Math.min(100, Math.round(Number(t.pct) || 0)));
      return {
        id: t.id || ts,
        dateKey,
        ts,
        monthKey: dateKey ? dateKey.slice(0, 7) : '',
        date: t.date || (dateKey ? formatThaiDateBE(ts) : '-'),
        title: t.title || 'แบบสำรวจล่องเรือ 35 ข้อ',
        stage: t.stage || '',
        archetype: t.archetype || '',
        pct,
        totalScore: typeof t.totalScore === 'number' ? t.totalScore : null,
        maxScore: typeof t.maxScore === 'number' ? t.maxScore : null,
        domains: t.domains && typeof t.domains === 'object' ? t.domains : null
      };
    })
    .filter(t => t.dateKey && !Number.isNaN(t.ts))
    .sort((a, b) => (b.ts - a.ts) || (Number(b.id) - Number(a.id)));
}

function computeStatsLockStatus(rawData) {
  const moods = normalizeMoodEntries(rawData?.moods);
  const tests = normalizeTestEntries(rawData?.tests);
  const allTs = moods.map(m => m.ts).concat(tests.map(t => t.ts));
  const totalEntries = moods.length + tests.length;
  const todayTs = getBangkokMidnightTs(getBangkokDateKey());

  const lockDays = typeof getStatsLockDays === 'function' ? getStatsLockDays() : STATS_LOCK_DAYS;
  if (totalEntries === 0 || allTs.length === 0) {
    return {
      isUnlocked: false,
      spanDays: 0,
      daysRemaining: lockDays,
      firstDateKey: null,
      firstDateStr: 'ยังไม่เริ่มบันทึก',
      unlockDateStr: `ครบ ${lockDays} วันนับจากวันที่บันทึกครั้งแรก`,
      monthsSpan: 0,
      moodCount: 0,
      testCount: 0,
      totalEntries: 0
    };
  }

  const firstTs = Math.min(...allTs);
  const spanDays = Math.max(0, Math.floor((todayTs - firstTs) / 86400000));
  const isUnlocked = spanDays >= lockDays;
  const daysRemaining = Math.max(0, lockDays - spanDays);
  const unlockTs = firstTs + lockDays * 86400000;

  return {
    isUnlocked,
    spanDays,
    daysRemaining,
    firstDateKey: getBangkokDateKey(new Date(firstTs)),
    firstDateStr: formatThaiDateBE(firstTs),
    unlockDateStr: isUnlocked ? 'ปลดล็อกแล้ว' : formatThaiDateBE(unlockTs),
    monthsSpan: isUnlocked ? Math.min(STATS_MAX_MONTHS, Math.max(1, Math.floor(spanDays / 30))) : 0,
    moodCount: moods.length,
    testCount: tests.length,
    totalEntries
  };
}

function computeSymptomTrend(moods, tests) {
  const moodAsc = [...moods].sort((a, b) => (a.ts - b.ts) || (Number(a.id) - Number(b.id)));
  const testAsc = [...tests].sort((a, b) => (a.ts - b.ts) || (Number(a.id) - Number(b.id)));
  const totalCount = moodAsc.length + testAsc.length;

  if (totalCount < 2) {
    return {
      code: 'pending',
      badge: 'รอข้อมูลเพิ่มเติม',
      arrow: '•',
      title: 'รอข้อมูลอย่างน้อย 2 ครั้งเพื่อประเมินแนวโน้ม',
      detail: 'บันทึกอารมณ์เพิ่มอีกอย่างน้อย 1 ครั้ง ระบบจะเปรียบเทียบแนวโน้มอาการให้แบบเรียลไทม์',
      moodDelta: null,
      distressDelta: null,
      earlierAvgMood: moodAsc.length ? moodAsc[0].score : null,
      recentAvgMood: moodAsc.length ? moodAsc[0].score : null,
      earlierAvgPct: testAsc.length ? testAsc[0].pct : null,
      recentAvgPct: testAsc.length ? testAsc[0].pct : null
    };
  }

  let moodDelta = null;
  let earlierAvgMood = null;
  let recentAvgMood = null;
  if (moodAsc.length >= 2) {
    const spanMs = moodAsc[moodAsc.length - 1].ts - moodAsc[0].ts;
    let earlierSlice, recentSlice;
    if (spanMs >= 14 * 86400000) {
      const cutRecent = moodAsc[moodAsc.length - 1].ts - 14 * 86400000;
      const mid = Math.floor(moodAsc.length / 2);
      recentSlice = moodAsc.filter(m => m.ts >= cutRecent);
      earlierSlice = moodAsc.filter(m => m.ts < cutRecent);
      if (recentSlice.length < 1 || earlierSlice.length < 1) {
        earlierSlice = moodAsc.slice(0, mid);
        recentSlice = moodAsc.slice(mid);
      }
    } else {
      const mid = Math.floor(moodAsc.length / 2);
      earlierSlice = moodAsc.slice(0, mid);
      recentSlice = moodAsc.slice(mid);
    }
    earlierAvgMood = earlierSlice.reduce((s, m) => s + m.score, 0) / earlierSlice.length;
    recentAvgMood = recentSlice.reduce((s, m) => s + m.score, 0) / recentSlice.length;
    moodDelta = recentAvgMood - earlierAvgMood;
  }

  let distressDelta = null;
  let earlierAvgPct = null;
  let recentAvgPct = null;
  if (testAsc.length >= 2) {
    const mid = Math.floor(testAsc.length / 2);
    const earlierTests = testAsc.slice(0, mid);
    const recentTests = testAsc.slice(mid);
    earlierAvgPct = earlierTests.reduce((s, t) => s + t.pct, 0) / earlierTests.length;
    recentAvgPct = recentTests.reduce((s, t) => s + t.pct, 0) / recentTests.length;
    distressDelta = recentAvgPct - earlierAvgPct;
  }

  let code = 'stable';
  const moodBetter = moodDelta !== null && moodDelta >= 0.25;
  const moodWorse = moodDelta !== null && moodDelta <= -0.25;
  const testBetter = distressDelta !== null && distressDelta <= -5;
  const testWorse = distressDelta !== null && distressDelta >= 5;

  if ((moodWorse && !testBetter) || (testWorse && !moodBetter)) {
    code = 'worsening';
  } else if ((moodBetter && !testWorse) || (testBetter && !moodWorse)) {
    code = 'improving';
  } else if (moodWorse && testBetter) {
    code = Math.abs(distressDelta) >= 12 ? 'improving' : 'stable';
  } else if (moodBetter && testWorse) {
    code = Math.abs(distressDelta) >= 12 ? 'worsening' : 'stable';
  }

  const parts = [];
  if (moodDelta !== null) {
    const sign = moodDelta >= 0 ? '+' : '';
    parts.push(`อารมณ์เฉลี่ย ${earlierAvgMood.toFixed(2)} → ${recentAvgMood.toFixed(2)} (${sign}${moodDelta.toFixed(2)})`);
  }
  if (distressDelta !== null) {
    const sign = distressDelta >= 0 ? '+' : '';
    parts.push(`ความหนักใจ 35 ข้อ ${Math.round(earlierAvgPct)}% → ${Math.round(recentAvgPct)}% (${sign}${Math.round(distressDelta)}%)`);
  }

  if (code === 'improving') {
    return {
      code,
      arrow: '↓',
      badge: '↓ อาการลดลง (ดีขึ้น)',
      title: 'แนวโน้มอาการลดลง / สภาพใจดีขึ้น',
      detail: `${parts.join(' · ')} — คะแนนความรู้สึกโดยรวมปรับตัวในทิศทางที่ดีขึ้น`,
      moodDelta, distressDelta, earlierAvgMood, recentAvgMood, earlierAvgPct, recentAvgPct
    };
  }
  if (code === 'worsening') {
    return {
      code,
      arrow: '↑',
      badge: '↑ อาการหนักมากขึ้น',
      title: 'แนวโน้มอาการหนักมากขึ้น / ควรดูแลใกล้ชิด',
      detail: `${parts.join(' · ')} — แนะนำให้พักผ่อนและพิจารณาพูดคุยกับผู้ใหญ่ที่ไว้ใจหรือผู้เชี่ยวชาญ`,
      moodDelta, distressDelta, earlierAvgMood, recentAvgMood, earlierAvgPct, recentAvgPct
    };
  }
  return {
    code: 'stable',
    arrow: '→',
    badge: '→ อาการทรงตัว',
    title: 'แนวโน้มอาการทรงตัว / ใกล้เคียงช่วงที่ผ่านมา',
    detail: `${parts.join(' · ')} — ไม่พบการเปลี่ยนแปลงอย่างมีนัยสำคัญในระยะนี้`,
    moodDelta, distressDelta, earlierAvgMood, recentAvgMood, earlierAvgPct, recentAvgPct
  };
}

function getStatsSampleDataset() {
  if (statsSampleCache) return statsSampleCache;
  const todayKey = getBangkokDateKey();
  const todayTs = getBangkokMidnightTs(todayKey);
  const pattern = [
    { mAgo: 11, scores: [3, 3, 2, 3, 3, 2, 3, 3, 4], tags: ['เครียด/เรียนหนัก', 'เหนื่อยล้า'] },
    { mAgo: 10, scores: [2, 3, 2, 2, 3, 2, 2, 3], tags: ['เครียด/เรียนหนัก', 'นอนไม่หลับ'] },
    { mAgo: 9, scores: [2, 2, 1, 2, 3, 2, 2, 2, 3], tags: ['วิตกกังวล', 'นอนไม่หลับ', 'เศร้า/หดหู่'] },
    { mAgo: 8, scores: [2, 2, 2, 3, 2, 3, 2, 3], tags: ['เหนื่อยล้า', 'กดดัน/โดดเดี่ยว'] },
    { mAgo: 7, scores: [3, 2, 3, 3, 2, 3, 3, 4], tags: ['วิตกกังวล', 'เหนื่อยล้า'] },
    { mAgo: 6, scores: [3, 3, 2, 3, 3, 4, 3, 3], tags: ['เครียด/เรียนหนัก', 'ผ่อนคลาย'] },
    { mAgo: 5, scores: [3, 3, 3, 4, 3, 3, 3, 4], tags: ['ผ่อนคลาย', 'เครียด/เรียนหนัก'] },
    { mAgo: 4, scores: [3, 4, 3, 3, 4, 3, 4, 4], tags: ['ผ่อนคลาย', 'มีกำลังใจ'] },
    { mAgo: 3, scores: [4, 3, 3, 4, 4, 3, 4, 3], tags: ['มีกำลังใจ', 'เหนื่อยล้า'] },
    { mAgo: 2, scores: [4, 4, 3, 4, 4, 4, 3, 4], tags: ['ผ่อนคลาย', 'มีกำลังใจ'] },
    { mAgo: 1, scores: [4, 4, 4, 3, 4, 5, 4, 4], tags: ['มีกำลังใจ', 'ผ่อนคลาย'] },
    { mAgo: 0, scores: [4, 4, 5, 4, 4, 5, 4], tags: ['มีกำลังใจ', 'ผ่อนคลาย'] }
  ];

  const moods = [];
  let seq = 1;
  pattern.forEach(block => {
    const baseOffsetDays = block.mAgo * 30;
    block.scores.forEach((sc, idx) => {
      const daysAgo = Math.max(0, baseOffsetDays + Math.round((block.scores.length - 1 - idx) * 3.1));
      const ts = todayTs - daysAgo * 86400000;
      const dateKey = getBangkokDateKey(new Date(ts));
      const meta = STATS_MOOD_META[sc];
      const tagPair = idx % 2 === 0 ? [block.tags[0]] : block.tags.slice(0, 2);
      moods.push({
        id: ts + seq++,
        dateKey,
        date: dateKey,
        time: idx % 2 === 0 ? '20:30' : '18:15',
        score: sc,
        label: meta.label,
        emoji: meta.emoji,
        tags: tagPair,
        note: sc <= 2 ? 'ช่วงงานเยอะและพักผ่อนน้อย' : sc >= 4 ? 'ได้พักผ่อนและคุยกับคนที่สบายใจ' : 'วันธรรมดาเรื่อยๆ'
      });
    });
  });

  const sampleTestSpec = [
    { daysAgo: 300, pct: 72, domains: { 'อารมณ์และความสุข': 75, 'ความเครียดและการเรียน': 80, 'ความวิตกกังวล': 73, 'การนอนและพลังงาน': 67, 'ความสัมพันธ์': 63 } },
    { daysAgo: 235, pct: 64, domains: { 'อารมณ์และความสุข': 67, 'ความเครียดและการเรียน': 73, 'ความวิตกกังวล': 67, 'การนอนและพลังงาน': 60, 'ความสัมพันธ์': 53 } },
    { daysAgo: 175, pct: 52, domains: { 'อารมณ์และความสุข': 53, 'ความเครียดและการเรียน': 60, 'ความวิตกกังวล': 53, 'การนอนและพลังงาน': 50, 'ความสัมพันธ์': 44 } },
    { daysAgo: 112, pct: 41, domains: { 'อารมณ์และความสุข': 40, 'ความเครียดและการเรียน': 48, 'ความวิตกกังวล': 42, 'การนอนและพลังงาน': 38, 'ความสัมพันธ์': 37 } },
    { daysAgo: 55, pct: 33, domains: { 'อารมณ์และความสุข': 32, 'ความเครียดและการเรียน': 38, 'ความวิตกกังวล': 35, 'การนอนและพลังงาน': 30, 'ความสัมพันธ์': 30 } },
    { daysAgo: 6, pct: 24, domains: { 'อารมณ์และความสุข': 22, 'ความเครียดและการเรียน': 29, 'ความวิตกกังวล': 25, 'การนอนและพลังงาน': 22, 'ความสัมพันธ์': 22 } }
  ];

  const tests = sampleTestSpec.map((item, idx) => {
    const ts = todayTs - item.daysAgo * 86400000;
    const dateKey = getBangkokDateKey(new Date(ts));
    const stage = item.pct <= 25
      ? 'แนวโน้มที่ 1: ความรู้สึกโดยรวมค่อนข้างสมดุล'
      : item.pct <= 50
        ? 'แนวโน้มที่ 2: อาจมีความเหนื่อยล้าหรือกังวลบางส่วน'
        : 'แนวโน้มที่ 3: อาจกำลังแบกรับหลายเรื่อง ควรหาคนรับฟัง';
    return {
      id: ts + 900 + idx,
      dateKey,
      date: formatThaiDateBE(ts),
      title: 'แบบล่องเรือสำรวจใจรวม (35 ข้อ)',
      stage,
      pct: item.pct,
      totalScore: Math.round((item.pct / 100) * 105),
      maxScore: 105,
      domains: item.domains
    };
  });

  statsSampleCache = { moods, tests, jar: [] };
  return statsSampleCache;
}

function getActiveStatsDataSource() {
  if (statsSampleMode) return getStatsSampleDataset();
  return loadUserData();
}

function computeRangeAnalytics(rawData, rangeMonths, monthFilter) {
  const clampedRange = Math.max(1, Math.min(STATS_MAX_MONTHS, Number(rangeMonths) || 12));
  const monthKeys = getStatsRecentMonthKeys(clampedRange);
  const allMoods = normalizeMoodEntries(rawData?.moods);
  const allTests = normalizeTestEntries(rawData?.tests);

  const monthSet = new Set(monthKeys);
  const periodMoods = allMoods.filter(m => monthSet.has(m.monthKey));
  const periodTests = allTests.filter(t => monthSet.has(t.monthKey));

  const monthlyRows = [];
  let prevAvgMood = null;
  monthKeys.forEach(mk => {
    const mm = periodMoods.filter(m => m.monthKey === mk);
    const tt = periodTests.filter(t => t.monthKey === mk);
    const avgMood = mm.length ? mm.reduce((s, x) => s + x.score, 0) / mm.length : null;
    const minMood = mm.length ? Math.min(...mm.map(x => x.score)) : null;
    const maxMood = mm.length ? Math.max(...mm.map(x => x.score)) : null;
    const lowMoodCount = mm.filter(x => x.score <= 2).length;
    const avgTestPct = tt.length ? tt.reduce((s, x) => s + x.pct, 0) / tt.length : null;

    let momCode = 'no_data';
    let momLabel = 'ไม่มีข้อมูล';
    if (avgMood !== null) {
      if (prevAvgMood === null) {
        momCode = 'baseline';
        momLabel = 'เดือนตั้งต้น';
      } else {
        const diff = avgMood - prevAvgMood;
        if (diff >= 0.25) { momCode = 'improving'; momLabel = `ดีขึ้น (+${diff.toFixed(2)})`; }
        else if (diff <= -0.25) { momCode = 'worsening'; momLabel = `ลดลง (${diff.toFixed(2)})`; }
        else { momCode = 'stable'; momLabel = `ทรงตัว (${diff >= 0 ? '+' : ''}${diff.toFixed(2)})`; }
      }
      prevAvgMood = avgMood;
    }

    monthlyRows.push({
      monthKey: mk,
      labelShort: formatThaiMonthBE(mk, false),
      labelFull: formatThaiMonthBE(mk, true),
      moodCount: mm.length,
      avgMood,
      minMood,
      maxMood,
      lowMoodCount,
      testCount: tt.length,
      avgTestPct,
      momCode,
      momLabel
    });
  });

  const effectiveFilter = monthFilter && monthFilter !== 'all' && monthSet.has(monthFilter) ? monthFilter : 'all';
  const moods = effectiveFilter === 'all' ? periodMoods : periodMoods.filter(m => m.monthKey === effectiveFilter);
  const tests = effectiveFilter === 'all' ? periodTests : periodTests.filter(t => t.monthKey === effectiveFilter);

  const avgMood = moods.length ? moods.reduce((s, m) => s + m.score, 0) / moods.length : null;
  const avgTestPct = tests.length ? tests.reduce((s, t) => s + t.pct, 0) / tests.length : null;
  const lowMoodDays = moods.filter(m => m.score <= 2).length;
  const activeMonths = monthlyRows.filter(r => r.moodCount > 0 || r.testCount > 0).length;

  const dist = [5, 4, 3, 2, 1].map(score => {
    const count = moods.filter(m => m.score === score).length;
    const pct = moods.length ? Math.round((count / moods.length) * 100) : 0;
    return { ...STATS_MOOD_META[score], count, pct };
  });

  const tagCountsMap = {};
  moods.forEach(m => {
    m.tags.forEach(tag => {
      tagCountsMap[tag] = (tagCountsMap[tag] || 0) + 1;
    });
  });
  const topTags = Object.entries(tagCountsMap)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const trend = computeSymptomTrend(moods, tests);
  const periodLabel = effectiveFilter === 'all'
    ? `ย้อนหลัง ${clampedRange} เดือน (${formatThaiMonthBE(monthKeys[0], false)} – ${formatThaiMonthBE(monthKeys[monthKeys.length - 1], false)})`
    : `เฉพาะเดือน ${formatThaiMonthBE(effectiveFilter, true)}`;

  return {
    rangeMonths: clampedRange,
    monthFilter: effectiveFilter,
    monthKeys,
    periodLabel,
    monthlyRows,
    moods,
    tests,
    allMoods,
    allTests,
    avgMood,
    avgTestPct,
    lowMoodDays,
    activeMonths,
    dist,
    topTags,
    trend
  };
}

function selectStatsMood(score, label) {
  const num = Number(score);
  const meta = STATS_MOOD_META[num] || STATS_MOOD_META[3];
  statsSelectedMood = { score: num, label: label || meta.label, emoji: meta.emoji };
  document.querySelectorAll('.stats-mood-btn').forEach(btn => {
    btn.classList.toggle('selected', Number(btn.dataset.statsMood) === num);
  });
  playTone(350 + num * 65, 0.08);
}

function toggleStatsTag(tag, btnEl) {
  const idx = statsSelectedTags.indexOf(tag);
  if (idx >= 0) {
    statsSelectedTags.splice(idx, 1);
    btnEl?.classList.remove('selected');
  } else {
    statsSelectedTags.push(tag);
    btnEl?.classList.add('selected');
  }
}

function saveStatsQuickMood() {
  if (!statsSelectedMood) {
    showToast('กรุณาเลือกระดับความรู้สึกก่อนบันทึก');
    return;
  }
  const noteEl = document.getElementById('statsMoodNote');
  const note = noteEl ? noteEl.value.trim() : '';
  const data = loadUserData();
  const todayKey = getBangkokDateKey();
  const timeStr = new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });

  data.moods.unshift({
    id: Date.now(),
    date: todayKey,
    dateKey: todayKey,
    time: timeStr,
    score: statsSelectedMood.score,
    emoji: statsSelectedMood.emoji,
    label: statsSelectedMood.label,
    tags: [...statsSelectedTags],
    note
  });
  saveUserData(data);

  if (statsSampleMode) {
    statsSampleMode = false;
  }
  journeyDemoMoods = null;
  if (noteEl) noteEl.value = '';
  statsSelectedTags = [];
  document.querySelectorAll('.stats-tag-chip').forEach(b => b.classList.remove('selected'));

  showToast('บันทึกความรู้สึกเรียลไทม์เรียบร้อยแล้ว');
  renderJourney();
  renderStats();
  playTone(523.25, 0.11);
  setTimeout(() => playTone(659.25, 0.12), 75);
}

function toggleStatsSampleMode() {
  statsSampleMode = !statsSampleMode;
  statsMonthFilter = 'all';
  if (statsSampleMode) {
    statsRangeMonths = 12;
  }
  renderStats();
  showToast(statsSampleMode
    ? 'เปิดโหมดตัวอย่างจำลอง 12 เดือนแล้ว (ไม่บันทึกลงบัญชีจริง)'
    : 'กลับมาแสดงข้อมูลจริงของบัญชีแล้ว');
}

function setStatsRange(months) {
  statsRangeMonths = Math.max(1, Math.min(STATS_MAX_MONTHS, Number(months) || 12));
  statsMonthFilter = 'all';
  renderStats();
}

function setStatsMonthFilter(value) {
  statsMonthFilter = value || 'all';
  renderStats();
}

function buildStatsTrendSvg(analytics, formalMode = false) {
  const rows = analytics.monthlyRows || [];
  const hasAny = rows.some(r => r.avgMood !== null || r.avgTestPct !== null);
  if (!hasAny) {
    return `<p style="text-align:center;color:${formalMode ? '#64748B' : 'var(--text-muted)'};padding:26px 12px;font-size:${formalMode ? '12px' : '0.88rem'};">ยังไม่มีข้อมูลในช่วงเวลานี้</p>`;
  }

  const w = formalMode ? 700 : 760;
  const h = formalMode ? 215 : 240;
  const padL = 44;
  const padR = 44;
  const padT = 26;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const stepX = rows.length > 1 ? plotW / (rows.length - 1) : 0;
  const xFor = i => rows.length > 1 ? padL + i * stepX : padL + plotW / 2;
  const yMood = val => padT + plotH - ((val - 1) / 4) * plotH;
  const yPct = val => padT + plotH - (val / 100) * plotH;

  const gridStroke = formalMode ? '#CBD5E1' : 'var(--border)';
  const axisText = formalMode ? '#475569' : 'var(--text-muted)';
  const moodStroke = formalMode ? '#1B365D' : '#D96393';
  const moodFill = formalMode ? 'rgba(27,54,93,0.08)' : 'rgba(217,99,147,0.14)';
  const testStroke = formalMode ? '#B91C1C' : '#5B6FAF';

  const moodPts = [];
  const testPts = [];
  rows.forEach((r, i) => {
    const x = xFor(i);
    if (r.avgMood !== null) moodPts.push({ x, y: yMood(r.avgMood), r });
    if (r.avgTestPct !== null) testPts.push({ x, y: yPct(r.avgTestPct), r });
  });

  const gridLines = [1, 2, 3, 4, 5].map(v => {
    const y = yMood(v);
    const rightPct = (v - 1) * 25;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="${gridStroke}" stroke-dasharray="${v === 1 ? 'none' : '4 3'}" stroke-width="1"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="${axisText}">${v}</text>
      <text x="${w - padR + 8}" y="${(y + 4).toFixed(1)}" text-anchor="start" font-size="10" fill="${axisText}">${rightPct}%</text>
    `;
  }).join('');

  let moodLineSvg = '';
  if (moodPts.length >= 2) {
    const d = moodPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaD = `${d} L ${moodPts[moodPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${moodPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    moodLineSvg = `<path d="${areaD}" fill="${moodFill}"/><path d="${d}" fill="none" stroke="${moodStroke}" stroke-width="${formalMode ? '2.4' : '3'}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  let testLineSvg = '';
  if (testPts.length >= 2) {
    const d = testPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    testLineSvg = `<path d="${d}" fill="none" stroke="${testStroke}" stroke-width="1.8" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  const moodDotsSvg = moodPts.map(p => `
    <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${formalMode ? '3.8' : '4.5'}" fill="#FFFFFF" stroke="${moodStroke}" stroke-width="2.2"/>
    <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${moodStroke}">${p.r.avgMood.toFixed(1)}</text>
  `).join('');

  const testDotsSvg = testPts.map(p => `
    <rect x="${(p.x - 3.5).toFixed(1)}" y="${(p.y - 3.5).toFixed(1)}" width="7" height="7" fill="${testStroke}" stroke="#FFFFFF" stroke-width="1.2"/>
    <text x="${p.x.toFixed(1)}" y="${(p.y + 15).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="${testStroke}">${Math.round(p.r.avgTestPct)}%</text>
  `).join('');

  const xLabelsSvg = rows.map((r, i) => `
    <text x="${xFor(i).toFixed(1)}" y="${h - 14}" text-anchor="middle" font-size="${rows.length > 9 ? '9.5' : '10.5'}" fill="${axisText}">${escapeHtml(r.labelShort)}</text>
  `).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" style="display:block;min-width:${formalMode ? '0' : '540px'};height:auto;" role="img" aria-label="กราฟแนวโน้มอารมณ์และความหนักใจรายเดือน">
      <text x="${padL}" y="12" font-size="10" fill="${axisText}" font-weight="600">อารมณ์ (1–5)</text>
      <text x="${w - padR}" y="12" text-anchor="end" font-size="10" fill="${axisText}" font-weight="600">แบบประเมิน 35 ข้อ (%)</text>
      ${gridLines}
      ${moodLineSvg}
      ${testLineSvg}
      ${testDotsSvg}
      ${moodDotsSvg}
      ${xLabelsSvg}
    </svg>
  `;
}

function renderStats() {
  const view = document.getElementById('view-stats');
  if (!view) return;

  const realData = loadUserData();
  const lock = computeStatsLockStatus(realData);
  const realMoods = normalizeMoodEntries(realData.moods);
  const realTests = normalizeTestEntries(realData.tests);
  const todayKey = getBangkokDateKey();
  const todayEntries = realMoods.filter(m => m.dateKey === todayKey);

  const descEl = document.getElementById('statsUserDesc');
  if (descEl) {
    descEl.textContent = currentUser
      ? `บัญชี ${currentUser.name} (@${currentUser.username}) · บันทึกแบบเรียลไทม์และวิเคราะห์ย้อนหลังได้ 1–12 เดือน`
      : 'โหมดผู้เยี่ยมชม · บันทึกไว้ในเบราว์เซอร์เครื่องนี้แบบเรียลไทม์ แนะนำเข้าสู่ระบบเพื่อเก็บข้อมูลต่อเนื่อง 1–12 เดือน';
  }

  const todayBadge = document.getElementById('statsTodayStatus');
  if (todayBadge) {
    todayBadge.textContent = todayEntries.length
      ? `บันทึกวันนี้แล้ว ${todayEntries.length} ครั้ง (ล่าสุด: ${todayEntries[0].label})`
      : 'ยังไม่ได้บันทึกวันนี้';
  }

  const topPdfBtn = document.getElementById('statsTopPdfBtn');
  const canViewFull = lock.isUnlocked || statsSampleMode;
  if (topPdfBtn) {
    topPdfBtn.disabled = !canViewFull;
    topPdfBtn.textContent = canViewFull
      ? (statsSampleMode ? 'ดูตัวอย่าง PDF (โหมดจำลอง)' : 'บันทึกเป็น PDF (ฉบับทางการ)')
      : 'บันทึกเป็น PDF (รอครบ 1 เดือน)';
  }

  const rtCard = document.getElementById('statsRealtimeCard');
  if (rtCard) {
    const rtMoods = statsSampleMode ? normalizeMoodEntries(getStatsSampleDataset().moods) : realMoods;
    const rtTests = statsSampleMode ? normalizeTestEntries(getStatsSampleDataset().tests) : realTests;
    const latestMood = rtMoods[0] || null;
    const rtTrend = computeSymptomTrend(rtMoods, rtTests);
    const updatedStr = formatThaiDateBE(new Date(), true);

    rtCard.innerHTML = `
      <div class="stats-card-head" style="margin-bottom:10px;">
        <div>
          <h3>สถานะความรู้สึกและแนวโน้มอาการแบบเรียลไทม์</h3>
          <p class="section-desc">อัปเดตล่าสุด: ${escapeHtml(updatedStr)}${statsSampleMode ? ' (กำลังแสดงข้อมูลตัวอย่างจำลอง)' : ''}</p>
        </div>
        <span class="stats-trend-pill trend-${rtTrend.code}">${escapeHtml(rtTrend.badge)}</span>
      </div>
      <div class="stats-realtime-grid">
        <div class="stats-rt-panel">
          <div class="stats-rt-eyebrow">ความรู้สึกที่บันทึกล่าสุด</div>
          <div class="stats-rt-main">${latestMood ? `${escapeHtml(latestMood.label)} (ระดับ ${latestMood.score}/5)` : 'ยังไม่มีบันทึกอารมณ์'}</div>
          <div class="stats-rt-sub">${latestMood
            ? `${escapeHtml(formatThaiDateBE(latestMood.ts))}${latestMood.time ? ' เวลา ' + escapeHtml(latestMood.time) + ' น.' : ''}${latestMood.note ? ' · “' + escapeHtml(latestMood.note) + '”' : ''}`
            : 'เลือกความรู้สึกด้านบนแล้วกด “บันทึกความรู้สึกตอนนี้” เพื่อเริ่มต้นติดตาม'}</div>
          ${latestMood && latestMood.tags.length
            ? `<div class="stats-rt-tags">${latestMood.tags.map(t => `<span class="stats-rt-tag">${escapeHtml(t)}</span>`).join('')}</div>`
            : ''}
        </div>
        <div class="stats-rt-panel">
          <div class="stats-rt-eyebrow">การประเมินทิศทางอาการ (เปรียบเทียบช่วงที่ผ่านมา)</div>
          <div class="stats-rt-main">${escapeHtml(rtTrend.title)}</div>
          <div class="stats-rt-sub">${escapeHtml(rtTrend.detail)}</div>
        </div>
      </div>
    `;
  }

  const lockedGate = document.getElementById('statsLockedGate');
  const unlockedPanel = document.getElementById('statsUnlockedPanel');
  const sampleBanner = document.getElementById('statsSampleBanner');
  if (lockedGate) lockedGate.style.display = canViewFull ? 'none' : 'block';
  if (unlockedPanel) unlockedPanel.style.display = canViewFull ? 'block' : 'none';
  if (sampleBanner) sampleBanner.style.display = statsSampleMode ? 'flex' : 'none';

  const lockDays = typeof getStatsLockDays === 'function' ? getStatsLockDays() : STATS_LOCK_DAYS;
  const pctFill = Math.min(100, Math.round((lock.spanDays / lockDays) * 100));
  const progText = document.getElementById('statsLockProgressText');
  const daysLeft = document.getElementById('statsLockDaysLeft');
  const progBar = document.getElementById('statsLockProgressBar');
  const progTrack = document.getElementById('statsLockProgressTrack');
  const unlockDateEl = document.getElementById('statsLockUnlockDate');
  const entryCountEl = document.getElementById('statsLockEntryCount');
  if (progText) progText.textContent = `สะสมระยะเวลา ${Math.min(lock.spanDays, lockDays)} / ${lockDays} วัน (${pctFill}%)`;
  if (daysLeft) daysLeft.textContent = lock.isUnlocked ? `ครบ ${lockDays} วันแล้ว` : `เหลืออีก ${lock.daysRemaining} วัน`;
  if (progBar) progBar.style.width = `${pctFill}%`;
  if (progTrack) { progTrack.setAttribute('aria-valuemax', String(lockDays)); progTrack.setAttribute('aria-valuenow', String(Math.min(lock.spanDays, lockDays))); }
  if (unlockDateEl) unlockDateEl.textContent = `วันที่ปลดล็อก: ${lock.unlockDateStr}`;
  if (entryCountEl) entryCountEl.textContent = `บันทึกอารมณ์แล้ว ${lock.moodCount} ครั้ง · แบบประเมิน 35 ข้อ ${lock.testCount} ครั้ง`;

  if (!canViewFull) return;

  const dataSource = getActiveStatsDataSource();
  const analytics = computeRangeAnalytics(dataSource, statsRangeMonths, statsMonthFilter);

  document.querySelectorAll('.stats-range-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.statsRange) === analytics.rangeMonths);
  });

  const monthSelect = document.getElementById('statsMonthSelect');
  if (monthSelect) {
    const opts = ['<option value="all">ภาพรวมทั้งช่วงเวลา</option>']
      .concat([...analytics.monthKeys].reverse().map(mk => `<option value="${mk}">${escapeHtml(formatThaiMonthBE(mk, true))}</option>`));
    monthSelect.innerHTML = opts.join('');
    monthSelect.value = analytics.monthFilter;
  }

  const kpiGrid = document.getElementById('statsKpiGrid');
  if (kpiGrid) {
    kpiGrid.innerHTML = `
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">แนวโน้มอาการในช่วงที่เลือก</div>
        <div class="stats-kpi-value is-sm"><span class="stats-trend-pill trend-${analytics.trend.code}">${escapeHtml(analytics.trend.badge)}</span></div>
        <div class="stats-kpi-sub">${escapeHtml(analytics.periodLabel)}</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">คะแนนอารมณ์เฉลี่ย</div>
        <div class="stats-kpi-value">${analytics.avgMood !== null ? analytics.avgMood.toFixed(2) : '-'}</div>
        <div class="stats-kpi-sub">เต็ม 5.00 · วันที่อารมณ์ต่ำ (≤2): ${analytics.lowMoodDays} ครั้ง</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">ความหนักใจเฉลี่ย (35 ข้อ)</div>
        <div class="stats-kpi-value">${analytics.avgTestPct !== null ? `${Math.round(analytics.avgTestPct)}%` : '-'}</div>
        <div class="stats-kpi-sub">ยิ่งต่ำยิ่งผ่อนคลาย · ทำทั้งหมด ${analytics.tests.length} ครั้ง</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">จำนวนข้อมูลที่ติดตาม</div>
        <div class="stats-kpi-value">${analytics.moods.length}</div>
        <div class="stats-kpi-sub">ครั้ง · ครอบคลุม ${analytics.activeMonths}/${analytics.rangeMonths} เดือน (สูงสุด 12 เดือน)</div>
      </div>
    `;
  }

  const chartWrap = document.getElementById('statsChartWrap');
  if (chartWrap) chartWrap.innerHTML = buildStatsTrendSvg(analytics, false);

  const distBox = document.getElementById('statsMoodDistBox');
  if (distBox) {
    const barsHtml = analytics.dist.map(d => `
      <div class="stats-dist-row">
        <span>${escapeHtml(d.label)}</span>
        <div class="stats-dist-track"><div class="stats-dist-bar" style="width:${d.pct}%;background:${d.color};"></div></div>
        <span class="stats-dist-num">${d.count} ครั้ง (${d.pct}%)</span>
      </div>
    `).join('');
    const tagsHtml = analytics.topTags.length
      ? `<div class="stats-top-tags">${analytics.topTags.map(t => `<span class="stats-tag-stat"><strong>${escapeHtml(t.tag)}</strong><span>${t.count} ครั้ง</span></span>`).join('')}</div>`
      : '<p style="font-size:0.8rem;color:var(--text-muted);margin-top:10px;">ยังไม่มีแท็กอาการที่ระบุเพิ่มเติมในช่วงเวลานี้</p>';
    distBox.innerHTML = barsHtml + tagsHtml;
  }

  const assessBox = document.getElementById('statsAssessSummaryBox');
  if (assessBox) {
    if (!analytics.tests.length) {
      assessBox.innerHTML = '<p style="color:var(--text-muted);font-size:0.86rem;">ยังไม่มีผลการล่องเรือประเมิน 35 ข้อในช่วงเวลาที่เลือก</p>';
    } else {
      assessBox.innerHTML = analytics.tests.slice(0, 6).map(t => `
        <div class="stats-assess-item">
          <div class="stats-assess-head">
            <strong>${escapeHtml(t.date)}</strong>
            <strong style="color:var(--primary);">${t.pct}%</strong>
          </div>
          <div style="font-size:0.79rem;color:var(--text-muted);">${escapeHtml(t.stage || t.title)}</div>
        </div>
      `).join('');
    }
  }

  const tableWrap = document.getElementById('statsMonthlyTableWrap');
  if (tableWrap) {
    const rowsHtml = [...analytics.monthlyRows].reverse().map(r => `
      <tr>
        <td><strong>${escapeHtml(r.labelFull)}</strong></td>
        <td class="num">${r.moodCount}</td>
        <td class="num">${r.avgMood !== null ? r.avgMood.toFixed(2) : '-'}</td>
        <td class="num">${r.minMood !== null ? `${r.minMood}–${r.maxMood}` : '-'}</td>
        <td class="num">${r.lowMoodCount}</td>
        <td class="num">${r.avgTestPct !== null ? `${Math.round(r.avgTestPct)}% (${r.testCount})` : '-'}</td>
        <td><span class="stats-trend-pill trend-${r.momCode === 'baseline' || r.momCode === 'no_data' ? 'pending' : r.momCode}" style="padding:3px 9px;font-size:0.74rem;">${escapeHtml(r.momLabel)}</span></td>
      </tr>
    `).join('');
    tableWrap.innerHTML = `
      <table class="stats-table">
        <thead>
          <tr>
            <th>เดือน / ปี (พ.ศ.)</th>
            <th class="num">จำนวนบันทึก</th>
            <th class="num">เฉลี่ย (เต็ม 5)</th>
            <th class="num">ต่ำ–สูง</th>
            <th class="num">วันที่ต่ำ (≤2)</th>
            <th class="num">แบบประเมิน 35 ข้อ</th>
            <th>เทียบเดือนก่อนหน้า</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }
}

function buildOfficialReportHtml(analytics, opts = {}) {
  const isSample = !!opts.isSample;
  const subjectName = (opts.subjectName || '').trim() || 'ไม่ระบุชื่อ (Confidential)';
  const subjectInfo = (opts.subjectInfo || '').trim() || '-';
  const doctorNote = (opts.doctorNote || '').trim();
  const refCode = opts.refCode || statsLastReportRef || generateOfficialReportRef();
  const issueDateStr = formatThaiDateBE(new Date(), true);

  const firstKey = analytics.monthKeys[0];
  const lastKey = analytics.monthKeys[analytics.monthKeys.length - 1];
  const spanDesc = analytics.monthFilter === 'all'
    ? `${analytics.rangeMonths} เดือน (${formatThaiMonthBE(firstKey, true)} – ${formatThaiMonthBE(lastKey, true)})`
    : `ประจำเดือน ${formatThaiMonthBE(analytics.monthFilter, true)}`;

  const verdictClass = analytics.trend.code === 'improving'
    ? 'verdict-improving'
    : analytics.trend.code === 'worsening'
      ? 'verdict-worsening'
      : analytics.trend.code === 'stable'
        ? 'verdict-stable'
        : '';

  const moodDistRows = analytics.dist.map(d => `
    <tr>
      <td>ระดับ ${d.score}: ${escapeHtml(d.label)}</td>
      <td class="num">${d.count}</td>
      <td class="num">${d.pct}%</td>
    </tr>
  `).join('');

  const topTagRows = analytics.topTags.length
    ? analytics.topTags.slice(0, 6).map(t => `
      <tr>
        <td>${escapeHtml(t.tag)}</td>
        <td class="num">${t.count} ครั้ง</td>
      </tr>
    `).join('')
    : `<tr><td colspan="2" style="color:#64748B;text-align:center;">ไม่มีการระบุแท็กอาการเพิ่มเติม</td></tr>`;

  const monthlyTableRows = analytics.monthlyRows.map(r => `
    <tr>
      <td>${escapeHtml(r.labelFull)}</td>
      <td class="num">${r.moodCount}</td>
      <td class="num">${r.avgMood !== null ? r.avgMood.toFixed(2) : '-'}</td>
      <td class="num">${r.minMood !== null ? `${r.minMood}–${r.maxMood}` : '-'}</td>
      <td class="num">${r.lowMoodCount}</td>
      <td class="num">${r.avgTestPct !== null ? `${Math.round(r.avgTestPct)}%` : '-'}</td>
      <td>${escapeHtml(r.momLabel)}</td>
    </tr>
  `).join('');

  const testRowsHtml = analytics.tests.length
    ? analytics.tests.slice(0, 12).map(t => {
      const domText = t.domains
        ? Object.entries(t.domains).map(([k, v]) => `${k}: ${v}%`).join(' | ')
        : '-';
      return `
        <tr>
          <td style="white-space:nowrap;">${escapeHtml(t.date)}</td>
          <td class="num"><strong>${t.pct}%</strong></td>
          <td>${escapeHtml(t.stage || t.title)}</td>
          <td style="font-size:10px;color:#475569;">${escapeHtml(domText)}</td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="4" style="text-align:center;color:#64748B;">ไม่มีประวัติการทำแบบประเมินล่องเรือ 35 ข้อในช่วงเวลานี้</td></tr>`;

  const watermarkHtml = isSample
    ? `<div class="report-sample-watermark">เอกสารตัวอย่างจำลอง (SAMPLE PREVIEW) — ข้อมูลในเอกสารนี้ถูกสร้างขึ้นเพื่อสาธิตเท่านั้น ไม่ใช่ข้อมูลผู้ป่วยจริง</div>`
    : '';

  const doctorNoteHtml = doctorNote
    ? `<div class="report-doctor-note"><strong>หมายเหตุจากผู้บันทึกถึงแพทย์ / ผู้เชี่ยวชาญ:</strong> ${escapeHtml(doctorNote)}</div>`
    : '';

  return `
    <article class="official-report-sheet" lang="th">
      ${watermarkHtml}
      <header class="report-header">
        <div class="report-brand-row">
          <div class="report-crest" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="28" height="28" fill="none" stroke="#1B365D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 4v28M8 14h20"/>
              <path d="M6 26c4-3 8-3 12 0s8 3 12 0"/>
            </svg>
          </div>
          <div>
            <div class="report-doc-kicker">LONGITUDINAL MOOD &amp; SELF-MONITORING SUMMARY REPORT</div>
            <h1 class="report-doc-title">รายงานสรุปสถิติอารมณ์และการติดตามสุขภาพใจ</h1>
            <div class="report-doc-sub">จัดทำจากระบบบันทึกความรู้สึกส่วนบุคคล “ใจอุ่น (Jai-Oon)” · สำหรับใช้ประกอบการปรึกษาแพทย์/ผู้เชี่ยวชาญ</div>
          </div>
        </div>
        <div class="report-ref-box">
          <div>เลขที่เอกสาร: <strong>${escapeHtml(refCode)}</strong></div>
          <div>วันที่ออกรายงาน: ${escapeHtml(issueDateStr)}</div>
          <div>ขอบเขตข้อมูล: <strong>${analytics.rangeMonths} เดือน (สูงสุด 12 เดือน)</strong></div>
          <div>สถานะข้อมูล: <strong>${isSample ? 'ตัวอย่างจำลอง' : 'ข้อมูลบันทึกจริง'}</strong></div>
        </div>
      </header>

      <section class="report-section">
        <h2 class="report-section-title">1. ข้อมูลผู้บันทึกและช่วงเวลาการติดตาม</h2>
        <table class="report-meta-table">
          <tbody>
            <tr>
              <td class="meta-k">ชื่อ-สกุล / รหัส</td>
              <td>${escapeHtml(subjectName)}</td>
              <td class="meta-k">อายุ / ระดับชั้น</td>
              <td>${escapeHtml(subjectInfo)}</td>
            </tr>
            <tr>
              <td class="meta-k">ช่วงเวลารายงาน</td>
              <td>${escapeHtml(spanDesc)}</td>
              <td class="meta-k">ปริมาณข้อมูล</td>
              <td>อารมณ์ ${analytics.moods.length} ครั้ง · ประเมิน 35 ข้อ ${analytics.tests.length} ครั้ง</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="report-section">
        <h2 class="report-section-title">2. สรุปแนวโน้มอาการโดยรวม</h2>
        <div class="report-verdict-box ${verdictClass}">
          <div class="report-verdict-title">ผลการวิเคราะห์ทิศทาง: ${escapeHtml(analytics.trend.badge)} — ${escapeHtml(analytics.trend.title)}</div>
          <p class="report-verdict-text">${escapeHtml(analytics.trend.detail)}</p>
        </div>
        <div class="report-kpi-row">
          <div class="report-kpi-box">
            <div class="rk-label">คะแนนอารมณ์เฉลี่ย</div>
            <div class="rk-val">${analytics.avgMood !== null ? analytics.avgMood.toFixed(2) : '-'}</div>
            <div class="rk-sub">จากคะแนนเต็ม 5.00</div>
          </div>
          <div class="report-kpi-box">
            <div class="rk-label">วันที่อารมณ์ต่ำ (≤ 2/5)</div>
            <div class="rk-val">${analytics.lowMoodDays}</div>
            <div class="rk-sub">ครั้ง ในช่วงรายงาน</div>
          </div>
          <div class="report-kpi-box">
            <div class="rk-label">ความหนักใจ 35 ข้อเฉลี่ย</div>
            <div class="rk-val">${analytics.avgTestPct !== null ? `${Math.round(analytics.avgTestPct)}%` : '-'}</div>
            <div class="rk-sub">ร้อยละความรุนแรง (ต่ำ=ดี)</div>
          </div>
          <div class="report-kpi-box">
            <div class="rk-label">ความต่อเนื่องการบันทึก</div>
            <div class="rk-val">${analytics.activeMonths}/${analytics.rangeMonths}</div>
            <div class="rk-sub">เดือนที่มีการบันทึกข้อมูล</div>
          </div>
        </div>
      </section>

      <section class="report-section">
        <h2 class="report-section-title">3. แผนภูมิแนวโน้มอารมณ์และความหนักใจรายเดือน</h2>
        <div class="report-chart-box">
          ${buildStatsTrendSvg(analytics, true)}
          <div class="report-chart-legend">
            <span>━━ อารมณ์เฉลี่ยรายเดือน (1–5)</span>
            <span style="color:#B91C1C;">■ - - แบบประเมินความหนักใจ 35 ข้อ (%)</span>
          </div>
        </div>
      </section>

      <section class="report-section">
        <h2 class="report-section-title">4. การกระจายตัวของระดับอารมณ์และอาการที่พบบ่อย</h2>
        <div class="report-two-col">
          <table class="report-table">
            <thead>
              <tr>
                <th>ระดับอารมณ์</th>
                <th class="num" style="width:72px;">จำนวน</th>
                <th class="num" style="width:68px;">ร้อยละ</th>
              </tr>
            </thead>
            <tbody>${moodDistRows}</tbody>
          </table>
          <table class="report-table">
            <thead>
              <tr>
                <th>อาการ / ความรู้สึกที่พบบ่อย</th>
                <th class="num" style="width:88px;">ความถี่</th>
              </tr>
            </thead>
            <tbody>${topTagRows}</tbody>
          </table>
        </div>
      </section>

      <section class="report-section report-page-break">
        <h2 class="report-section-title">5. ตารางสรุปสถิติรายเดือน (${analytics.rangeMonths} เดือน)</h2>
        <table class="report-table">
          <thead>
            <tr>
              <th>เดือน / ปี (พ.ศ.)</th>
              <th class="num">จำนวนบันทึก</th>
              <th class="num">เฉลี่ย (5.00)</th>
              <th class="num">ต่ำ–สูง</th>
              <th class="num">วันที่ต่ำ (≤2)</th>
              <th class="num">35 ข้อ (%)</th>
              <th>แนวโน้มเทียบเดือนก่อน</th>
            </tr>
          </thead>
          <tbody>${monthlyTableRows}</tbody>
        </table>
      </section>

      <section class="report-section">
        <h2 class="report-section-title">6. บันทึกผลการประเมินตนเองแบบล่องเรือ 35 ข้อ</h2>
        <table class="report-table">
          <thead>
            <tr>
              <th style="width:92px;">วันที่</th>
              <th class="num" style="width:62px;">ร้อยละ</th>
              <th style="width:36%;">ระดับแนวโน้ม</th>
              <th>คะแนนแยกด้าน (ถ้ามี)</th>
            </tr>
          </thead>
          <tbody>${testRowsHtml}</tbody>
        </table>
      </section>

      <section class="report-section">
        <h2 class="report-section-title">7. หมายเหตุเพิ่มเติมและส่วนบันทึกสำหรับแพทย์ / ผู้เชี่ยวชาญ</h2>
        ${doctorNoteHtml}
        <div class="report-clinician-box">
          <div style="font-size:11.5px;font-weight:700;color:#1B365D;margin-bottom:4px;">ความเห็น / ข้อเสนอแนะจากแพทย์ นักจิตวิทยา หรือครูแนะแนว</div>
          <div class="report-clinician-line"></div>
          <div class="report-clinician-line"></div>
          <div class="report-clinician-line"></div>
          <div class="report-sign-grid">
            <div>
              <div class="report-sign-line"></div>
              <div>ลงชื่อผู้บันทึก / ผู้ปกครอง</div>
              <div style="color:#64748B;font-size:10.5px;">วันที่ ........ / ........ / ............</div>
            </div>
            <div>
              <div class="report-sign-line"></div>
              <div>ลงชื่อแพทย์ / ผู้เชี่ยวชาญผู้ตรวจประเมิน</div>
              <div style="color:#64748B;font-size:10.5px;">วันที่ ........ / ........ / ............</div>
            </div>
          </div>
        </div>
      </section>

      <footer class="report-disclaimer">
        <strong>คำชี้แจงทางการแพทย์ (Disclaimer):</strong> เอกสารฉบับนี้เป็นเพียงรายงานสรุปข้อมูลการบันทึกความรู้สึกและการประเมินตนเองเบื้องต้นของผู้ใช้งานเท่านั้น ไม่ใช่ผลการวินิจฉัยโรค ไม่สามารถทดแทนการตรวจประเมินโดยแพทย์หรือนักจิตวิทยาได้ ข้อมูลทั้งหมดควรได้รับการตีความร่วมกับการซักประวัติและดุลยพินิจของผู้เชี่ยวชาญทางการแพทย์ · หากพบความเสี่ยงเร่งด่วนต่อความปลอดภัย โปรดติดต่อสายด่วนสุขภาพจิต 1323 (ฟรี 24 ชั่วโมง) หรือหน่วยบริการฉุกเฉินใกล้บ้านทันที
      </footer>
    </article>
  `;
}

function generateOfficialReportRef() {
  const key = getBangkokDateKey().replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  statsLastReportRef = `DOC-JO-${key}-${rand}`;
  return statsLastReportRef;
}

function openOfficialPdfModal() {
  const lock = computeStatsLockStatus(loadUserData());
  if (!lock.isUnlocked && !statsSampleMode) {
    showToast(`รายงาน PDF จะปลดล็อกเมื่อบันทึกครบ 1 เดือน (เหลืออีก ${lock.daysRemaining} วัน)`);
    return;
  }
  generateOfficialReportRef();
  const nameInput = document.getElementById('pdfSubjectName');
  if (nameInput && !nameInput.value && currentUser && !statsSampleMode) {
    nameInput.value = currentUser.name || '';
  }
  const rangeSel = document.getElementById('pdfRangeSelect');
  if (rangeSel) rangeSel.value = String(statsRangeMonths);
  refreshOfficialPdfPreview();
  openModal('officialPdfModal');
}

function onPdfRangeChange(val) {
  statsRangeMonths = Math.max(1, Math.min(STATS_MAX_MONTHS, Number(val) || 12));
  statsMonthFilter = 'all';
  renderStats();
  refreshOfficialPdfPreview();
}

function refreshOfficialPdfPreview() {
  const previewBody = document.getElementById('officialPdfPreviewBody');
  if (!previewBody) return;
  const rangeSel = document.getElementById('pdfRangeSelect');
  const rangeVal = rangeSel ? Number(rangeSel.value) : statsRangeMonths;
  const dataSource = getActiveStatsDataSource();
  const analytics = computeRangeAnalytics(dataSource, rangeVal, statsMonthFilter);
  const html = buildOfficialReportHtml(analytics, {
    isSample: statsSampleMode,
    subjectName: document.getElementById('pdfSubjectName')?.value || '',
    subjectInfo: document.getElementById('pdfSubjectInfo')?.value || '',
    doctorNote: document.getElementById('pdfDoctorNote')?.value || '',
    refCode: statsLastReportRef || generateOfficialReportRef()
  });
  previewBody.innerHTML = html;
}

function printOfficialPdfReport() {
  const lock = computeStatsLockStatus(loadUserData());
  if (!lock.isUnlocked && !statsSampleMode) {
    showToast('รายงาน PDF จะปลดล็อกเมื่อบันทึกครบ 1 เดือน (30 วัน)');
    return;
  }
  const printRoot = document.getElementById('officialPrintRoot');
  if (!printRoot) return;
  const rangeSel = document.getElementById('pdfRangeSelect');
  const rangeVal = rangeSel ? Number(rangeSel.value) : statsRangeMonths;
  const dataSource = getActiveStatsDataSource();
  const analytics = computeRangeAnalytics(dataSource, rangeVal, statsMonthFilter);
  printRoot.innerHTML = buildOfficialReportHtml(analytics, {
    isSample: statsSampleMode,
    subjectName: document.getElementById('pdfSubjectName')?.value || '',
    subjectInfo: document.getElementById('pdfSubjectInfo')?.value || '',
    doctorNote: document.getElementById('pdfDoctorNote')?.value || '',
    refCode: statsLastReportRef || generateOfficialReportRef()
  });

  const prevTitle = document.title;
  const fileSuffix = statsSampleMode ? '_SAMPLE' : '';
  document.title = `รายงานสถิติอารมณ์_${getBangkokDateKey()}${fileSuffix}`;
  const restoreTitle = () => {
    document.title = prevTitle;
    window.removeEventListener('afterprint', restoreTitle);
  };
  window.addEventListener('afterprint', restoreTitle);
  setTimeout(restoreTitle, 2500);
  window.print();
}

