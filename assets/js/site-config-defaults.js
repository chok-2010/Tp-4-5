/*
 * Shared public site configuration defaults & helpers for Jai-Oon.
 * Loaded by both index.html (read-only public site) and admin.html (standalone Admin Portal).
 * Never store passwords, hashes, API keys, or secrets in this file.
 */
(function () {
  window.JAIOON_STORAGE_KEYS = {
    CONFIG: 'jaioon_site_config_v3',
    USERS: 'jaioon_users_v3',
    SESSION: 'jaioon_session_v3',
    THEME: 'jaioon_theme_v3',
    SFX: 'jaioon_sfx_v3',
    ADMIN_LOCK: 'jaioon_staff_lock_v6'
  };

  window.JAIOON_DEFAULT_CONFIG = {
    siteTitle: 'ใจอุ่น (Jai-Oon)',
    siteSubtitle: 'พื้นที่บันทึกความรู้สึกสำหรับวัยเรียน',
    brandLogo: '☁️',
    heroHeading: 'วันนี้ใจของเธอเป็นยังไงบ้าง?',
    announcement: 'ค่อย ๆ สำรวจความรู้สึกของตัวเองได้ตามจังหวะ ไม่จำเป็นต้องตอบทุกข้อในครั้งเดียว',
    primaryColor: '#D96393',
    secondaryColor: '#F09B78',
    radius: 22,
    cardStyle: 'glass',
    cloudStyle: 'cute',
    cloudOpacity: 80,
    cloudImgUrl: '',
    mascotImgUrl: '',
    sections: { hero: true, mood: true, sound: true, dailyCard: true, quickTests: true },
    systemControl: {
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
    },
    aiName: 'น้องใจอุ่น AI',
    aiPersona: 'คุณคือเพื่อนรับฟังที่อบอุ่น อ่อนโยน เข้าใจวัยเรียน ไม่ตัดสิน ใช้ภาษาสุภาพเป็นกันเอง และคอยให้กำลังใจพร้อมคำแนะนำที่ทำได้จริง',
    aiSafetyEmail: '',
    aiProxyUrl: String(window.JAIOON_AI_PROXY_URL || ''),
    customQuotes: [
      'เธอทำดีที่สุดแล้วในวันนี้ พักหายใจสักนิดนะ 💛',
      'ไม่จำเป็นต้องเก่งทุกวัน แค่ผ่านวันนี้ไปได้ก็เก่งมากแล้ว 🌱',
      'ความเหนื่อยไม่ได้แปลว่าอ่อนแอ มันแปลว่าเธอกำลังพยายามอยู่',
      'ท้องฟ้ายังมีวันครึ้ม ใจคนเราก็มีวันล้าได้เหมือนกันนะ ☁️',
      'เรื่องที่หนักวันนี้ วันหนึ่งจะกลายเป็นแค่เรื่องเล่าที่เราผ่านมาได้',
      'อนุญาตให้ตัวเองพักโดยไม่รู้สึกผิดบ้างก็ได้นะ ☕',
      'คะแนนสอบไม่ได้วัดคุณค่าความเป็นคนของเธอเลยแม้แต่นิดเดียว ✨',
      'ถ้าวันนี้เดินไม่ไหว นั่งพักข้างทางก่อน เดี๋ยวค่อยเดินต่อก็ได้',
      'ขอบคุณที่ยังตื่นมาสู้กับวันนี้อีกครั้งนะ 🌻',
      'เธอยังมีเวลาเติบโตอีกเยอะ ไม่ต้องรีบวิ่งแซงใครหรอก',
      'ร้องไห้บ้างก็ได้ น้ำตาคือวิธีที่ร่างกายช่วยระบายความตึงเครียด 💧',
      'การขอความช่วยเหลือคือความกล้าหาญ ไม่ใช่ความอ่อนแอเลย',
      'อย่าลืมดื่มน้ำเปล่าสักแก้ว แล้วคลายไหล่ที่เกร็งอยู่นะ 🫧',
      'โลกนี้โชคดีที่มีเธออยู่ตรงนี้นะ 🌿',
      'พรุ่งนี้คือหน้ากระดาษใหม่ เริ่มต้นเบาๆ กันใหม่ได้เสมอ 📖',
      'ความรู้สึกแย่ๆ จะไม่อยู่กับเธอตลอดไป เดี๋ยวมันจะค่อยๆ จางลง',
      'ภูมิใจในก้าวเล็กๆ ของตัวเองด้วยนะ ถึงจะก้าวแค่ครึ่งก้าวก็เถอะ 🐾',
      'เธอไม่จำเป็นต้องแบกความคาดหวังของทุกคนไว้คนเดียว',
      'คืนนี้ขอให้หลับสบาย ทิ้งเรื่องกังวลไว้หน้าห้องนอนนะ 🌙',
      'เราอยู่ตรงนี้เป็นกำลังใจให้เธอเสมอเลยนะ น้องอุ่นใจคอนเฟิร์ม! 💚'
    ],
    customArticles: [
      {
        id: 'art1', cat: 'การเรียน', emoji: '🔥', time: '3 นาที',
        title: 'วิธีรับมือภาวะหมดไฟจากการเรียน (Academic Burnout)',
        body: 'ภาวะหมดไฟไม่ได้เกิดจากความขี้เกียจ แต่เกิดจากการที่สมองและใจใช้งานหนักต่อเนื่องโดยไม่ได้พักอย่างแท้จริง\n\n1. แบ่งงานใหญ่ให้เล็กลง: ใช้กฎ 15 นาที ลองทำแค่ 15 นาทีก่อน ถ้าไหวค่อยทำต่อ\n2. แยกเวลาพักให้ชัดเจน: เวลาพักคือพักจริงๆ ไม่แอบรู้สึกผิดระหว่างพัก\n3. ลดการเปรียบเทียบกับเพื่อน: จังหวะการเรียนรู้ของแต่ละคนไม่เท่ากัน\n4. นอนให้พออย่างน้อย 7–8 ชั่วโมง เพราะสมองที่ล้าจะมองทุกอย่างยากเกินจริง'
      },
      {
        id: 'art2', cat: 'อารมณ์', emoji: '🌧️', time: '4 นาที',
        title: 'เศร้าแบบไหนคืออารมณ์ชั่วคราว แบบไหนควรปรึกษาผู้เชี่ยวชาญ?',
        body: 'ความเศร้าเป็นอารมณ์ปกติของมนุษย์เมื่อเจอเรื่องผิดหวัง แต่หากอาการเหล่านี้คงอยู่ต่อเนื่องเกิน 2 สัปดาห์:\n\n• รู้สึกว่างเปล่า เบื่อสิ่งที่เคยชอบทำ\n• นอนไม่หลับหรือหลับมากเกินไปผิดปกติ\n• ไม่มีสมาธิเรียน รู้สึกตัวเองไร้ค่าหรือโทษตัวเองบ่อยๆ\n\nหากตรงหลายข้อ การพูดคุยกับนักจิตวิทยาหรือโทร 1323 อาจช่วยให้มีคนรับฟังและช่วยคิดแนวทางต่อไปได้'
      },
      {
        id: 'art3', cat: 'การนอน', emoji: '🌙', time: '3 นาที',
        title: 'สูตรนอนหลับง่ายสำหรับวัยเรียนที่ชอบคิดฟุ้งซ่านตอนกลางคืน',
        body: 'สมองมักจะเปิดโหมดคิดวนตอนปิดไฟ ลองวิธี Brain Dump ก่อนนอน:\n\n1. เขียนเรื่องที่ค้างคาใจลงใน "ขวดระบายใจ" หรือกระดาษ 5 นาทีก่อนนอน\n2. วางมือถือห่างเตียง 30 นาที ลดแสงสีฟ้า\n3. ฝึกหายใจ 4-4-4 ช้าๆ 5 รอบ เพื่อส่งสัญญาณให้ระบบประสาทเข้าสู่โหมดพักผ่อน'
      },
      {
        id: 'art4', cat: 'เพื่อน', emoji: '💬', time: '3 นาที',
        title: 'เมื่อรู้สึกเข้ากับเพื่อนไม่ได้ หรือโดนกดดันในกลุ่ม',
        body: 'วัยเรียนคือช่วงที่เราอยากมีพื้นที่และได้รับการยอมรับ แต่ความสัมพันธ์ที่ดีไม่ควรทำให้เราต้องฝืนจนเสียตัวตน\n\n• ลองสังเกตว่าอยู่กับใครแล้วเราสบายใจ เป็นตัวของตัวเองได้\n• กล้าปฏิเสธอย่างสุภาพเมื่อไม่อยากทำบางอย่าง\n• เพื่อนสนิทไม่จำเป็นต้องมีเยอะ แค่มี 1–2 คนที่จริงใจ หรือพื้นที่ปลอดภัยสำหรับใจเราก็เพียงพอแล้ว'
      },
      {
        id: 'art5', cat: 'ดูแลใจ', emoji: '🫧', time: '2 นาที',
        title: 'เทคนิคดึงสติ 5-4-3-2-1 หยุดอาการใจสั่นและแพนิคเบื้องต้น',
        body: 'เมื่อเกิดอาการใจเต้นแรง หายใจไม่ทั่วท้อง หรือกังวลเฉียบพลัน ให้ดึงสมองกลับมาอยู่กับปัจจุบันทันที:\n\n• มอง 5 อย่างรอบตัว\n• จับ 4 อย่างที่สัมผัสได้\n• ฟัง 3 เสียงที่ได้ยิน\n• ดม 2 กลิ่นใกล้ตัว\n• บอก 1 คำปลอบโยนให้ตัวเอง\n\nวิธีนี้ช่วยเบรกวงจรความตื่นตระหนกได้ภายใน 2–3 นาที'
      },
      {
        id: 'art6', cat: 'ดูแลใจ', emoji: '🪞', time: '3 นาที',
        title: 'เลิกใจร้ายกับตัวเอง: ฝึกพูดกับตัวเองเหมือนคุยกับเพื่อนรัก',
        body: 'ลองสังเกตดูว่าเวลาเพื่อนทำพลาด เรามักปลอบว่า "ไม่เป็นไร เอาใหม่นะ" แต่เวลาเราทำพลาดเอง เรากลับด่าตัวเองซ้ำๆ\n\nลองเปลี่ยนประโยคในหัว:\n• จาก "เราห่วยจัง" → "เรื่องนี้ยากจัง แต่เรากำลังค่อยๆ เรียนรู้อยู่"\n• จาก "ทำไมทำไม่ได้สักที" → "วันนี้เหนื่อยแล้ว พักก่อนแล้วค่อยลองใหม่"'
      }
    ],
    customGames: [],
    customMemoryCards: []
  };

  window.jaioonMergeConfig = function (saved) {
    const def = window.JAIOON_DEFAULT_CONFIG;
    const src = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    const merged = {
      ...JSON.parse(JSON.stringify(def)),
      ...src,
      siteSubtitle: src.siteSubtitle === 'พื้นที่บันทึกความรู้สึกสำหรับวัยเรียน' ? def.siteSubtitle : (src.siteSubtitle || def.siteSubtitle),
      announcement: src.announcement === 'ค่อย ๆ สำรวจความรู้สึกของตัวเองได้ตามจังหวะ ไม่จำเป็นต้องตอบทุกข้อในครั้งเดียว' ? def.announcement : (src.announcement || def.announcement),
      brandLogo: src.brandLogo === '🌱' || !src.brandLogo ? def.brandLogo : src.brandLogo,
      primaryColor: (!src.primaryColor || src.primaryColor === '#6FA88B' || src.primaryColor === '#448268') ? def.primaryColor : src.primaryColor,
      aiProxyUrl: src.aiProxyUrl || def.aiProxyUrl,
      sections: { ...def.sections, ...(src.sections && typeof src.sections === 'object' ? src.sections : {}) },
      systemControl: (() => {
        const sc = { ...def.systemControl, ...(src.systemControl && typeof src.systemControl === 'object' ? src.systemControl : {}) };
        sc.statsLockDays = Math.max(1, Math.min(365, Math.round(Number(sc.statsLockDays) || 30)));
        if (!['info', 'warn', 'good'].includes(sc.bannerLevel)) sc.bannerLevel = 'info';
        return sc;
      })(),
      customQuotes: Array.isArray(src.customQuotes) ? src.customQuotes : JSON.parse(JSON.stringify(def.customQuotes)),
      customArticles: Array.isArray(src.customArticles) ? src.customArticles : JSON.parse(JSON.stringify(def.customArticles)),
      customGames: Array.isArray(src.customGames) ? src.customGames : [],
      customMemoryCards: Array.isArray(src.customMemoryCards) ? src.customMemoryCards : []
    };
    delete merged.staffHash;
    delete merged.geminiApiKey;
    return merged;
  };

  window.jaioonPublicConfigPayload = function (cfg) {
    const copy = JSON.parse(JSON.stringify(cfg || window.JAIOON_DEFAULT_CONFIG));
    delete copy.staffHash;
    delete copy.geminiApiKey;
    return copy;
  };

  window.jaioonUsernameToAuthEmail = function (input) {
    const normalized = String(input || '').trim().toLowerCase();
    if (!normalized) return '';
    if (normalized.includes('@')) return normalized;
    return `${normalized}@accounts.jai-oon.app`;
  };
})();
