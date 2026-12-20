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
- index.html — หน้าเว็บและส่วนติดต่อหลัก
- support-chat.js — ระบบสนทนาต่อเนื่องในเคสช่วยเหลือ
- firebase-config.js — Firebase Web App configuration
- firestore.rules — กฎความปลอดภัย Firestore สำหรับข้อมูลส่วนตัว การตั้งค่าส่วนกลาง และข้อความในเคส
- firestore.indexes.json — ดัชนี Firestore
- firebase.json — ค่าตั้งต้น Firebase CLI
- functions/ — ตัวอย่าง Cloud Function (ไม่จำเป็นสำหรับโหมด Spark)
- privacy-notice.html — ประกาศความเป็นส่วนตัวฉบับร่าง
- worker-openai-jai-oon.js — Worker สำหรับเรียก OpenAI API โดยตรวจ Firebase ID Token และ Rate Limit
- wrangler.jsonc — ค่าตั้งต้นสำหรับ Deploy Worker ผ่าน Wrangler (ต้องตรวจ namespace_id ก่อนใช้)
- scripts/validate-source.js — ตรวจ syntax และโครงสร้างก่อนเผยแพร่

## ตั้งค่า Firebase ก่อนเปิดรับข้อมูลจริง
1. สร้าง Firebase Web App ใน Firebase Console
2. แทนค่า PASTE_* ใน firebase-config.js ด้วยค่าจาก Firebase Web App
3. เปิด Authentication → Email/Password
4. สร้าง Firestore Database
5. ตรวจ privacy-notice.html เติมชื่อผู้ควบคุมข้อมูล ช่องทางติดต่อ และระยะเวลาเก็บรักษาให้ครบ
6. คง JAIOON_PRIVACY_NOTICE_PUBLISHED เป็น false จนกว่าประกาศจะได้รับการตรวจสอบและเผยแพร่จริง
7. Deploy Firestore Rules และ indexes ตาม README-SETUP.md
8. กำหนด Custom Claim admin=true ให้บัญชีผู้ดูแลผ่านเครื่องมือฝั่งเซิร์ฟเวอร์ที่ปลอดภัยเท่านั้น
9. เข้าหลังบ้านด้วยบัญชีผู้ดูแล แล้วกด “เผยแพร่เว็บไซต์” เพื่อสร้าง/อัปเดต `siteConfig/public` ให้ผู้ใช้อุปกรณ์อื่นเห็นเนื้อหาเดียวกัน

## ตั้งค่า Cloudflare Worker
- Secret: `OPENAI_API_KEY` = API Key ของ OpenAI Project ที่ได้รับอนุญาต (ต้องตั้งเมื่อจะเปิด AI เท่านั้น; ขณะ `AI_ENABLED=false` ยังไม่ต้องมี Key)
- Variable: `FIREBASE_PROJECT_ID` = `tp-4-5`
- Variable: `ALLOWED_ORIGIN` = `https://chok-2010.github.io`
- Variable: `OPENAI_MODEL` = `gpt-6-luna`
- Variable: `AI_ENABLED` = `false` เป็นค่าเริ่มต้น ระบบแชตจะไม่เรียก OpenAI จนกว่าผู้รับผิดชอบอนุมัติและเปิดใช้เอง
- Binding: `AI_USER_RATE_LIMITER` = Rate Limiting binding จำกัด 5 คำขอต่อ UID ต่อ 60 วินาที
- Deploy Worker แล้วนำ URL ไปตั้งในเมนูผู้ช่วย AI ของเว็บไซต์
- ต้องส่ง Firebase ID Token ใน Authorization header; Worker จะปฏิเสธคำขอที่ไม่ผ่านการยืนยันตัวตน
- ก่อนเปิดแชตจริง บัญชีสมาชิกต้องได้รับ Custom Claim `aiConsentVerified=true` หลังผู้รับผิดชอบตรวจหลักฐานความยินยอมผ่านเครื่องมือฝั่งเซิร์ฟเวอร์เท่านั้น
- Worker จะไม่เรียก OpenAI ระหว่างทดสอบ Backend เมื่อ `AI_ENABLED=false`

## ข้อควรระวัง
- ห้าม commit OpenAI API Key, service-account JSON หรือรหัสผ่านใด ๆ ลง GitHub
- Firebase Web API Key เป็น public app config แต่ต้องป้องกันข้อมูลด้วย Firestore Rules
- ไดอารี่ส่วนตัวของสมาชิกให้อ่านได้เฉพาะเจ้าของบัญชี
- ผู้ดูแลเห็นเฉพาะเคสที่สมาชิกส่งให้ทีมดูแลโดยสมัครใจ
- การแชร์กับผู้ปกครองต้องใช้ความยินยอมแยกต่างหาก
- Rate Limit ของ Cloudflare เป็นขีดจำกัดโดยประมาณแยกตาม Edge Location ไม่ใช่เพดานค่าใช้จ่ายรายเดือนที่รับประกันได้ ต้องติดตามค่าใช้จ่าย OpenAI แยกต่างหาก
- ระบบแชตช่วยเหลือทำงานภายในเว็บไซต์ ยังไม่มีการส่งอีเมลแจ้งสมาชิก
- ระบบบัญชีรองรับการเปลี่ยนรหัสผ่านเมื่อรู้รหัสผ่านเดิม แต่ยังไม่มีระบบกู้คืนรหัสผ่านอัตโนมัติ
- อย่าเปิดรับสมาชิกจริงจนกว่าประกาศความเป็นส่วนตัว กระบวนการยินยอม และแผนรับมือเหตุเร่งด่วนจะได้รับการตรวจสอบโดยผู้รับผิดชอบ
