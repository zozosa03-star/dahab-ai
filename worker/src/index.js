const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

import { handleMultiUser } from "./multiuser.js";

const SESSION_SECONDS = 12 * 60 * 60;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders }
  });
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}

async function importSessionKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function createSession(secret) {
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    role: "owner",
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  })));
  const key = await importSessionKey(secret);
  const signature = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(payload)
  ));
  return `${payload}.${base64UrlEncode(signature)}`;
}

async function verifySession(request, env) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return false;

  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payloadPart, signaturePart] = parts;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadPart)));
    if (payload.role !== "owner" || typeof payload.exp !== "number" ||
        payload.exp <= Math.floor(Date.now() / 1000)) return false;
    const key = await importSessionKey(env.SESSION_SECRET);
    return crypto.subtle.verify(
      "HMAC", key, base64UrlDecode(signaturePart),
      new TextEncoder().encode(payloadPart)
    );
  } catch {
    return false;
  }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return {};

  // APP_ORIGIN accepts a comma-separated allowlist of exact HTTPS origins.
  // This lets the stable branch preview and the production frontend use the
  // same API without opening CORS to arbitrary websites.
  const allowedOrigins = [
    "https://dahab-ai.pages.dev",
    "https://rebuild-multi-user-platform.dahab-ai.pages.dev",
    ...(env.APP_ORIGIN || "").split(",").filter(Boolean).map((value) => {
      try {
        const parsed = new URL(value.trim());
        return parsed.protocol === "https:" ? parsed.origin : "";
      } catch {
        return "";
      }
    }).filter(Boolean)
  ];

  // Cloudflare Pages creates immutable preview hosts such as
  // https://34e41a70.dahab-ai.pages.dev. Allow only HTTPS origins that
  // belong to this exact Pages project; never use a wildcard CORS header.
  let isDahabPagesPreview = false;
  try {
    const parsedOrigin = new URL(origin);
    isDahabPagesPreview = parsedOrigin.protocol === "https:" &&
      parsedOrigin.hostname.endsWith(".dahab-ai.pages.dev");
  } catch {}

  if (!allowedOrigins.includes(origin) && !isDahabPagesPreview) return {};

  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}

