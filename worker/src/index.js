const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodePart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
}

async function verifyAccessJwt(request, env) {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAIL) return false;

  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    if (!encodedHeader || !encodedPayload || !encodedSignature) return false;
    const header = decodePart(encodedHeader);
    const claims = decodePart(encodedPayload);
    if (header.alg !== "RS256" || !header.kid) return false;

    const issuer = `https://${env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== issuer || !audience.includes(env.ACCESS_AUD)) return false;
    if (typeof claims.exp !== "number" || claims.exp <= now) return false;
    if (typeof claims.nbf === "number" && claims.nbf > now + 60) return false;
    if (typeof claims.email !== "string" || claims.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return false;

    const certsResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!certsResponse.ok) return false;
    const certs = await certsResponse.json();
    const jwk = certs.keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
    if (!jwk) return false;

    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, base64UrlToBytes(encodedSignature), signingInput);
  } catch {
    return false;
  }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  const allowed = env.APP_ORIGIN && origin === env.APP_ORIGIN ? origin : "";
  return allowed ? {
    "access-control-allow-origin": allowed,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, cf-access-jwt-assertion",
    "vary": "Origin"
  } : {};
}

function validTitle(value) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      if (!headers["access-control-allow-origin"]) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "dahab-ai-api", status: "ready" }, 200, headers);
    }

    if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404, headers);
    if (!(await verifyAccessJwt(request, env))) return json({ error: "Unauthorized" }, 401, headers);

    if (url.pathname === "/api/me" && request.method === "GET") {
      return json({ owner: true, email: env.OWNER_EMAIL, app: "Dahab AI" }, 200, headers);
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
      if (!body || typeof body !== "object" || Array.isArray(body) || !validTitle(body.title)) return json({ error: "Title is required (maximum 100 characters)" }, 400, headers);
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
  }
};
