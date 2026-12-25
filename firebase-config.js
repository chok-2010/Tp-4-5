/*
 * Firebase Web App configuration for Jai-Oon Tp-4-5.
 * This browser config is public by design. Protect data with Firestore Rules,
 * Authentication, API restrictions and App Check where appropriate.
 * Never place OpenAI API keys or service-account credentials in this file.
 */
window.JAIOON_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAAXFeEcIZKr02P8S0hP934FQ0MhHevei4",
  authDomain: "tp-4-5.firebaseapp.com",
  projectId: "tp-4-5",
  storageBucket: "tp-4-5.firebasestorage.app",
  messagingSenderId: "705812054887",
  appId: "1:705812054887:web:2c8ffc36be75092665a5c2",
  measurementId: "G-D4RL5ZH7SK"
};

// Privacy notice revised on 2026-12-25. The published flag only controls registration; it is not a legal-compliance certification.
window.JAIOON_PRIVACY_NOTICE_PUBLISHED = true;

// ใส่ URL ของ Cloudflare Worker ที่ deploy แล้ว (เช่น https://tp-2568.thaweechok411.workers.dev)
// ค่านี้จะเป็นค่าเริ่มต้นสำหรับผู้เข้าชมทุกคน
window.JAIOON_AI_PROXY_URL = "https://tp-2568.thaweechok411.workers.dev";