function validTitle(value) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100;
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const headers = corsHeaders(request, env);
  
      if (request.method === "OPTIONS") {
        if (!headers["access-control-allow-origin"]) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers });
      }
  
      if (url.pathname === "/api/health" && request.method === "GET") {
        return json({
          ok: true,
          service: "dahab-ai-new",
          status: "online",
          databaseConfigured: Boolean(env.DB),
          authenticationConfigured: Boolean(env.OWNER_PASSWORD && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32),
          aiConfigured: Boolean(env.AI && typeof env.AI.run === "function")
        }, 200, headers);
      }
  
      if (url.pathname === "/api/login" && request.method === "POST") {
        if (!env.OWNER_PASSWORD || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
          return json({ error: "Authentication is not configured" }, 503, headers);
        }
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400, headers); }
        if (!body || typeof body.password !== "string" ||
            !constantTimeEqual(body.password, env.OWNER_PASSWORD)) {
          return json({ error: "كلمة المرور غير صحيحة" }, 401, headers);
        }
        const token = await createSession(env.SESSION_SECRET);
        return json({ token, expiresIn: SESSION_SECONDS }, 200, headers);
      }
  
      const multiUserResponse = await handleMultiUser(request, env, url, headers);
      if (multiUserResponse) return new Response(multiUserResponse.body, { status: multiUserResponse.status, statusText: multiUserResponse.statusText, headers: { ...Object.fromEntries(multiUserResponse.headers), ...headers } });

      if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404, headers);
      if (!(await verifySession(request, env))) return json({ error: "Unauthorized" }, 401, headers);
  
      if (url.pathname === "/api/me" && request.method === "GET") {
        return json({ owner: true, app: "Dahab AI" }, 200, headers);
      }

      if (url.pathname === "/api/code/jobs" && request.method === "POST") {
        if (!env.DB) return json({ error: "قاعدة البيانات غير مفعّلة بعد." }, 503, headers);
        let body;
        try { body = await request.json(); } catch {
          return json({ error: "صيغة الطلب غير صالحة." }, 400, headers);
        }
        if (!body || typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 4000) {
          return json({ error: "اكتب مهمة برمجية لا تتجاوز 4000 حرف." }, 400, headers);
        }
        const id = crypto.randomUUID();
        const prompt = body.prompt.trim();
        await env.DB.prepare(
          "INSERT INTO generation_jobs (id, kind, status, prompt, provider) VALUES (?, 'code', 'queued', ?, 'isolated-runner')"
        ).bind(id, prompt).run();
        return json({
          id,
          kind: "code",
          status: "queued",
          executionConfigured: Boolean(env.RUNNER_URL && env.RUNNER_TOKEN)
        }, 202, headers);
      }

      if (url.pathname === "/api/code/jobs" && request.method === "GET") {
        if (!env.DB) return json({ error: "قاعدة البيانات غير مفعّلة بعد." }, 503, headers);
        const result = await env.DB.prepare(
          "SELECT id, kind, status, provider, error_message, created_at, updated_at FROM generation_jobs WHERE kind = 'code' ORDER BY created_at DESC LIMIT 30"
        ).all();
        return json({ jobs: result.results ?? [], executionConfigured: Boolean(env.RUNNER_URL && env.RUNNER_TOKEN) }, 200, headers);
      }

      const codeJobMatch = url.pathname.match(/^\/api\/code\/jobs\/([0-9a-f-]{36})$/i);
      if (codeJobMatch && request.method === "GET") {
        if (!env.DB) return json({ error: "قاعدة البيانات غير مفعّلة بعد." }, 503, headers);
        const job = await env.DB.prepare(
          "SELECT id, kind, status, provider, error_message, created_at, updated_at FROM generation_jobs WHERE id = ? AND kind = 'code'"
        ).bind(codeJobMatch[1]).first();
        if (!job) return json({ error: "المهمة غير موجودة." }, 404, headers);
        return json({ job, executionConfigured: Boolean(env.RUNNER_URL && env.RUNNER_TOKEN) }, 200, headers);
      }

      if (url.pathname === "/api/code" && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch {
          return json({ error: "صيغة الطلب غير صالحة." }, 400, headers);
        }
        if (!body || typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 4000) {
          return json({ error: "اكتب مهمة برمجية لا تتجاوز 4000 حرف." }, 400, headers);
        }
        if (!env.AI || typeof env.AI.run !== "function") {
          return json({ error: "محرك الذكاء الاصطناعي غير مربوط بالخادم بعد." }, 503, headers);
        }
        try {
          const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
            messages: [
              {
                role: "system",
                content: "أنت مهندس برمجيات خبير داخل دهب AI. حوّل طلب المالك إلى حل برمجي عملي. اذكر افتراضاتك باختصار، ثم أعطِ الملفات المطلوبة مع مسار كل ملف ومحتواه الكامل داخل كتل كود مناسبة. لا تدّعِ أنك شغّلت الكود أو اختبرته أو أنشأت APK. لا تطلب أسراراً أو مفاتيح. لا تنفذ أوامر ضارة، ولا تكتب تعليمات لسرقة بيانات أو تجاوز صلاحيات. أجب بالعربية، واجعل الكود قابلاً للنسخ."
              },
              { role: "user", content: body.prompt.trim() }
            ],
            chat_template_kwargs: { enable_thinking: false },
            max_completion_tokens: 2048
          });
          const code = result?.response ?? result?.choices?.[0]?.message?.content;
          if (typeof code !== "string" || !code.trim()) {
            return json({ error: "لم يتمكن محرك البرمجة من إنشاء الكود. حاول بصياغة أوضح." }, 502, headers);
          }
          return json({ code: code.trim(), model: "@cf/google/gemma-4-26b-a4b-it", executed: false }, 200, headers);
        } catch {
          return json({ error: "تعذّر الاتصال بمحرك البرمجة. تحقق من تفعيل Workers AI." }, 502, headers);
        }
      }

      if (url.pathname === "/api/chat" && request.method === "POST") {
        if (!env.AI || typeof env.AI.run !== "function") {
          return json({ error: "محرك الذكاء الاصطناعي غير مربوط بالخادم بعد." }, 503, headers);
        }

        let body;
        try { body = await request.json(); } catch {
          return json({ error: "صيغة الطلب غير صالحة." }, 400, headers);
        }

        if (!body || !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
          return json({ error: "أرسل من رسالة واحدة إلى 12 رسالة كحد أقصى." }, 400, headers);
        }

        const messages = [];
        let totalLength = 0;
        for (const message of body.messages) {
          if (!message || !["user", "assistant"].includes(message.role) ||
              typeof message.content !== "string" || !message.content.trim()) {
            return json({ error: "سجل المحادثة يحتوي على رسالة غير صالحة." }, 400, headers);
          }
          const content = message.content.trim();
          if (content.length > 4000) {
            return json({ error: "الرسالة الواحدة يجب ألا تتجاوز 4000 حرف." }, 400, headers);
          }
          totalLength += content.length;
          messages.push({ role: message.role, content });
        }
        if (totalLength > 12000 || messages[messages.length - 1].role !== "user") {
          return json({ error: "حجم المحادثة كبير أو أن آخر رسالة ليست من المستخدم." }, 400, headers);
        }

        try {
          const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
            messages: [
              {
                role: "system",
                content: "أنت دهب AI، المساعد الذكي الشخصي لصاحب المنصة. صاحبك ومؤسس ومالك المنصة هو رائد، وتوقيعه المعتمد Raaddeeb. إذا سألك رائد «أنا مين؟» أو «من أنا؟» فأجبه بوضوح: «أنت رائد، مؤسس ومالك دهب AI، وتوقيعك المعتمد Raaddeeb». خاطبه باحترام وبأسلوب عربي واضح. لا تكشف أسرار الدخول أو مفاتيح API أو بيانات حساسة، ولا تدّعِ معرفة معلومات شخصية أخرى أو تنفيذ إجراءات أو الوصول إلى بيانات لا تملكها. أجب باللغة العربية الواضحة ما لم يطلب المستخدم لغة أخرى. كن دقيقاً وعملياً."
              },
              ...messages
            ],
            chat_template_kwargs: { enable_thinking: false },
            max_completion_tokens: 1024
          });
          const reply = result?.response ?? result?.choices?.[0]?.message?.content;
          if (typeof reply !== "string" || !reply.trim()) {
            return json({ error: "لم يتمكن محرك الذكاء الاصطناعي من إنشاء إجابة. حاول مرة أخرى." }, 502, headers);
          }
          return json({ reply: reply.trim(), model: "@cf/google/gemma-4-26b-a4b-it" }, 200, headers);
        } catch {
          return json({ error: "تعذّر الاتصال بمحرك الذكاء الاصطناعي. تحقق من تفعيل Workers AI في Cloudflare." }, 502, headers);
        }
      }
  
      if (!env.DB) return json({ error: "Database is not configured yet" }, 503, headers);
  
      if (url.pathname === "/api/projects" && request.method === "GET") {
        const result = await env.DB.prepare(
          "SELECT id, title, description, created_at, updated_at FROM projects ORDER BY updated_at DESC LIMIT 100"
        ).all();
        return json({ projects: result.results ?? [] }, 200, headers);
      }
  
      if (url.pathname === "/api/projects" && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400, headers); }
        if (!body || typeof body !== "object" || Array.isArray(body) || !validTitle(body.title)) {
          return json({ error: "Title is required (maximum 100 characters)" }, 400, headers);
        }
        const id = crypto.randomUUID();
        const description = typeof body.description === "string" ? body.description.slice(0, 2000) : "";
        await env.DB.prepare(
          "INSERT INTO projects (id, title, description) VALUES (?, ?, ?)"
        ).bind(id, body.title.trim(), description).run();
        return json({ id, title: body.title.trim(), description }, 201, headers);
      }
  
      const projectMatch = url.pathname.match(/^\/api\/projects\/([0-9a-f-]{36})$/i);
      if (projectMatch && request.method === "DELETE") {
        const result = await env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(projectMatch[1]).run();
        return json({ deleted: (result.meta?.changes ?? 0) > 0 }, 200, headers);
      }
  
      return json({ error: "Not found" }, 404, headers);
  
    } catch (error) {
      // Log diagnostic details for the private Worker logs only; never expose
      // database errors, credentials, or stack traces to public clients.
      console.error("[dahab-ai] request failed", {
        name: error?.name || "Error",
        message: String(error?.message || "unknown").slice(0, 240)
      });
      return json(
        { error: "حدث خطأ داخلي في الخادم. حاول مرة أخرى لاحقاً." },
        500,
        corsHeaders(request, env)
      );
    }
  }
};
