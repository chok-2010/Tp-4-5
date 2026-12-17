# คู่มือติดตั้งใจอุ่น Tp-4-5 — โหมดฟรี Firebase Spark

## โหมดนี้ไม่ต้องผูกบัตร
- GitHub Pages สำหรับ Repository สาธารณะ: ใช้โฮสต์หน้าเว็บ
- Firebase Spark: Email/Password Authentication และ Cloud Firestore ภายในโควตาฟรี
- Cloudflare Workers Free: ใช้เป็นตัวกลาง AI ได้ภายในโควตาฟรี แต่การเรียก OpenAI API ยังมีค่าใช้จ่ายแยก
- **ไม่ต้อง Deploy Cloud Functions** ในโหมด Spark นี้ เพราะระบบ Audit หลังบ้านปรับให้เขียนบันทึกผ่าน Firestore Rules แล้ว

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
4. เปิด Firestore → Rules แล้ว Publish เนื้อหาในไฟล์ `firestore.rules`
5. ติดตั้ง Indexes ตาม `firestore.indexes.json` ด้วย Firebase CLI
6. ตรวจว่า Firebase project ยังคงอยู่บน Spark plan ไม่ต้องเพิ่ม Billing เพื่อ Deploy Functions

## 3. ติดตั้ง Firebase CLI (ทำบนเครื่องผู้ดูแล)
ติดตั้ง Node.js LTS แล้วเปิด PowerShell ในโฟลเดอร์โปรเจกต์ จากนั้น:
```bash
npm install -g firebase-tools
firebase login
firebase projects:list
firebase deploy --project tp-4-5 --only firestore:rules,firestore:indexes
```

## 4. กำหนดสิทธิ์ผู้ดูแล (ทำครั้งเดียว)
- ให้ผู้ดูแลสมัครบัญชีทดสอบผ่านเว็บไซต์หลังจากประกาศความเป็นส่วนตัวได้รับการตรวจสอบและเปิดใช้แล้ว
- กำหนด Firebase Custom Claim `admin=true` ให้ UID ของบัญชีผู้ดูแลด้วย Firebase Admin SDK จากเครื่องที่เชื่อถือได้
- เก็บ Service Account JSON นอก Repository ในโฟลเดอร์ส่วนตัวของเครื่อง และห้ามส่งให้ใคร
- หลังตั้ง Claim ให้ผู้ดูแลออกจากระบบและเข้าสู่ระบบใหม่
- Firestore Rules จะตรวจ Claim ที่ฝั่ง Firebase ก่อนอนุญาตให้ดูรายชื่อหรือเคส

## 5. สิ่งที่ตัดออกเพื่อไม่ให้ต้องใช้ Blaze
- ไม่ต้อง Deploy โฟลเดอร์ `functions/`
- ไม่ต้องรัน `firebase deploy --only functions`
- Audit log เขียนผ่าน Firestore โดยอนุญาตเฉพาะ Admin Claim; บันทึกแบบ append-only ฝั่ง client ได้ แต่ไม่ใช่หลักฐานที่ป้องกันการแก้ไขได้สมบูรณ์เท่า server-side audit บน Cloud Functions

## 6. โควตาฟรีและข้อจำกัด
Firebase Spark มีโควตาฟรีสำหรับ Firestore เช่น 1 GiB storage, 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day และ 10 GiB outbound/month ตามเอกสาร Firebase ปัจจุบัน โควตาอาจเปลี่ยนได้และเมื่อเกินโควตาบางบริการอาจหยุดจนกว่าจะรอบใหม่
Cloudflare Workers Free มีโควตาคำขอ 100,000 ครั้งต่อวันตามเอกสารปัจจุบัน
OpenAI API คิดค่าใช้จ่ายแยกจาก ChatGPT; หากไม่มีงบ ให้ปิดการเรียก OpenAI API และใช้เฉพาะส่วนที่ไม่เรียก API จนกว่าจะมีงบหรือเครดิตที่ได้รับอนุมัติ

## 7. ความปลอดภัยและการเปิดใช้งาน
- ห้ามใส่ OpenAI API Key, Service Account JSON, รหัสผ่าน หรือข้อมูลนักเรียนใน GitHub
- ไดอารี่ส่วนตัวอ่านได้เฉพาะเจ้าของบัญชี
- ทีมดูแลอ่านได้เฉพาะเคสที่ผู้ใช้ส่งและยินยอมแชร์
- การแชร์กับผู้ปกครองต้องยินยอมแยกต่างหาก
- ประกาศความเป็นส่วนตัวต้องกรอกผู้ควบคุมข้อมูล ช่องทางติดต่อ วัตถุประสงค์ ระยะเวลาเก็บรักษา และวิธีใช้สิทธิให้ครบ
- คง `JAIOON_PRIVACY_NOTICE_PUBLISHED=false` จนกว่าจะตรวจสอบและอนุมัติประกาศและขั้นตอนความยินยอมของผู้ใช้ที่เป็นผู้เยาว์แล้ว
- ทดสอบสิทธิ์ด้วยบัญชีทดสอบแยกกันก่อนรับข้อมูลจริง
