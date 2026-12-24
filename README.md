# Jai-Oon — Tp-4-5

เว็บไซต์ใจอุ่นบน GitHub Pages พร้อมไฟล์ตั้งค่า Firebase และ Cloudflare Worker

## ที่อยู่เว็บไซต์
- URL (หลังเปิด GitHub Pages): https://chok-2010.github.io/Tp-4-5/
- Origin สำหรับ Cloudflare Worker: https://chok-2010.github.io

## เปิดเว็บไซต์ผ่าน GitHub Pages
1. ไปที่ Repository Settings → Pages
2. Build and deployment เลือก Deploy from a branch
3. Branch เลือก main และ Folder เลือก /(root)
4. กด Save และรอ GitHub เผยแพร่เว็บไซต์
5. เปิด https://chok-2010.github.io/Tp-4-5/

## ไฟล์สำคัญ
- `index.html` — โครงสร้างหน้าเว็บไซต์ใจอุ่น V14 พร้อม Member Care (แยก CSS/JS ออกไปแล้ว)
- `assets/css/app.css` — สไตล์ทั้งหมดของเว็บไซต์
- `assets/js/app.js` — โลจิกแอปหลักและการซิงก์การตั้งค่าผ่าน Firestore (`siteConfig/public`)
- `assets/js/ui-icons.js` — ระบบจัดการไอคอน UI
- `firebase-config.js` — Firebase Web App configuration และ `JAIOON_AI_PROXY_URL`
- `firestore.rules` — กฎความปลอดภัย Firestore (รวม `siteConfig/public` ที่อ่านได้สาธารณะแต่แอดมินเท่านั้นที่เขียนได้)
- `firestore.indexes.json` — ดัชนีสำหรับคำขอช่วยเหลือ
- `firebase.json` — ค่าตั้งต้น Firebase CLI (ตัดบล็อก `functions` ออกแล้วเพื่อรองรับ Spark plan)
- `wrangler.toml` — ค่าตั้งต้นสำหรับ deploy Cloudflare Worker พร้อม Rate Limiting และ Observability
- `worker-openai-jai-oon.js` — Worker สำหรับเรียก OpenAI API (ต้องตั้ง Secret ใน Cloudflare)
- `functions/` — Cloud Function ตัวเลือกเสริมสำหรับบันทึกการกระทำของผู้ดูแล (ต้องใช้แพ็กเกจ Blaze)
- `privacy-notice.html` — ประกาศความเป็นส่วนตัวฉบับร่าง
- `.gitignore` — ป้องกันการ commit `node_modules`, `.env*`, `*service-account*.json`, `.wrangler/`, ฯลฯ

## ตั้งค่า Firebase ก่อนเปิดรับข้อมูลจริง
1. ใช้โปรเจกต์ Firebase Web App (`tp-4-5`) และตรวจค่าใน `firebase-config.js`
2. เปิด Authentication → Email/Password
3. สร้าง Firestore Database
4. ตรวจ `privacy-notice.html` เติมชื่อผู้ควบคุมข้อมูล ช่องทางติดต่อ ระยะเวลาเก็บรักษา และช่องทางใช้สิทธิให้ครบทั้ง 6 จุด
5. คง `JAIOON_PRIVACY_NOTICE_PUBLISHED` เป็น `false` จนกว่าประกาศจะได้รับการตรวจสอบและเผยแพร่จริง
6. Deploy Rules และ indexes ใหม่ (สำคัญมากเพราะมีกฎ `siteConfig/public` เพิ่มเข้ามา):
   `firebase deploy --project tp-4-5 --only firestore:rules,firestore:indexes`
7. กำหนด Custom Claim `admin=true` ให้บัญชีผู้ดูแลผ่านเครื่องมือฝั่งเซิร์ฟเวอร์ที่ปลอดภัยเท่านั้น

## ตั้งค่า Cloudflare Worker (ด้วย Wrangler)
1. ล็อกอิน Cloudflare:
   `npx wrangler login`
2. ตั้ง Secret สำหรับ OpenAI API Key:
   `npx wrangler secret put OPENAI_API_KEY`
3. Deploy Worker (จะสร้าง Worker ชื่อ `jai-oon-ai` และตัวแปรใน `wrangler.toml` จะเขียนทับตัวแปรที่ตั้งใน Dashboard):
   `npx wrangler deploy`
4. ข้อควรรู้:
   - จำกัดอัตราคำขอ (Rate Limit) 10 ครั้ง/นาที ต่อ IP ผ่าน binding `CHAT_LIMITER`
   - ตั้งบุคลิก AI จริงได้ที่ตัวแปร `AI_PERSONA` ใน `wrangler.toml` (Worker ไม่รับ `systemInstruction` จากฝั่งเบราว์เซอร์อีกต่อไป)
   - ปุ่มทดสอบการเชื่อมต่อ (`health`) จะตรวจแค่ว่า API Key และ Model ใช้งานได้ผ่าน `GET /models/<model>` โดยไม่เสียค่าเรียก AI
   - ควรตั้งวงเงินใช้จ่ายรายเดือนใน OpenAI Dashboard → Settings → Limits
5. นำ URL ของ Worker ไปใส่ใน `firebase-config.js` → `window.JAIOON_AI_PROXY_URL` หรือกรอกในหน้าแอดมิน (ระบบจะเผยแพร่ให้ผู้ใช้ทุกคนผ่าน Firestore `siteConfig/public`)

## รายการตรวจสอบความปลอดภัยก่อนเปิดใช้จริง
- Firebase Console → Authentication → Settings → User actions → ยกเลิก **Enable create (sign-up)** ไว้จนกว่าจะพร้อมเปิดรับสมาชิกจริง
- Google Cloud Console → APIs & Services → Credentials → เลือก Browser API key:
  - Website restrictions: `https://chok-2010.github.io/*` (และ `http://localhost/*` สำหรับทดสอบ)
  - API restrictions: จำกัดเฉพาะ Identity Toolkit API, Token Service API, Cloud Firestore API
- ตั้งวงเงินใช้จ่ายรายเดือนใน OpenAI Dashboard (Limits)

## ข้อควรระวัง
- ห้าม commit OpenAI API Key, service-account JSON หรือรหัสผ่านใด ๆ ลง GitHub
- Firebase Web API Key เป็น public app config แต่ต้องป้องกันข้อมูลด้วย Firestore Rules และการจำกัดโดเมน/API
- ไดอารี่ส่วนตัวของสมาชิกให้อ่านได้เฉพาะเจ้าของบัญชี
- ผู้ดูแลเห็นเฉพาะเคสที่สมาชิกส่งให้ทีมดูแลโดยสมัครใจ
- การแชร์กับผู้ปกครองต้องใช้ความยินยอมแยกต่างหาก
- อย่าเปิดรับสมาชิกจริงจนกว่าประกาศความเป็นส่วนตัว กระบวนการยินยอม และแผนรับมือเหตุเร่งด่วนจะได้รับการตรวจสอบโดยผู้รับผิดชอบ
