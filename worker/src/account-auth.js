const SESSION_SECONDS = 30 * 24 * 60 * 60;
const STATE_COOKIE = "dahab_oauth_state";
export const ACCOUNT_COOKIE = "__Host-dahab_session";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers
  }});
}
function encode(value) {
  const bytes = value instanceof Uint8Array ? value : new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replaceAll("+", "-").replaceAll("/", "_");
}
function decode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}
async function signPayload(secret, payload) {
  const encoded = encode(JSON.stringify(payload));
  return encoded + "." + encode(await hmac(secret, encoded));
}
async function verifyPayload(secret, token) {
  try {
    const [payloadPart, signaturePart, extra] = String(token || "").split(".");
    if (!payloadPart || !signaturePart || extra) return null;
    const expected = await hmac(secret, payloadPart), supplied = decode(signaturePart);
    if (expected.length !== supplied.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) diff |= expected[i] ^ supplied[i];
    if (diff) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(payloadPart)));
    return payload && typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}
function cookieValue(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const index = part.indexOf("=");
    if (index >= 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}
function cookie(name, value, maxAge, path = "/") {
  return `${name}=${value}; HttpOnly; Secure; SameSite=None; Path=${path}; Max-Age=${maxAge}`;
}
function oauthCookie(value, maxAge) { return cookie(STATE_COOKIE, value, maxAge, "/api/auth/google"); }
export function accountSessionCookie(value, maxAge = SESSION_SECONDS) {
  return cookie(ACCOUNT_COOKIE, value, maxAge);
}
export function clearAccountSessionCookie() { return accountSessionCookie("", 0); }
function cleanEmail(value) { return String(value || "").trim().toLowerCase(); }
async function sessionHash(value) {
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
export async function createAccountSession(env, userId) {
  if (!env.DB || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error("Account sessions are not configured");
  const secret = encode(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await sessionHash(secret);
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  await env.DB.prepare("INSERT INTO account_sessions (session_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(hash, userId, expiresAt).run();
  return secret;
}
export async function verifyAccountSession(request, env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.DB) return null;
  const secret = cookieValue(request, ACCOUNT_COOKIE);
  if (!secret) return null;
  try {
    const hash = await sessionHash(secret);
    const session = await env.DB.prepare(
      "SELECT user_id FROM account_sessions WHERE session_hash = ? AND revoked_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') LIMIT 1"
    ).bind(hash).first();
    if (!session?.user_id) return null;
    const user = await env.DB.prepare(
      "SELECT id, google_sub, email, display_name, avatar_url, role, email_verified, CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS password_auth FROM users WHERE id = ? LIMIT 1"
    ).bind(session.user_id).first();
    if (!user || (user.email_verified !== 1 && user.password_auth !== 1)) return null;
    return user;
  } catch { return null; }
}
export async function handleAccountLogoutRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/auth/logout" || request.method !== "POST") return null;
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const expectedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : url.origin;
  if ((fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") ||
      (origin && origin !== expectedOrigin)) {
    return json({ error: "تم رفض طلب تسجيل الخروج غير الموثوق." }, 403, { "set-cookie": clearAccountSessionCookie() });
  }
  const secret = cookieValue(request, ACCOUNT_COOKIE);
  if (secret && env.DB) {
    try {
      await env.DB.prepare("UPDATE account_sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE session_hash = ? AND revoked_at IS NULL")
        .bind(await sessionHash(secret)).run();
    } catch {
      return json({ error: "تعذّر إبطال الجلسة على الخادم. أعد المحاولة." }, 503);
    }
  }
  return json({ success: true }, 200, { "set-cookie": clearAccountSessionCookie() });
}

export async function handleGoogleAuthRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/auth/google/start" && request.method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_REDIRECT_URI || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
      return json({ error: "تسجيل الحسابات غير مهيأ بعد. يلزم إعداد Google OAuth على خادم المعاينة." }, 503);
    const state = crypto.randomUUID(), nonce = crypto.randomUUID();
    const stateToken = await signPayload(env.SESSION_SECRET, { state, nonce, exp: Math.floor(Date.now() / 1000) + 600 });
    const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    target.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    target.searchParams.set("redirect_uri", env.GOOGLE_REDIRECT_URI);
    target.searchParams.set("response_type", "code");
    target.searchParams.set("scope", "openid email profile");
    target.searchParams.set("state", state); target.searchParams.set("nonce", nonce);
    target.searchParams.set("prompt", "select_account");
    return new Response(null, { status: 302, headers: {
      location: target.toString(), "cache-control": "no-store", "set-cookie": oauthCookie(stateToken, 600)
    }});
  }
  if (url.pathname === "/api/auth/google/callback" && request.method === "GET") {
    const state = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
    const stateToken = cookieValue(request, STATE_COOKIE), clearState = oauthCookie("", 0);
    const fail = (message, status = 400) => json({ error: message }, status, { "set-cookie": clearState });
    if (!state || !code || !stateToken) return fail("تعذّر التحقق من جلسة تسجيل الدخول. أعد المحاولة.");
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.GOOGLE_CLIENT_ID ||
        !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI || !env.DB)
      return fail("إعدادات تسجيل الحساب غير مكتملة على الخادم.", 503);
    const statePayload = await verifyPayload(env.SESSION_SECRET, stateToken);
    if (!statePayload || statePayload.state !== state) return fail("انتهت صلاحية طلب تسجيل الدخول. أعد المحاولة.");
    try {
      const requestFetch = env.GOOGLE_FETCH || fetch;
      const tokenResponse = await requestFetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: env.GOOGLE_REDIRECT_URI, grant_type: "authorization_code" })
      });
      if (!tokenResponse.ok) return fail("رفض Google إكمال تسجيل الدخول.", 401);
      const tokenData = await tokenResponse.json();
      if (typeof tokenData.id_token !== "string") return fail("لم يصل رمز هوية صالح من Google.", 401);
      const infoResponse = await requestFetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tokenData.id_token));
      if (!infoResponse.ok) return fail("تعذّر التحقق من هوية Google.", 401);
      const info = await infoResponse.json(), expiresAt = Number(info.exp);
      if (info.aud !== env.GOOGLE_CLIENT_ID || !["accounts.google.com", "https://accounts.google.com"].includes(info.iss) ||
          expiresAt <= Math.floor(Date.now() / 1000) || info.nonce !== statePayload.nonce ||
          !(info.email_verified === true || info.email_verified === "true") ||
          typeof info.sub !== "string" || !info.sub || !cleanEmail(info.email))
        return fail("لم تنجح عملية التحقق من حساب Google.", 401);
      const existing = await env.DB.prepare("SELECT id, google_sub, email, role FROM users WHERE google_sub = ? LIMIT 1").bind(info.sub).first();
      if (existing) {
        await env.DB.prepare("UPDATE users SET email = ?, display_name = ?, avatar_url = ?, last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE google_sub = ?")
          .bind(cleanEmail(info.email), String(info.name || "").slice(0, 120), typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, info.sub).run();
      } else {
        const emailOwner = await env.DB.prepare("SELECT id, google_sub, role FROM users WHERE email = ? LIMIT 1").bind(cleanEmail(info.email)).first();
        if (emailOwner?.google_sub && emailOwner.google_sub !== info.sub) return fail("هذا البريد مرتبط مسبقاً بهوية Google أخرى. تواصل مع الدعم.", 409);
        const currentOwner = await env.DB.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").first();
        const isFirstOwner = !currentOwner && env.OWNER_EMAIL && cleanEmail(info.email) === cleanEmail(env.OWNER_EMAIL);
        const role = isFirstOwner ? "owner" : (emailOwner?.role || "user");
        if (emailOwner) {
          await env.DB.prepare("UPDATE users SET google_sub = ?, display_name = ?, avatar_url = ?, role = ?, email_verified = 1, last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
            .bind(info.sub, String(info.name || "").slice(0, 120), typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, role, emailOwner.id).run();
        } else {
          const id = crypto.randomUUID();
          await env.DB.prepare("INSERT INTO users (id, google_sub, email, display_name, avatar_url, role, email_verified) VALUES (?, ?, ?, ?, ?, ?, 1)")
            .bind(id, info.sub, cleanEmail(info.email), String(info.name || "").slice(0, 120),
              typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, role).run();
        }
      }
      const refreshed = await env.DB.prepare("SELECT id, google_sub, email, display_name, avatar_url, role, email_verified FROM users WHERE google_sub = ? LIMIT 1").bind(info.sub).first();
      if (!refreshed || refreshed.email_verified !== 1) return fail("تعذّر إنشاء جلسة الحساب.", 500);
      const session = await createAccountSession(env, refreshed.id);
      const origin = new URL(env.GOOGLE_REDIRECT_URI).origin;
      const responseHeaders = new Headers({
        location: origin + "/", "cache-control": "no-store"
      });
      responseHeaders.append("set-cookie", clearState);
      responseHeaders.append("set-cookie", accountSessionCookie(session));
      return new Response(null, { status: 302, headers: responseHeaders });
    } catch {
      return fail("تعذّر إكمال تسجيل الحساب. تحقق من تجهيز قاعدة بيانات الحسابات.", 503);
    }
  }
  return null;
}
