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
6. ตรวจว่า Firebase project ยังคงอยู่บน Spark plan
7. หลังอัปเดตโค้ดทุกครั้ง ให้ Deploy Rules และ Indexes ก่อนทดสอบฟังก์ชันใหม่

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

## 5. เผยแพร่การตั้งค่าเว็บไซต์ส่วนกลาง
1. เข้าสู่ระบบด้วยบัญชีที่ได้รับ Custom Claim `admin=true`
2. เปิดศูนย์จัดการ → ภาพรวมเว็บไซต์
3. กด “เผยแพร่เว็บไซต์” เพื่อบันทึกการตั้งค่า บทความ เกม และเนื้อหาส่วนกลางลง `siteConfig/public`
4. ผู้ใช้ทั่วไปอ่านเอกสารนี้ได้ แต่แก้ไขไม่ได้ตาม Firestore Rules
5. รูปภาพที่อัปโหลดเป็น Data URL จำกัดขนาดต่อไฟล์ 100 KB และเอกสารรวมต้องไม่เกินขนาดที่เว็บไซต์ตรวจไว้ หากมีภาพจำนวนมากให้ใช้ URL ภาพที่ได้รับอนุญาตแทน

## 6. ตั้งค่า Cloudflare Worker สำหรับ AI
1. Deploy ไฟล์ `worker-openai-jai-oon.js` เป็น Cloudflare Worker
2. คง `AI_ENABLED=false` ใน `wrangler.jsonc` ไว้ก่อน ยังไม่ต้องตั้ง `OPENAI_API_KEY`; เมื่อผู้รับผิดชอบอนุมัติให้เปิด AI แล้วจึงตั้ง Secret นี้ใน Worker Settings → Variables and Secrets
3. ตั้ง Variables `FIREBASE_PROJECT_ID=tp-4-5`, `ALLOWED_ORIGIN=https://chok-2010.github.io`, `OPENAI_MODEL=gpt-6-luna`, `AI_ENABLED=false`
4. ใน Cloudflare Dashboard เปิด Worker → Settings → Bindings → Add binding → Rate limiting
5. ตั้งชื่อ binding เป็น `AI_USER_RATE_LIMITER`, เลือก Namespace ID เป็นเลขจำนวนเต็มที่ยังไม่ใช้ในบัญชีของคุณ และกำหนด 5 requests ต่อ 60 วินาที
6. Worker จะใช้ Firebase UID ที่ตรวจสอบแล้วเป็น key; ไม่ใช้ IP ร่วมของโรงเรียน/เครือข่ายเป็นตัวจำกัดบัญชี
7. บันทึก URL Worker ในหลังบ้าน → AI แล้วกดทดสอบขณะล็อกอินเป็นผู้ดูแล
8. ผู้ใช้ต้องล็อกอินก่อนใช้ AI; Worker ตรวจ Firebase ID Token และปฏิเสธคำขอที่ไม่มี Token หรือไม่ผ่าน Rate Limit

**ข้อจำกัด:** Cloudflare Rate Limiting เป็นการจำกัดโดยประมาณแยกตาม Edge Location ไม่ใช่ระบบคิดค่าใช้จ่ายแบบยอดรวมรายเดือน และไม่รับประกันว่าจะหยุดค่าใช้จ่าย OpenAI ได้ที่ 50 บาทพอดี ต้องเฝ้าดู Usage/Billing ของ OpenAI และปิด AI Backend เมื่อไม่ต้องการให้เกิดค่าใช้จ่ายเพิ่ม

**ค่าเริ่มต้นด้านความปลอดภัย:** `AI_ENABLED=false` ใน `wrangler.jsonc` จงใจปิดการสนทนาไว้ และ Health check จะตรวจการตั้งค่าโดยไม่เรียก OpenAI จึงไม่เสียค่า API ในขณะที่ยังปิดอยู่ การเปิดแชตต้องผ่านทั้งสองเงื่อนไข:
- ผู้ควบคุมข้อมูลอนุมัติประกาศความเป็นส่วนตัวและขั้นตอนยินยอมสำหรับ AI แล้ว
- ผู้รับผิดชอบตรวจเอกสารความยินยอมของบัญชีนั้นแล้วจึงตั้ง Custom Claim `aiConsentVerified=true` ด้วย Admin SDK เท่านั้น ห้ามตั้ง Claim จากหน้าเว็บหรือถือว่าการติ๊ก Checkbox เป็นหลักฐานยืนยันผู้ปกครอง

### ตั้ง Custom Claim ยืนยันความยินยอม AI (ผู้รับผิดชอบเท่านั้น)
1. ผู้รับผิดชอบติดตั้ง dependency ในโฟลเดอร์ `functions` ด้วย `npm install`.
2. เก็บ Service Account JSON ไว้นอก Repository และตั้งตัวแปร `GOOGLE_APPLICATION_CREDENTIALS` ให้ชี้ไปยังไฟล์นั้น
3. ใช้ UID ของบัญชีที่ตรวจหลักฐานแล้ว: `node scripts/set-ai-consent-claim.js FIREBASE_AUTH_UID grant` (ทำงานจากโฟลเดอร์ `functions`)
4. หลังตั้ง Claim ให้สมาชิกออกจากระบบและเข้าสู่ระบบใหม่เพื่อรับ ID Token ชุดใหม่
5. เมื่อถอนความยินยอมหรือหมดสิทธิ ให้ใช้คำสั่ง `node scripts/set-ai-consent-claim.js FIREBASE_AUTH_UID revoke` และให้ผู้ใช้เข้าสู่ระบบใหม่
6. เปิด `AI_ENABLED=true` ใน `wrangler.jsonc` เฉพาะเมื่อขั้นตอนด้านบนพร้อมแล้ว และ Deploy Worker ใหม่

