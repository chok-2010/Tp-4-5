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
- index.html — เว็บไซต์ใจอุ่น V14 พร้อม Member Care
- firebase-config.js — Firebase Web App configuration (มี placeholder)
- firestore.rules — กฎความปลอดภัย Firestore
- firestore.indexes.json — ดัชนีสำหรับคำขอช่วยเหลือ
- firebase.json — ค่าตั้งต้น Firebase CLI
- functions/ — Cloud Function สำหรับบันทึกการกระทำของผู้ดูแล
- privacy-notice.html — ประกาศความเป็นส่วนตัวฉบับร่าง
- worker-openai-jai-oon.js — Worker สำหรับเรียก OpenAI API (ต้องตั้ง Secret ใน Cloudflare)

## ตั้งค่า Firebase ก่อนเปิดรับข้อมูลจริง
1. สร้าง Firebase Web App ใน Firebase Console
2. แทนค่า PASTE_* ใน firebase-config.js ด้วยค่าจาก Firebase Web App
3. เปิด Authentication → Email/Password
4. สร้าง Firestore Database
5. ตรวจ privacy-notice.html เติมชื่อผู้ควบคุมข้อมูล ช่องทางติดต่อ และระยะเวลาเก็บรักษาให้ครบ
6. คง JAIOON_PRIVACY_NOTICE_PUBLISHED เป็น false จนกว่าประกาศจะได้รับการตรวจสอบและเผยแพร่จริง
7. Deploy Rules, indexes และ Functions ตาม README-SETUP.md
8. กำหนด Custom Claim admin=true ให้บัญชีผู้ดูแลผ่านเครื่องมือฝั่งเซิร์ฟเวอร์ที่ปลอดภัยเท่านั้น

## ตั้งค่า Cloudflare Worker
- Secret: OPENAI_API_KEY = API Key ของ OpenAI Project ที่ได้รับอนุญาต
- Variable: ALLOWED_ORIGIN = https://chok-2010.github.io
- Variable: OPENAI_MODEL = gpt-6-luna (เลือก Model ID ที่ API Project ใช้งานได้)
- Deploy Worker แล้วนำ URL ของ Worker ไปตั้งในเมนูผู้ช่วย AI ของเว็บไซต์

## ข้อควรระวัง
- ห้าม commit OpenAI API Key, service-account JSON หรือรหัสผ่านใด ๆ ลง GitHub
- Firebase Web API Key เป็น public app config แต่ต้องป้องกันข้อมูลด้วย Firestore Rules
- ไดอารี่ส่วนตัวของสมาชิกให้อ่านได้เฉพาะเจ้าของบัญชี
- ผู้ดูแลเห็นเฉพาะเคสที่สมาชิกส่งให้ทีมดูแลโดยสมัครใจ
- การแชร์กับผู้ปกครองต้องใช้ความยินยอมแยกต่างหาก
- อย่าเปิดรับสมาชิกจริงจนกว่าประกาศความเป็นส่วนตัว กระบวนการยินยอม และแผนรับมือเหตุเร่งด่วนจะได้รับการตรวจสอบโดยผู้รับผิดชอบ
