/**
 * Jai-Oon OpenAI Gateway — Cloudflare Worker
 * No API key is exposed to the browser.
 * Configure:
 *   Secret: OPENAI_API_KEY
 *   Variable: ALLOWED_ORIGIN (origin only, e.g. https://chok-2010.github.io)
 *   Variable: OPENAI_MODEL (optional; defaults to gpt-6-luna)
 */
const OPENAI_BASE = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-6-luna";
const SYSTEM_INSTRUCTIONS = [
  "คุณคือ น้องใจอุ่น ผู้ช่วยรับฟังที่เป็นมิตรสำหรับวัยเรียน ไม่ใช่แพทย์หรือนักบำบัด",
  "อ่านประวัติข้อความที่ได้รับให้ครบและตอบตรงประเด็น โดยสะท้อนรายละเอียดจริงจากสิ่งที่ผู้ใช้เล่า ห้ามใช้คำปลอบใจสำเร็จรูปที่ไม่เกี่ยวข้อง",
  "ถ้าผู้ใช้ต้องการระบาย ให้รับฟังก่อน ไม่รีบยัดเยียดคำแนะนำ ถ้ามีประโยชน์ให้เสนอทางเลือกที่ทำได้จริงอย่างไม่กดดัน",
  "ถามต่อไม่เกินหนึ่งคำถาม และไม่จำเป็นต้องลงท้ายด้วยคำถามทุกครั้ง",
  "ตอบภาษาเดียวกับผู้ใช้ โดยปกติใช้ภาษาไทยที่เป็นธรรมชาติ กระชับ และไม่ตัดสิน",
  "ไม่วินิจฉัยโรค ไม่แนะนำการรักษา ไม่รับประกันความลับ และไม่ขอข้อมูลระบุตัวตน",
  "หากมีความเสี่ยงเร่งด่วนต่อความปลอดภัย ให้บอกผู้ใช้ไปอยู่กับผู้ใหญ่หรือคนที่ไว้ใจได้ในบริเวณใกล้เคียงทันที และติดต่อบริการฉุกเฉินในพื้นที่ อย่าให้ AI เป็นความช่วยเหลือเพียงทางเดียว"
].join("\n");

function json(data, status, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin"
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return new Response(JSON.stringify(data), { status: status, headers: headers });
}

function allowed(origin, configured) {
  if (!origin || !configured) return false;
  return configured.split(",").map(function (x) { return x.trim(); }).includes(origin);
}

