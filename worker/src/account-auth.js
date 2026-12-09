const SESSION_SECONDS = 30 * 24 * 60 * 60;
const STATE_COOKIE = "dahab_oauth_state";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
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
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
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
    const expected = await hmac(secret, payloadPart);
    const supplied = decode(signaturePart);
    if (expected.length !== supplied.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) diff |= expected[i] ^ supplied[i];
    if (diff !== 0) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(payloadPart)));
    if (!payload || typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function cookieValue(request, name) {
  const cookies = request.headers.get("cookie") || "";
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

function oauthCookie(value, maxAge) {
  return `${STATE_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=${maxAge}`;
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export async function verifyAccountSession(request, env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.DB) return null;
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const payload = await verifyPayload(env.SESSION_SECRET, token);
  if (!payload || payload.kind !== "account" || typeof payload.sub !== "string") return null;
  try {
    const user = await env.DB.prepare(
      "SELECT id, google_sub, email, display_name, avatar_url, role, email_verified, CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS password_auth FROM users WHERE id = ? LIMIT 1"
    ).bind(payload.sub).first();
    if (!user || (user.email_verified !== 1 && user.password_auth !== 1)) return null;
    return user;
  } catch {
    return null;
  }
}

export async function handleGoogleAuthRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/auth/google/start" && request.method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_REDIRECT_URI ||
        !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
      return json({ error: "تسجيل الحسابات غير مهيأ بعد. يلزم إعداد Google OAuth على خادم المعاينة." }, 503);
    }
    const state = crypto.randomUUID();
    const nonce = crypto.randomUUID();
    const stateToken = await signPayload(env.SESSION_SECRET, {
      state, nonce, exp: Math.floor(Date.now() / 1000) + 600
    });
    const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    target.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    target.searchParams.set("redirect_uri", env.GOOGLE_REDIRECT_URI);
    target.searchParams.set("response_type", "code");
    target.searchParams.set("scope", "openid email profile");
    target.searchParams.set("state", state);
    target.searchParams.set("nonce", nonce);
    target.searchParams.set("prompt", "select_account");
    return new Response(null, {
      status: 302,
      headers: {
        location: target.toString(),
        "cache-control": "no-store",
        "set-cookie": oauthCookie(stateToken, 600)
      }
    });
  }

  if (url.pathname === "/api/auth/google/callback" && request.method === "GET") {
    const state = url.searchParams.get("state") || "";
    const code = url.searchParams.get("code") || "";
    const stateToken = cookieValue(request, STATE_COOKIE);
    const clearCookie = oauthCookie("", 0);
    const fail = (message, status = 400) => json({ error: message }, status, { "set-cookie": clearCookie });
    if (!state || !code || !stateToken) return fail("تعذّر التحقق من جلسة تسجيل الدخول. أعد المحاولة.");
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.GOOGLE_CLIENT_ID ||
        !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI || !env.DB) {
      return fail("إعدادات تسجيل الحساب غير مكتملة على الخادم.", 503);
    }
    const statePayload = await verifyPayload(env.SESSION_SECRET, stateToken);
    if (!statePayload || statePayload.state !== state) return fail("انتهت صلاحية طلب تسجيل الدخول. أعد المحاولة.");
    try {
      const requestFetch = env.GOOGLE_FETCH || fetch;
      const tokenResponse = await requestFetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: env.GOOGLE_REDIRECT_URI,
          grant_type: "authorization_code"
        })
      });
      if (!tokenResponse.ok) return fail("رفض Google إكمال تسجيل الدخول.", 401);
      const tokenData = await tokenResponse.json();
      if (typeof tokenData.id_token !== "string") return fail("لم يصل رمز هوية صالح من Google.", 401);
      const infoResponse = await requestFetch(
        "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tokenData.id_token)
      );
      if (!infoResponse.ok) return fail("تعذّر التحقق من هوية Google.", 401);
      const info = await infoResponse.json();
      const expiresAt = Number(info.exp);
      if (info.aud !== env.GOOGLE_CLIENT_ID ||
          !["accounts.google.com", "https://accounts.google.com"].includes(info.iss) ||
          expiresAt <= Math.floor(Date.now() / 1000) ||
          info.nonce !== statePayload.nonce ||
          !(info.email_verified === true || info.email_verified === "true") ||
          typeof info.sub !== "string" || !info.sub ||
          !cleanEmail(info.email)) {
        return fail("لم تنجح عملية التحقق من حساب Google.", 401);
      }

      const existing = await env.DB.prepare(
        "SELECT id, google_sub, email, role FROM users WHERE google_sub = ? LIMIT 1"
      ).bind(info.sub).first();
      let user = existing;
      if (existing) {
        await env.DB.prepare(
          "UPDATE users SET email = ?, display_name = ?, avatar_url = ?, last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE google_sub = ?"
        ).bind(cleanEmail(info.email), String(info.name || "").slice(0, 120),
          typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, info.sub).run();
      } else {
        const emailOwner = await env.DB.prepare(
          "SELECT id, google_sub, role FROM users WHERE email = ? LIMIT 1"
        ).bind(cleanEmail(info.email)).first();
        if (emailOwner && emailOwner.google_sub && emailOwner.google_sub !== info.sub) {
          return fail("هذا البريد مرتبط مسبقاً بهوية Google أخرى. تواصل مع الدعم.", 409);
        }
        const currentOwner = await env.DB.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").first();
        const isFirstOwner = !currentOwner && env.OWNER_EMAIL &&
          cleanEmail(info.email) === cleanEmail(env.OWNER_EMAIL);
        const role = isFirstOwner ? "owner" : (emailOwner?.role || "user");
        if (emailOwner) {
          await env.DB.prepare(
            "UPDATE users SET google_sub = ?, display_name = ?, avatar_url = ?, role = ?, email_verified = 1, last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?"
          ).bind(info.sub, String(info.name || "").slice(0, 120),
            typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, role, emailOwner.id).run();
        } else {
          const id = crypto.randomUUID();
          await env.DB.prepare(
            "INSERT INTO users (id, google_sub, email, display_name, avatar_url, role, email_verified) VALUES (?, ?, ?, ?, ?, ?, 1)"
          ).bind(id, info.sub, cleanEmail(info.email), String(info.name || "").slice(0, 120),
            typeof info.picture === "string" ? info.picture.slice(0, 2048) : null, role).run();
          user = { id, google_sub: info.sub, email: cleanEmail(info.email), role, email_verified: 1 };
        }
      }

      const refreshed = await env.DB.prepare(
        "SELECT id, google_sub, email, display_name, avatar_url, role, email_verified FROM users WHERE google_sub = ? LIMIT 1"
      ).bind(info.sub).first();
      if (!refreshed || refreshed.email_verified !== 1) return fail("تعذّر إنشاء جلسة الحساب.", 500);
      const session = await signPayload(env.SESSION_SECRET, {
        kind: "account", sub: refreshed.id,
        exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
      });
      const origin = new URL(env.GOOGLE_REDIRECT_URI).origin;
      return new Response(null, {
        status: 302,
        headers: {
          location: origin + "/#auth=" + encodeURIComponent(session),
          "cache-control": "no-store",
          "set-cookie": clearCookie
        }
      });
    } catch (error) {
      return fail("تعذّر إكمال تسجيل الحساب. تحقق من إعداد قاعدة بيانات الحسابات.", 503);
    }
  }
  return null;
}
