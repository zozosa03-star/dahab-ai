const SESSION_SECONDS = 30 * 24 * 60 * 60;
const ITERATIONS = 310000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function cleanEmail(value) { return String(value || "").trim().toLowerCase(); }
function encode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replaceAll("+", "-").replaceAll("/", "_");
}
async function derive(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, material, 256);
  return new Uint8Array(bits);
}
async function signSession(secret, userId) {
  const payload = encode(new TextEncoder().encode(JSON.stringify({
    kind: "account", sub: userId, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  })));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return payload + "." + encode(signature);
}
const RATE_WINDOW_MINUTES = 15;
const RATE_LIMIT = 10;

async function digestKey(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return encode(new Uint8Array(bytes));
}

async function consumeRateLimit(env, request, email) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const keys = await Promise.all([
    digestKey("ip:" + ip),
    digestKey("email:" + email)
  ]);
  for (const key of keys) {
    const row = await env.DB.prepare(
      `INSERT INTO auth_rate_limits (key_hash, attempt_count, window_started_at)
       VALUES (?, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(key_hash) DO UPDATE SET
         attempt_count = CASE
           WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${RATE_WINDOW_MINUTES} minutes') THEN 1
           ELSE attempt_count + 1
         END,
         window_started_at = CASE
           WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${RATE_WINDOW_MINUTES} minutes')
             THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           ELSE window_started_at
         END
       RETURNING attempt_count`
    ).bind(key).first();
    if (!row || Number(row.attempt_count) > RATE_LIMIT) return false;
  }
  return true;
}

function validEnvironment(env) {
  return Boolean(env.DB && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32);
}

export async function handlePasswordAuthRequest(request, env) {
  const url = new URL(request.url);
  const register = url.pathname === "/api/auth/register" && request.method === "POST";
  const login = url.pathname === "/api/auth/login" && request.method === "POST";
  if (!register && !login) return null;
  if (!validEnvironment(env)) return json({ error: "تسجيل الحسابات غير مهيأ على الخادم." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "بيانات الطلب غير صالحة." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "بيانات الطلب غير صالحة." }, 400);

  const email = cleanEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json({ error: "أدخل بريداً إلكترونياً صالحاً." }, 400);
  }
  if (password.length < 10 || password.length > 128) {
    return json({ error: "كلمة المرور يجب أن تكون بين 10 و128 محرفاً." }, 400);
  }

  try {
    if (!(await consumeRateLimit(env, request, email))) {
      return json({ error: "محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجدداً." }, 429);
    }
    if (register) {
      const displayName = String(body.displayName || "").trim().slice(0, 80);
      const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(email).first();
      if (existing) return json({ error: "هذا البريد مسجّل مسبقاً. سجّل الدخول أو استخدم Google." }, 409);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await derive(password, salt);
      const id = crypto.randomUUID();
      await env.DB.prepare(
        "INSERT INTO users (id, google_sub, email, display_name, password_hash, password_salt, role, email_verified) VALUES (?, NULL, ?, ?, ?, ?, 'user', 0)"
      ).bind(id, email, displayName, encode(hash), encode(salt)).run();
      const token = await signSession(env.SESSION_SECRET, id);
      return json({ token, role: "user", account: { email, displayName, emailVerified: false } }, 201);
    }

    const user = await env.DB.prepare(
      "SELECT id, email, display_name, password_hash, password_salt, role FROM users WHERE email = ? LIMIT 1"
    ).bind(email).first();
    if (!user || !user.password_hash || !user.password_salt) {
      return json({ error: "البريد أو كلمة المرور غير صحيحة." }, 401);
    }
    const actual = await derive(password, Uint8Array.from(atob(user.password_salt.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - user.password_salt.length % 4) % 4)), c => c.charCodeAt(0)));
    const expected = Uint8Array.from(atob(user.password_hash.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - user.password_hash.length % 4) % 4)), c => c.charCodeAt(0));
    if (actual.length !== expected.length) return json({ error: "البريد أو كلمة المرور غير صحيحة." }, 401);
    let mismatch = 0;
    for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
    if (mismatch) return json({ error: "البريد أو كلمة المرور غير صحيحة." }, 401);
    await env.DB.prepare("UPDATE users SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(user.id).run();
    const token = await signSession(env.SESSION_SECRET, user.id);
    return json({ token, role: user.role, account: { email: user.email, displayName: user.display_name, emailVerified: false } });
  } catch {
    return json({ error: "تعذّر إكمال إنشاء الحساب أو تسجيل الدخول. تحقق من تجهيز قاعدة البيانات." }, 503);
  }
}