Rate Limit ต้องใช้ Namespace ID ที่เป็นเลขจำนวนเต็มบวกและไม่ซ้ำกับ Binding อื่นในบัญชี Cloudflare ของคุณ เปลี่ยนค่า `namespace_id` ใน `wrangler.jsonc` ก่อน Deploy และใช้ Wrangler อย่างน้อยเวอร์ชัน 4.36.0


**ตัวเลือก Deploy ด้วย Wrangler (ใช้ไฟล์ที่เตรียมไว้ใน Repository)**
1. เปิดไฟล์ `wrangler.jsonc` แล้วเปลี่ยนค่า `namespace_id` ให้เป็นเลขจำนวนเต็มที่ไม่ซ้ำกับ Rate Limit namespace อื่นในบัญชี Cloudflare ของคุณ
2. เปิด PowerShell ในโฟลเดอร์ Repository แล้วติดตั้ง Wrangler 4.36.0 หรือใหม่กว่า: `npm install --save-dev wrangler@latest`
3. ล็อกอินและ Deploy: `npx wrangler login` แล้ว `npx wrangler deploy`
4. ตั้ง API Key แบบ Secret: `npx wrangler secret put OPENAI_API_KEY` แล้วกรอกค่าใน prompt ที่ Wrangler เปิดให้ ห้ามวาง API Key ในไฟล์หรือ GitHub
5. หลัง Deploy ตรวจให้แน่ใจว่า URL Worker ที่ได้ถูกบันทึกในหน้า Admin → AI


## 7. สิ่งที่ตัดออกเพื่อไม่ให้ต้องใช้ Blaze
- ไม่ต้อง Deploy โฟลเดอร์ `functions/`
- ไม่ต้องรัน `firebase deploy --only functions`
- Audit log เขียนผ่าน Firestore โดยอนุญาตเฉพาะ Admin Claim; บันทึกแบบ append-only ฝั่ง client ได้ แต่ไม่ใช่หลักฐานที่ป้องกันการแก้ไขได้สมบูรณ์เท่า server-side audit บน Cloud Functions

## 8. โควตาฟรีและข้อจำกัด
โควตาของ Firebase Spark และ Cloudflare Workers เปลี่ยนแปลงได้ ให้ตรวจค่าใช้จ่ายและ Usage จาก Console ของผู้ให้บริการก่อนเปิดใช้จริง
OpenAI API คิดค่าใช้จ่ายแยกจาก ChatGPT; หากไม่มีงบ ให้ไม่กำหนด Worker URL หรือปิด AI Backend

## 9. ความปลอดภัยและการเปิดใช้งาน
- ห้ามใส่ OpenAI API Key, Service Account JSON, รหัสผ่าน หรือข้อมูลนักเรียนใน GitHub
- ไดอารี่ส่วนตัวอ่านได้เฉพาะเจ้าของบัญชี
- ทีมดูแลอ่านได้เฉพาะเคสที่ผู้ใช้ส่งและยินยอมแชร์
- การแชร์กับผู้ปกครองต้องยินยอมแยกต่างหาก
- ประกาศความเป็นส่วนตัวต้องกรอกผู้ควบคุมข้อมูล ช่องทางติดต่อ วัตถุประสงค์ ระยะเวลาเก็บรักษา และวิธีใช้สิทธิให้ครบ
- คง `JAIOON_PRIVACY_NOTICE_PUBLISHED=false` จนกว่าจะตรวจสอบและอนุมัติประกาศและขั้นตอนความยินยอมของผู้ใช้ที่เป็นผู้เยาว์แล้ว
- ทดสอบสิทธิ์ด้วยบัญชีทดสอบแยกกันก่อนรับข้อมูลจริง


## 10. ข้อจำกัดที่ยังต้องจัดการก่อนเปิดใช้งานสาธารณะ
- `privacy-notice.html` ยังเป็นฉบับร่าง และ `JAIOON_PRIVACY_NOTICE_PUBLISHED` ต้องคงเป็น `false` จนกว่าจะได้รับการตรวจสอบและอนุมัติ
- ยังไม่มีการกู้คืนบัญชีอัตโนมัติ เนื่องจากชื่อผู้ใช้ถูกแปลงเป็นอีเมลภายในระบบ; ผู้ใช้ที่ยังล็อกอินได้สามารถเปลี่ยนรหัสผ่านโดยยืนยันรหัสผ่านเดิม
- ระบบสนทนาเคสช่วยเหลือเป็นข้อความภายในเว็บไซต์ ยังไม่มีอีเมลหรือ Push Notification
- การขอลบข้อมูลทั้งบัญชีต้องดำเนินการตามขั้นตอนที่ผู้ควบคุมข้อมูลประกาศไว้ ยังไม่ใช่ปุ่มลบบัญชีแบบทำลายข้อมูลทุกคอลเลกชันอัตโนมัติ
- การลบประวัติอารมณ์/แบบสำรวจ/ข้อความในขวดจะลบเอกสารไดอารี่บน Cloud และข้อมูลในอุปกรณ์ ส่วนแกลเลอรีภาพวาดจัดการแยกต่างหาก
