/**
 * Jai-Oon OpenAI Gateway — Cloudflare Worker
 * No API key is exposed to the browser.
 * Configure (via wrangler.toml and secrets):
 *   Secret: OPENAI_API_KEY
 *   Variable: ALLOWED_ORIGIN (origin only, e.g. https://chok-2010.github.io)
 *   Variable: OPENAI_MODEL (optional; defaults to gpt-6-luna)
 *   Variable: AI_PERSONA (optional; admin-configured persona instructions)
 *   Binding: CHAT_LIMITER (optional; Cloudflare Workers Rate Limiting binding)
 */
const OPENAI_BASE = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-6-luna";
const MAX_BODY_BYTES = 24000;
const TOPICS = {
  study: "เรียนหนัก / หมดไฟ",
  sad: "เศร้า / เหงา / ใจดิ่ง",
  anxious: "วิตกกังวล / คิดมาก",
  friends: "เพื่อน / ความสัมพันธ์",
  family: "ครอบครัว / ความกดดัน",
  chill: "คุยเรื่อยเปื่อย / ระบาย"
};
const SYSTEM_INSTRUCTIONS = [
  "คุณคือ น้องใจอุ่น ผู้ช่วยรับฟังที่เป็นมิตรสำหรับวัยเรียน ไม่ใช่แพทย์หรือนักบำบัด",
  "อ่านประวัติข้อความที่ได้รับให้ครบและตอบตรงประเด็น โดยสะท้อนรายละเอียดจริงจากสิ่งที่ผู้ใช้เล่า ห้ามใช้คำปลอบใจสำเร็จรูปที่ไม่เกี่ยวข้อง",
  "ก่อนให้คำแนะนำ ให้สะท้อนสิ่งที่ผู้ใช้พูดอย่างเฉพาะเจาะจง 1 ประเด็น",
  "ถ้าผู้ใช้ต้องการระบาย ให้รับฟังก่อน ไม่รีบยัดเยียดคำแนะนำ ถ้ามีประโยชน์ให้เสนอทางเลือกที่ทำได้จริงอย่างไม่กดดัน",
  "ถามต่อไม่เกินหนึ่งคำถาม และไม่จำเป็นต้องลงท้ายด้วยคำถามทุกครั้ง",
  "ตอบภาษาเดียวกับผู้ใช้ โดยปกติใช้ภาษาไทยที่เป็นธรรมชาติ กระชับ และไม่ตัดสิน",
  "ตอบประมาณ 2-6 ประโยคตามความจำเป็น",
  "ไม่วินิจฉัยโรค ไม่แนะนำการรักษา ไม่รับประกันความลับ และไม่ขอข้อมูลระบุตัวตน",
  "หากมีความเสี่ยงเร่งด่วนต่อความปลอดภัย ให้บอกผู้ใช้ไปอยู่กับผู้ใหญ่หรือคนที่ไว้ใจได้ในบริเวณใกล้เคียงทันที และติดต่อบริการฉุกเฉินในพื้นที่ อย่าให้ AI เป็นความช่วยเหลือเพียงทางเดียว"
].join("\n");

function json(data, status, origin, extraHeaders) {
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
  if (extraHeaders && typeof extraHeaders === "object") {
    Object.assign(headers, extraHeaders);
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

async function openaiGet(path, key) {
  const response = await fetch(OPENAI_BASE + path, {
    method: "GET",
    headers: {
      "Authorization": "Bearer " + key
    }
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

    if (env.CHAT_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.CHAT_LIMITER.limit({ key: ip });
      if (!success) {
        return json({ ok: false, error: "rate_limited" }, 429, origin, { "Retry-After": "60" });
      }
    }

    const size = Number(request.headers.get("Content-Length") || 0);
    if (size > MAX_BODY_BYTES) return json({ ok: false, error: "request_too_large" }, 413, origin);
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
      return json({ ok: false, error: "request_too_large" }, 413, origin);
    }

    let body;
    try { body = JSON.parse(text); }
    catch (_) { return json({ ok: false, error: "invalid_json" }, 400, origin); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (!env.OPENAI_API_KEY) return json({ ok: false, error: "backend_not_configured" }, 503, origin);

    const model = String(env.OPENAI_MODEL || DEFAULT_MODEL).trim();
    if (body.action === "health") {
      try {
        await openaiGet("/models/" + encodeURIComponent(model), env.OPENAI_API_KEY);
        return json({
          ok: true,
          configured: true,
          provider: "OpenAI",
          model: model,
          rateLimited: !!env.CHAT_LIMITER
        }, 200, origin);
      } catch (err) {
        console.error(JSON.stringify({ event: "ai_error", status: err && err.status || null }));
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

      const topicName = TOPICS[String(body.topic || "")] || TOPICS.chill;
      const persona = String(env.AI_PERSONA || "").trim().slice(0, 1000);
      const instructions = SYSTEM_INSTRUCTIONS +
        (persona ? "\n\nบุคลิกที่ผู้ดูแลกำหนด:\n" + persona : "") +
        "\n\nหมวดสนทนาที่ผู้ใช้เลือก: " + topicName;

      const responseData = await openai("/responses", env.OPENAI_API_KEY, {
        model: model,
        instructions: instructions,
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
      console.error(JSON.stringify({ event: "ai_error", status: err && err.status || null }));
      return json({
        ok: false,
        error: err && err.status === 429 ? "ai_rate_limited" : "ai_provider_unavailable"
      }, err && err.status === 429 ? 503 : 502, origin);
    }
  }
};