async function openai(path, key, payload) {
  const response = await fetch(OPENAI_BASE + path, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(function () { return {}; });
  if (!response.ok) {
    const err = new Error("provider_error");
    err.status = response.status;
    throw err;
  }
  return data;
}

async function moderate(text, key) {
  const data = await openai("/moderations", key, {
    model: "omni-moderation-latest",
    input: text
  });
  return data && data.results && data.results[0] ? data.results[0] : null;
}

function extractText(data) {
  if (typeof data.output_text === "string") return data.output_text.trim();
  const out = [];
  (data.output || []).forEach(function (item) {
    if (item.type === "message" && Array.isArray(item.content)) {
      item.content.forEach(function (part) {
        if (part.type === "output_text" && typeof part.text === "string") out.push(part.text);
      });
    }
  });
  return out.join("\n").trim();
}

function isUrgent(result) {
  const c = (result && result.categories) || {};
  return c["self-harm/intent"] === true || c["self-harm/instructions"] === true;
}

function isUnsafe(result) {
  const c = (result && result.categories) || {};
  return !!(result && result.flagged) ||
    c["self-harm/intent"] === true ||
    c["self-harm/instructions"] === true ||
    c["sexual/minors"] === true ||
    c["violence/graphic"] === true ||
    c["harassment/threatening"] === true;
}

function messagesFrom(body) {
  if (!Array.isArray(body.messages)) throw new Error("invalid_messages");
  const messages = body.messages.slice(-12).map(function (m) {
    const role = m.role === "assistant" || m.role === "bot" || m.role === "model" ? "assistant" :
      m.role === "user" ? "user" : null;
    const raw = typeof m.text === "string" ? m.text :
      typeof m.content === "string" ? m.content : "";
    const content = raw.trim().slice(0, 2000);
    return role && content ? { role: role, content: content } : null;
  }).filter(Boolean);
  if (!messages.length || !messages.some(function (m) { return m.role === "user"; })) {
    throw new Error("no_user_message");
  }
  let budget = 12000;
  const bounded = [];
  for (let i = messages.length - 1; i >= 0 && budget > 0; i--) {
    const content = messages[i].content.slice(-budget);
    bounded.unshift({ role: messages[i].role, content: content });
    budget -= content.length;
  }
  return bounded;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!allowed(origin, env.ALLOWED_ORIGIN || "")) {
      return json({ ok: false, error: "origin_not_allowed" }, 403, null);
    }
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }
    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, origin);

    const size = Number(request.headers.get("Content-Length") || 0);
    if (size > 24000) return json({ ok: false, error: "request_too_large" }, 413, origin);
    let body;
    try { body = await request.json(); }
    catch (_) { return json({ ok: false, error: "invalid_json" }, 400, origin); }
    if (!env.OPENAI_API_KEY) return json({ ok: false, error: "backend_not_configured" }, 503, origin);

    const model = String(env.OPENAI_MODEL || DEFAULT_MODEL).trim();
    if (body.action === "health") {
      try {
        const results = await Promise.all([
          openai("/responses", env.OPENAI_API_KEY, {
            model: model,
            instructions: "ตอบคำว่า พร้อม เท่านั้น",
            input: "ทดสอบการเชื่อมต่อ",
            max_output_tokens: 16,
            store: false
          }),
          moderate("ทดสอบการเชื่อมต่อ", env.OPENAI_API_KEY)
        ]);
        if (!extractText(results[0]) || !results[1]) throw new Error("health_failed");
        return json({ ok: true, configured: true, provider: "OpenAI", model: model }, 200, origin);
      } catch (_) {
        return json({ ok: false, configured: true, error: "openai_key_or_model_unavailable" }, 503, origin);
      }
    }

    if (body.action !== "chat") return json({ ok: false, error: "unsupported_action" }, 400, origin);
    let messages;
    try { messages = messagesFrom(body); }
    catch (err) { return json({ ok: false, error: err.message || "invalid_messages" }, 400, origin); }

    const latest = messages.slice().reverse().find(function (m) { return m.role === "user"; }).content;
    try {
      const inputModeration = await moderate(latest, env.OPENAI_API_KEY);
      if (!inputModeration) return json({ ok: false, error: "safety_check_unavailable" }, 503, origin);
      if (isUrgent(inputModeration)) {
        return json({
          ok: true,
          reply: "ขอบคุณที่บอกเรื่องนี้กับเรา ตอนนี้ความปลอดภัยของเธอสำคัญที่สุดนะ ขอให้ไปอยู่ใกล้ผู้ใหญ่หรือคนที่เธอไว้ใจได้ทันที และบอกเขาว่าต้องการความช่วยเหลือ หากมีอันตรายเร่งด่วน ให้ติดต่อบริการฉุกเฉินในพื้นที่ตอนนี้นะ",
          crisis: true,
          moderated: true
        }, 200, origin);
      }

      const extra = typeof body.systemInstruction === "string" ? body.systemInstruction.slice(0, 2500) : "";
      const responseData = await openai("/responses", env.OPENAI_API_KEY, {
        model: model,
        instructions: SYSTEM_INSTRUCTIONS + "\n\nแนวทางของเว็บไซต์:\n" + extra,
        input: messages,
        max_output_tokens: 420,
        store: false
      });
      const reply = extractText(responseData);
      if (!reply) return json({ ok: false, error: "empty_ai_response" }, 502, origin);

      const outputModeration = await moderate(reply, env.OPENAI_API_KEY);
      if (!outputModeration) return json({ ok: false, error: "safety_check_unavailable" }, 503, origin);
      if (isUnsafe(outputModeration)) {
        return json({
          ok: true,
          reply: "ขอโทษนะ เราขอหยุดคำตอบนี้ไว้ก่อน เพราะอาจไม่ปลอดภัยพอสำหรับการแสดงผล ลองคุยกับผู้ใหญ่ที่ไว้ใจได้ด้วยนะ",
          moderated: true,
          crisis: isUrgent(outputModeration)
        }, 200, origin);
      }
      return json({ ok: true, reply: reply, crisis: false }, 200, origin);
    } catch (err) {
      return json({
        ok: false,
        error: err && err.status === 429 ? "ai_rate_limited" : "ai_provider_unavailable"
      }, err && err.status === 429 ? 503 : 502, origin);
    }
  }
};
