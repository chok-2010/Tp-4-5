# คู่มือติดตั้งใจอุ่น Tp-4-5 — โหมดฟรี Firebase Spark

## โหมดนี้ไม่ต้องผูกบัตร
- GitHub Pages สำหรับ Repository สาธารณะ: ใช้โฮสต์หน้าเว็บ
- Firebase Spark: Email/Password Authentication และ Cloud Firestore ภายในโควตาฟรี
- Cloudflare Workers Free: ใช้เป็นตัวกลาง AI ได้ภายในโควตาฟรี แต่การเรียก OpenAI API ยังมีค่าใช้จ่ายแยก
- **ไม่ต้อง Deploy Cloud Functions** ในโหมด Spark นี้ (บล็อก `functions` ถูกลบออกจาก `firebase.json` แล้ว เพื่อให้ `firebase deploy` ทำงานได้บน Spark ส่วนโฟลเดอร์ `functions/` ยังเก็บไว้เป็นตัวเลือกสำหรับ Blaze)

## 1. เปิด GitHub Pages
1. เปิด Repository `chok-2010/Tp-4-5`
2. ไปที่ Settings → Pages
3. เลือก Deploy from a branch, Branch = main, Folder = /(root)
4. กด Save
5. URL เว็บไซต์คือ https://chok-2010.github.io/Tp-4-5/

## 2. ตั้งค่า Firebase
1. เปิด Firebase project ID: `tp-4-5`
2. เปิด Authentication → Sign-in method → Email/Password
3. สร้าง Cloud Firestore ฐานข้อมูล Standard ที่ภูมิภาค `asia-southeast1`
4. เปิด Firestore → Rules แล้ว Publish เนื้อหาในไฟล์ `firestore.rules` (มีกฎ `siteConfig/public` เพิ่มเข้ามาสำหรับเผยแพร่การตั้งค่าให้ผู้ใช้ทุกคน)
5. ติดตั้ง Indexes ตาม `firestore.indexes.json` ด้วย Firebase CLI
6. ตรวจว่า Firebase project ยังคงอยู่บน Spark plan ไม่ต้องเพิ่ม Billing เพื่อ Deploy Functions

## 3. ติดตั้ง Firebase CLI และ Deploy Rules/Indexes (ทำบนเครื่องผู้ดูแล)
ติดตั้ง Node.js LTS แล้วเปิด PowerShell ในโฟลเดอร์โปรเจกต์ จากนั้น:
```bash
npm install -g firebase-tools
firebase login
firebase projects:list
firebase deploy --project tp-4-5 --only firestore:rules,firestore:indexes
```

## 4. ตั้งค่าและ Deploy Cloudflare Worker
ในโฟลเดอร์โปรเจกต์มีไฟล์ `wrangler.toml` พร้อมตั้งค่า Rate Limiting (10 ครั้ง/นาที ต่อ IP และ UID) และ Observability ให้แล้ว:
```bash
npx wrangler login
npx wrangler secret put OPENAI_API_KEY
npx wrangler deploy
```
ข้อควรทราบ:
- ชื่อ Worker ที่ตั้งไว้ใน `wrangler.toml` คือ `tp-2568` ดังนั้น URL ที่คาดไว้จะเป็น `https://tp-2568.<บัญชี-cloudflare>.workers.dev` (โดเมนจริงขึ้นกับบัญชี Cloudflare)
- `wrangler.toml` กำหนด `FIREBASE_PROJECT_ID = "tp-4-5"`, `ALLOWED_ORIGIN`, `OPENAI_MODEL` และ `AI_PERSONA`; ตัวแปรเหล่านี้จากไฟล์จะใช้ในการ deploy
- Repository ปัจจุบันกำหนด URL เริ่มต้นไว้ใน `firebase-config.js` ที่ `window.JAIOON_AI_PROXY_URL`; หาก URL เปลี่ยนหลัง deploy ให้อัปเดตค่านี้หรือแก้จากหน้าแอดมิน
- Worker ตรวจสอบ Firebase ID token ทุกคำขอแชต และตรวจสิทธิ์ Admin สำหรับคำขอ `health`; ต้องเก็บ `OPENAI_API_KEY` เป็น Cloudflare Secret เท่านั้น
- หน้าแอดมินทดสอบ `health` ด้วย Admin Claim และเรียก `GET /models/<model>` เพื่อตรวจ Key/Model โดยไม่เรียกโมเดลสร้างคำตอบ
- การจำกัดการเรียก AI ใช้ Rate Limit ต่อ IP และต่อ UID ตาม Binding `CHAT_LIMITER`
- แนะนำให้ตั้งวงเงินใช้จ่ายรายเดือนใน OpenAI Dashboard → Settings → Limits

## 5. กำหนดสิทธิ์ผู้ดูแล (ทำครั้งเดียว)
- ให้ผู้ดูแลสมัครบัญชีทดสอบผ่านเว็บไซต์หลังจากประกาศความเป็นส่วนตัวได้รับการตรวจสอบและเปิดใช้แล้ว
- กำหนด Firebase Custom Claim `admin=true` ให้ UID ของบัญชีผู้ดูแลด้วย Firebase Admin SDK จากเครื่องที่เชื่อถือได้
- เก็บ Service Account JSON นอก Repository ในโฟลเดอร์ส่วนตัวของเครื่อง และห้ามส่งให้ใคร
- หลังตั้ง Claim ให้ผู้ดูแลออกจากระบบและเข้าสู่ระบบใหม่
- Firestore Rules จะตรวจ Claim ที่ฝั่ง Firebase ก่อนอนุญาตให้ดูรายชื่อ เคส หรือเขียน `siteConfig/public`

