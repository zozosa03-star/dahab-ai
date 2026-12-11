const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).split("+").join("-").split("/").join("_").replace(/=+$/g, "");
}
function base64UrlDecode(value) {
  const normalized = value.split("-").join("+").split("_").join("/");
  const padded = normalized + "===".slice((normalized.length + 3) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}
async function passwordHash(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, material, 256);
  return base64UrlEncode(new Uint8Array(bits));
}
async function sign(payload, secret) {
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)));
  return encoded + "." + base64UrlEncode(signature);
}
async function authenticate(request, env) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, base64UrlDecode(signature), new TextEncoder().encode(encoded))) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded)));
    if (!payload.sub || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    const user = await env.DB.prepare("SELECT id,email,display_name,role,status FROM users WHERE id = ?").bind(payload.sub).first();
    return user && user.status === "active" ? user : null;
  } catch { return null; }
}
async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}
function constantTimeSecretEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}
function validEmail(email) {
  return typeof email === "string" && email.length <= 254 && email.includes("@") &&
    email.lastIndexOf(".") > email.indexOf("@") + 1 && !email.includes(" ");
}

export async function handleMultiUser(request, env, url) {
  const path = url.pathname;
  const parts = path.split("/").filter(Boolean);
  if (!path.startsWith("/api/v2/")) return null;
  if (!env.DB) return reply({ error: "قاعدة البيانات غير مهيأة." }, 503);
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return reply({ error: "إعداد الجلسات غير مكتمل." }, 503);

  if (path === "/api/v2/auth/register" && request.method === "POST") {
    const body = await readJson(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const name = typeof body?.displayName === "string" ? body.displayName.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!validEmail(email)) return reply({ error: "البريد الإلكتروني غير صالح." }, 400);
    if (name.length < 1 || name.length > 80) return reply({ error: "الاسم يجب أن يكون بين حرف و80 حرفاً." }, 400);
    if (password.length < 10 || password.length > 256) return reply({ error: "كلمة المرور يجب ألا تقل عن 10 أحرف." }, 400);
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (exists) return reply({ error: "هذا البريد مسجل مسبقاً." }, 409);
    const id = crypto.randomUUID();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await passwordHash(password, salt);
    await env.DB.prepare("INSERT INTO users (id,email,display_name,password_hash,password_salt,role,status) VALUES (?,?,?,?,?,'user','active')")
      .bind(id, email, name, hash, base64UrlEncode(salt)).run();
    await env.DB.prepare("INSERT INTO user_memory (user_id,summary) VALUES (?, '')").bind(id).run();
    await env.DB.prepare("INSERT INTO user_settings (user_id,settings_json) VALUES (?, '{}')").bind(id).run();
    const token = await sign({ sub: id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }, env.SESSION_SECRET);
    return reply({ token, expiresIn: SESSION_SECONDS, user: { id, email, displayName: name, role: "user" } }, 201);
  }

  if (path === "/api/v2/auth/login" && request.method === "POST") {
    const body = await readJson(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const user = await env.DB.prepare("SELECT id,email,display_name,password_hash,password_salt,role,status FROM users WHERE email = ?").bind(email).first();
    if (!user || user.status !== "active" || !password) return reply({ error: "بيانات الدخول غير صحيحة." }, 401);
    const hash = await passwordHash(password, base64UrlDecode(user.password_salt));
    if (hash !== user.password_hash) return reply({ error: "بيانات الدخول غير صحيحة." }, 401);
    await env.DB.prepare("UPDATE users SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(user.id).run();
    const token = await sign({ sub: user.id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }, env.SESSION_SECRET);
    return reply({ token, expiresIn: SESSION_SECONDS, user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role } });
  }

  const user = await authenticate(request, env);
  if (!user) return reply({ error: "يلزم تسجيل الدخول." }, 401);
  if (path === "/api/v2/auth/me" && request.method === "GET") {
    return reply({ user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role } });
  }

  // One-time owner claim: the caller must already own a normal account and
  // prove the existing server-side owner password. The SQL guard prevents
  // a second owner even if two requests arrive at nearly the same time.
  if (path === "/api/v2/auth/claim-owner" && request.method === "POST") {
    if (user.role === "owner") return reply({ claimed: true, role: "owner" });
    const body = await readJson(request);
    const supplied = typeof body?.ownerPassword === "string" ? body.ownerPassword : "";
    if (!env.OWNER_PASSWORD || supplied.length > 256 ||
        !constantTimeSecretEqual(supplied, env.OWNER_PASSWORD)) {
      return reply({ error: "كلمة مرور المالك غير صحيحة." }, 401);
    }
    const result = await env.DB.prepare(
      "UPDATE users SET role='owner', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND role='user' AND status='active' AND NOT EXISTS (SELECT 1 FROM users WHERE role='owner')"
    ).bind(user.id).run();
    if ((result.meta?.changes || 0) !== 1) {
      const owner = await env.DB.prepare("SELECT id FROM users WHERE role='owner' LIMIT 1").first();
      return reply({ error: owner ? "تم إعداد حساب المالك مسبقاً." : "تعذر تفعيل حساب المالك؛ تحقق من حالة الحساب." }, 409);
    }
    return reply({ claimed: true, role: "owner" });
  }

  // Annual video access is activated only after an owner/admin verifies the Sham Cash transfer.
  const shamCashReceiverId = "9731711f46350e9c572ddde3350cb1b5";
  const videoAnnualPrice = 100000;
  const videoCurrency = "SYP";

  if (path === "/api/v2/video/subscription" && request.method === "GET") {
    const subscription = await env.DB.prepare(
      "SELECT starts_at, expires_at FROM video_subscriptions WHERE user_id = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')"
    ).bind(user.id).first();
    const pending = await env.DB.prepare(
      "SELECT id, status, created_at FROM video_payment_requests WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1"
    ).bind(user.id).first();
    return reply({
      enabled: Boolean(subscription),
      subscription: subscription || null,
      pendingPayment: pending || null,
      offer: { provider: "sham_cash", receiverId: shamCashReceiverId, amount: videoAnnualPrice, currency: videoCurrency, period: "annual" }
    });
  }

  if (path === "/api/v2/video/payment-requests" && request.method === "POST") {
    const body = await readJson(request);
    const reference = typeof body?.senderReference === "string" ? body.senderReference.trim() : "";
    const senderName = typeof body?.senderName === "string" ? body.senderName.trim().slice(0,100) : "";
    if (reference.length < 4 || reference.length > 120) return reply({ error: "أدخل رقم أو مرجع عملية شام كاش بشكل صحيح." }, 400);
    const existing = await env.DB.prepare(
      "SELECT id FROM video_payment_requests WHERE user_id = ? AND status = 'pending' LIMIT 1"
    ).bind(user.id).first();
    if (existing) return reply({ error: "لديك طلب دفع قيد المراجعة بالفعل." }, 409);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO video_payment_requests (id,user_id,receiver_id,amount,currency,sender_reference,sender_name) VALUES (?,?,?,?,?,?,?)"
    ).bind(id,user.id,shamCashReceiverId,videoAnnualPrice,videoCurrency,reference,senderName).run();
    return reply({ request: { id, status: "pending", amount: videoAnnualPrice, currency: videoCurrency } }, 201);
  }

  if (path === "/api/v2/admin/video-payment-requests" && request.method === "GET") {
    if (!["owner","admin"].includes(user.role)) return reply({ error: "غير مصرح." }, 403);
    const rows = await env.DB.prepare(
      "SELECT id,user_id,receiver_id,amount,currency,sender_reference,sender_name,status,created_at FROM video_payment_requests ORDER BY created_at DESC LIMIT 100"
    ).all();
    return reply({ requests: rows.results || [] });
  }

  const paymentReview = path.match(/^\/api\/v2\/admin\/video-payment-requests\/([0-9a-f-]{36})\/(approve|reject)$/i);
  if (paymentReview && request.method === "POST") {
    if (!["owner","admin"].includes(user.role)) return reply({ error: "غير مصرح." }, 403);
    const paymentId = paymentReview[1];
    const decision = paymentReview[2];
    const payment = await env.DB.prepare(
      "SELECT id,user_id,status FROM video_payment_requests WHERE id = ?"
    ).bind(paymentId).first();
    if (!payment) return reply({ error: "طلب الدفع غير موجود." }, 404);
    if (payment.status !== "pending") return reply({ error: "تمت مراجعة هذا الطلب مسبقاً." }, 409);
    if (decision === "reject") {
      await env.DB.prepare(
        "UPDATE video_payment_requests SET status='rejected',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='pending'"
      ).bind(user.id,paymentId).run();
      return reply({ rejected: true });
    }
    const startsAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      "UPDATE video_payment_requests SET status='approved',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='pending'"
    ).bind(user.id,paymentId).run();
    await env.DB.prepare(
      "INSERT INTO video_subscriptions (user_id,starts_at,expires_at,payment_request_id) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET starts_at=excluded.starts_at,expires_at=excluded.expires_at,payment_request_id=excluded.payment_request_id,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
    ).bind(payment.user_id,startsAt,expiresAt,paymentId).run();
    return reply({ approved: true, userId: payment.user_id, expiresAt });
  }

  if (path === "/api/v2/memory" && request.method === "GET") {
    const row = await env.DB.prepare("SELECT summary,updated_at FROM user_memory WHERE user_id = ?").bind(user.id).first();
    return reply({ memory: row?.summary || "", updatedAt: row?.updated_at || null });
  }
  if (path === "/api/v2/memory" && request.method === "PUT") {
    const body = await readJson(request);
    if (typeof body?.summary !== "string" || body.summary.length > 12000) return reply({ error: "ملخص الذاكرة غير صالح أو طويل." }, 400);
    await env.DB.prepare("INSERT INTO user_memory (user_id,summary) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET summary=excluded.summary, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id,body.summary).run();
    return reply({ saved: true });
  }
  if (path === "/api/v2/projects" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,title,description,created_at,updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100").bind(user.id).all();
    return reply({ projects: rows.results || [] });
  }
  if (path === "/api/v2/projects" && request.method === "POST") {
    const body = await readJson(request);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const description = typeof body?.description === "string" ? body.description.slice(0,2000) : "";
    if (!title || title.length > 100) return reply({ error: "اسم المشروع مطلوب ولا يتجاوز 100 حرف." }, 400);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO projects (id,title,description,user_id) VALUES (?,?,?,?)").bind(id,title,description,user.id).run();
    return reply({ id,title,description },201);
  }
  if (parts[0] === "api" && parts[1] === "v2" && parts[2] === "projects" && parts.length === 4 && request.method === "DELETE") {
    const id = parts[3];
    const owned = await env.DB.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").bind(id,user.id).first();
    if (!owned) return reply({ error: "المشروع غير موجود." },404);
    await env.DB.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").bind(id,user.id).run();
    return reply({ deleted: true });
  }

  if (path === "/api/v2/conversations" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,title,model,archived,created_at,updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100").bind(user.id).all();
    return reply({ conversations: rows.results || [] });
  }
  if (path === "/api/v2/conversations" && request.method === "POST") {
    const body = await readJson(request);
    const title = typeof body?.title === "string" ? body.title.trim().slice(0,160) : "محادثة جديدة";
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO conversations (id,user_id,title) VALUES (?,?,?)").bind(id,user.id,title || "محادثة جديدة").run();
    return reply({ id, title: title || "محادثة جديدة" }, 201);
  }

  const isConversationPath = parts[0] === "api" && parts[1] === "v2" && parts[2] === "conversations" && parts.length >= 4 && parts.length <= 5;
  if (isConversationPath) {
    const conversationId = parts[3];
    const hasMessagesPath = parts[4] === "messages";
    if (parts.length === 5 && !hasMessagesPath) return reply({ error: "المسار غير صالح." }, 400);
    if (conversationId.length !== 36) return reply({ error: "المسار غير صالح." }, 400);
    const conversation = await env.DB.prepare("SELECT id,title FROM conversations WHERE id = ? AND user_id = ?").bind(conversationId,user.id).first();
    if (!conversation) return reply({ error: "المحادثة غير موجودة." }, 404);
    if (hasMessagesPath && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT id,role,content,attachments_json,created_at FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 300").bind(conversationId,user.id).all();
      return reply({ messages: rows.results || [] });
    }
    if (!hasMessagesPath && request.method === "DELETE") {
      await env.DB.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").bind(conversationId,user.id).run();
      return reply({ deleted: true });
    }
  }

  if (path === "/api/v2/chat" && request.method === "POST") {
    const body = await readJson(request);
    const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
    const prompt = typeof body?.message === "string" ? body.message.trim() : "";
    if (!conversationId || !prompt || prompt.length > 12000) return reply({ error: "المحادثة أو الرسالة غير صالحة." }, 400);
    const conversation = await env.DB.prepare("SELECT id FROM conversations WHERE id = ? AND user_id = ?").bind(conversationId,user.id).first();
    if (!conversation) return reply({ error: "المحادثة غير موجودة." }, 404);
    if (!env.AI || typeof env.AI.run !== "function") return reply({ error: "محرك الذكاء الاصطناعي غير متاح حالياً." }, 503);
    await env.DB.prepare("INSERT INTO messages (id,conversation_id,user_id,role,content) VALUES (?,?,?,'user',?)").bind(crypto.randomUUID(),conversationId,user.id,prompt).run();
    const history = await env.DB.prepare("SELECT role,content FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 12").bind(conversationId,user.id).all();
    const messages = (history.results || []).reverse().map((item) => ({ role: item.role, content: item.content }));
    try {
      const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
        messages: [{ role: "system", content: "أنت دهب AI، مساعد ذكي مفيد ومحترم. أجب باللغة التي يستخدمها الشخص، وكن دقيقاً وعملياً. لا تدّع تنفيذ أفعال لم تنفذها." }, ...messages],
        chat_template_kwargs: { enable_thinking: false }
      });
      const answer = result?.response ?? result?.choices?.[0]?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) return reply({ error: "لم يتم إنشاء رد." }, 502);
      await env.DB.prepare("INSERT INTO messages (id,conversation_id,user_id,role,content) VALUES (?,?,?,'assistant',?)").bind(crypto.randomUUID(),conversationId,user.id,answer.trim()).run();
      await env.DB.prepare("UPDATE conversations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND user_id = ?").bind(conversationId,user.id).run();
      return reply({ reply: answer.trim(), conversationId, model: "@cf/google/gemma-4-26b-a4b-it" });
    } catch { return reply({ error: "تعذر الاتصال بمحرك الذكاء الاصطناعي." }, 502); }
  }
  return reply({ error: "المسار غير موجود." }, 404);
}
