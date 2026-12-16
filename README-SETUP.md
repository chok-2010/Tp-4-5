# คู่มือติดตั้งใจอุ่น Tp-4-5

## A. เผยแพร่หน้าเว็บไซต์
1. เปิด Repository `chok-2010/Tp-4-5`
2. ไปที่ Settings → Pages
3. ใน Build and deployment เลือก Source = Deploy from a branch
4. เลือก Branch = main และ Folder = /(root)
5. กด Save
6. เมื่อ GitHub แจ้งว่าเผยแพร่แล้ว ให้เปิด https://chok-2010.github.io/Tp-4-5/

## B. ตั้งค่า Firebase
1. เปิด Firebase Console และเลือกโปรเจกต์ของใจอุ่น
2. เพิ่ม Web App แล้วคัดลอก Firebase Web App config
3. เปิดไฟล์ firebase-config.js ใน Repository แล้วแทนค่า PASTE_* ด้วยค่าจาก Firebase
4. เปิด Authentication → Sign-in method → Email/Password
5. สร้าง Firestore Database
6. ใน Firebase Console → Firestore → Rules ให้ Publish เนื้อหาจาก firestore.rules
7. ติดตั้ง Firebase CLI ในเครื่องผู้ดูแล แล้วรัน firebase login และ firebase use <PROJECT_ID>
8. จากโฟลเดอร์โปรเจกต์ รัน firebase deploy --only firestore:rules,firestore:indexes,functions

## C. กำหนดผู้ดูแล
1. ให้ผู้ดูแลสมัครบัญชีผ่านหน้าเว็บไซต์ก่อน
2. ใช้ขั้นตอน set-admin-claim.js จากเครื่องที่เชื่อถือได้เท่านั้น
3. ใช้ Service Account ที่เก็บไว้ในเครื่องผู้ดูแลอย่างปลอดภัย ห้ามอัปโหลด JSON นี้ขึ้น GitHub
4. กำหนด Custom Claim admin=true ให้ UID ของบัญชีผู้ดูแล
5. ให้ผู้ดูแลออกจากระบบและเข้าสู่ระบบใหม่เพื่อรับ ID token ที่มี Claim ล่าสุด

## D. ตั้งค่า Cloudflare Worker สำหรับ AI
Worker URL ที่ใช้อยู่ให้ตรวจจาก Cloudflare Dashboard > Workers & Pages > tp-2568
ตั้งค่าใน Worker:
- Secret OPENAI_API_KEY = API Key จาก OpenAI Project ที่ได้รับอนุญาต
- Variable ALLOWED_ORIGIN = https://chok-2010.github.io
- Variable OPENAI_MODEL = gpt-6-luna (หรือ Model ID ที่มีสิทธิ์ใช้ใน API Project)
จากนั้น Deploy และในเว็บไซต์ให้ตั้ง Worker URL ในหลังบ้าน > ผู้ช่วย AI

## E. ก่อนเปิดรับสมาชิกจริง
- เติมข้อมูลผู้ควบคุมข้อมูล ช่องทางติดต่อ ระยะเวลาเก็บ และขั้นตอนใช้สิทธิใน privacy-notice.html
- ให้ผู้รับผิดชอบ/โรงเรียนตรวจสอบประกาศความเป็นส่วนตัวและกระบวนการยินยอมของผู้เยาว์
- คง JAIOON_PRIVACY_NOTICE_PUBLISHED=false ไว้จนกว่าข้อความจะครบและได้รับอนุมัติ
- ทดสอบสิทธิ์ผู้ใช้ทั่วไปและผู้ดูแลด้วยบัญชีทดสอบแยกกัน
- ตรวจว่าไดอารี่ส่วนตัวอ่านได้เฉพาะเจ้าของบัญชี และเคสช่วยเหลือเข้าถึงได้ตามความยินยอม
- ตั้งงบประมาณและการแจ้งเตือนค่าใช้จ่ายของ Firebase และ OpenAI ก่อนเปิดสาธารณะ

## ความปลอดภัย
ห้ามนำ OpenAI API Key, Firebase Service Account JSON, รหัสผ่าน หรือข้อมูลนักเรียนไปใส่ใน Repository สาธารณะหรือส่งในแชต