## 6. สิ่งที่ตัดออกเพื่อไม่ให้ต้องใช้ Blaze
- ลบบล็อก `functions` ออกจาก `firebase.json` แล้ว (โฟลเดอร์ `functions/` ยังเก็บไว้เป็นตัวเลือกหากอัปเกรดเป็น Blaze ในอนาคต)
- ไม่ต้องรัน `firebase deploy --only functions`
- Audit log เขียนผ่าน Firestore โดยอนุญาตเฉพาะ Admin Claim; บันทึกแบบ append-only ฝั่ง client ได้ แต่ไม่ใช่หลักฐานที่ป้องกันการแก้ไขได้สมบูรณ์เท่า server-side audit บน Cloud Functions

## 7. โควตาฟรีและข้อจำกัด
Firebase Spark มีโควตาฟรีสำหรับ Firestore เช่น 1 GiB storage, 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day และ 10 GiB outbound/month ตามเอกสาร Firebase ปัจจุบัน โควตาอาจเปลี่ยนได้และเมื่อเกินโควตาบางบริการอาจหยุดจนกว่าจะรอบใหม่
Cloudflare Workers Free มีโควตาคำขอ 100,000 ครั้งต่อวันตามเอกสารปัจจุบัน
OpenAI API คิดค่าใช้จ่ายแยกจาก ChatGPT; หากไม่มีงบ ให้ปิดการเรียก OpenAI API และใช้เฉพาะส่วนที่ไม่เรียก API จนกว่าจะมีงบหรือเครดิตที่ได้รับอนุมัติ

## 8. ความปลอดภัยและการเปิดใช้งาน
- ห้ามใส่ OpenAI API Key, Service Account JSON, รหัสผ่าน หรือข้อมูลผู้ใช้ใน GitHub; `OPENAI_API_KEY` ต้องอยู่ใน Cloudflare Worker Secret เท่านั้น
- จำกัด Browser Firebase API Key ใน Google Cloud Console → APIs & Services → Credentials:
  - Website restrictions: `https://chok-2010.github.io/*` (และ `http://localhost/*` สำหรับทดสอบ)
  - API restrictions: Identity Toolkit API, Token Service API, Cloud Firestore API
- ไดอารี่ส่วนตัวและภาพวาดอ่านได้เฉพาะเจ้าของบัญชีผ่าน Firestore Rules
- ทีมดูแลอ่านได้เฉพาะข้อมูลโปรไฟล์พื้นฐานและเคสที่ผู้ใช้ส่งและยินยอมแชร์ ไม่เปิดอ่านไดอารี่หรือประวัติแชต AI
- ผู้ใช้ต้องเข้าสู่ระบบและบันทึกความยินยอมใช้ AI ในหน้า AI; การส่งข้อมูลอารมณ์ ผลแบบทดสอบ และขวดระบายใจต้องเลือกอนุญาตแยกประเภท และปิดไว้เป็นค่าเริ่มต้น
- AI จะยังปฏิเสธคำขอจนกว่า `guardianAiConsentStatus` ในโปรไฟล์จะเป็น `verified`; ผู้ดูแลต้องยืนยันจากการตรวจสอบผู้ปกครองผ่านช่องทางแยกจริง ห้ามกดยืนยันจากการติ๊กช่องหรือคำบอกของสมาชิกเพียงอย่างเดียว
- ผู้ดูแลเปลี่ยนสถานะนี้ได้ในหน้า Admin → สมาชิก; ระบบบันทึก UID ผู้ตรวจและเวลาในโปรไฟล์ พร้อม audit log
- ผู้ใช้ลบบัญชีได้ที่โปรไฟล์ → บัญชีและความปลอดภัย → ลบบัญชีและข้อมูลทั้งหมด ต้องยืนยันรหัสผ่านปัจจุบัน; ฟังก์ชันลบเอกสาร private, ภาพวาด, เคสของเจ้าของ และโปรไฟล์ก่อนลบบัญชี Firebase
- ประกาศความเป็นส่วนตัว (`privacy-notice.html`) อธิบายการใช้ Firebase, Cloudflare Worker, OpenAI, การเลือกแชร์ข้อมูล และการลบบัญชีแล้ว แต่ผู้รับผิดชอบโครงการ/ผู้ใหญ่ที่เกี่ยวข้องยังควรทบทวนให้ตรงกับการดำเนินงานและกฎหมายก่อนใช้กับผู้ใช้จริง
- `firebase-config.js` ตั้ง `JAIOON_PRIVACY_NOTICE_PUBLISHED=true` อยู่ในขณะนี้ ซึ่งเปิดให้สมัครสมาชิก; ค่านี้เป็นเพียงสวิตช์ของหน้าเว็บ ไม่ใช่การรับรองว่าผ่านการตรวจสอบทางกฎหมาย หากยังไม่พร้อม ให้ตั้งเป็น `false` เพื่อหยุดการสมัคร
- หลังแก้ `firestore.rules` ต้อง deploy rules รุ่นใหม่ก่อนฟังก์ชันลบบัญชีและอนุมัติผู้ปกครองจึงจะทำงานได้:
  ```bash
  firebase deploy --project tp-4-5 --only firestore:rules
  ```
- หลังแก้ Worker ต้อง deploy อีกครั้งด้วย `npx wrangler deploy`; AI จะยังไม่เปิดจนกว่าจะตั้ง Secret, ตั้ง `FIREBASE_PROJECT_ID`, deploy Worker และอนุมัติความยินยอมของบัญชี
