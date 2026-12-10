import test from "node:test";
import assert from "node:assert/strict";
import { handleGoogleAuthRequest, handleAccountLogoutRequest, verifyAccountSession } from "../src/account-auth.js";

const SECRET = "test-account-session-secret-at-least-thirty-two-characters";
const CLIENT_ID = "test-google-client.apps.googleusercontent.com";

function accountDb() {
  let user = null;
  let revoked = false;
  return {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        first: async () => {
          if (sql.includes("FROM account_sessions")) return user && !revoked ? { user_id: user.id } : null;
          if (sql.includes("WHERE id = ?")) return user?.id === args[0] ? { ...user, password_auth: 0 } : null;
          if (sql.includes("WHERE google_sub = ?")) return user?.google_sub === args[0] ? { ...user } : null;
          if (sql.includes("WHERE email = ?")) return user?.email === args[0] ? { id: user.id, google_sub: user.google_sub, role: user.role } : null;
          if (sql.includes("WHERE role = 'owner'")) return user?.role === "owner" ? { id: user.id } : null;
          return null;
        },
        run: async () => {
          if (sql.startsWith("UPDATE account_sessions")) revoked = true;
          if (sql.startsWith("INSERT INTO users")) {
            user = {
              id: args[0], google_sub: args[1], email: args[2], display_name: args[3],
              avatar_url: args[4], role: args[5], email_verified: 1
            };
          } else if (sql.startsWith("UPDATE users")) {
            if (user?.google_sub === args[3]) {
              user.email = args[0]; user.display_name = args[1]; user.avatar_url = args[2];
            }
          }
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    },
    get user() { return user; }
  };
}

async function beginGoogleLogin(env) {
  const start = await handleGoogleAuthRequest(
    new Request("https://preview.example/api/auth/google/start"), env
  );
  assert.equal(start.status, 302);
  const target = new URL(start.headers.get("location"));
  const state = target.searchParams.get("state");
  const nonce = target.searchParams.get("nonce");
  const cookie = start.headers.get("set-cookie").split(";")[0];
  return { state, nonce, cookie };
}

test("verified Google owner identity is stored and returned from the account session", async () => {
  const DB = accountDb();
  const env = {
    DB, SESSION_SECRET: SECRET, GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "https://preview.example/api/auth/google/callback",
    OWNER_EMAIL: "owner@example.com",
    GOOGLE_FETCH: async (url) => {
      if (String(url).includes("/tokeninfo")) {
        return Response.json({
          aud: CLIENT_ID, iss: "https://accounts.google.com",
          exp: String(Math.floor(Date.now() / 1000) + 600), nonce,
          email_verified: "true", sub: "google-sub-owner",
          email: "owner@example.com", name: "Raed", picture: "https://example.com/avatar.png"
        });
      }
      return Response.json({ id_token: "mock-id-token", access_token: "not-used" });
    }
  };
  const start = await handleGoogleAuthRequest(new Request("https://preview.example/api/auth/google/start"), env);
  const stateUrl = new URL(start.headers.get("location"));
  const state = stateUrl.searchParams.get("state");
  const stateNonce = stateUrl.searchParams.get("nonce");
  const stateCookie = start.headers.get("set-cookie").split(";")[0];
  env.GOOGLE_FETCH = async (url) => {
    if (String(url).includes("/tokeninfo")) {
      return Response.json({
        aud: CLIENT_ID, iss: "accounts.google.com",
        exp: String(Math.floor(Date.now() / 1000) + 600), nonce: stateNonce,
        email_verified: "true", sub: "google-sub-owner",
        email: "owner@example.com", name: "Raed", picture: "https://example.com/avatar.png"
      });
    }
    return Response.json({ id_token: "mock-id-token" });
  };
  const callback = await handleGoogleAuthRequest(new Request(
    "https://preview.example/api/auth/google/callback?code=mock-code&state=" + encodeURIComponent(state),
    { headers: { cookie: stateCookie } }
  ), env);
  assert.equal(callback.status, 302);
  assert.equal(new URL(callback.headers.get("location")).hash, "");
  const sessionCookie = callback.headers.get("set-cookie").split(", ").find(value => value.startsWith("__Host-dahab_session="));
  assert.ok(sessionCookie);
  assert.match(sessionCookie, /HttpOnly/);
  assert.equal(DB.user.role, "owner");
  const user = await verifyAccountSession(new Request("https://worker.test/api/me", {
    headers: { cookie: sessionCookie.split(";")[0] }
  }), env);
  assert.equal(user.email, "owner@example.com");
  assert.equal(user.role, "owner");
  assert.equal(user.google_sub, "google-sub-owner");
  const logout = await handleAccountLogoutRequest(new Request("https://worker.test/api/auth/logout", {
    method: "POST", headers: { cookie: sessionCookie.split(";")[0], "sec-fetch-site": "same-origin" }
  }), env);
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/);
  const afterLogout = await verifyAccountSession(new Request("https://worker.test/api/me", {
    headers: { cookie: sessionCookie.split(";")[0] }
  }), env);
  assert.equal(afterLogout, null);
});

test("Google sign-in fails closed when provider configuration is missing", async () => {
  const response = await handleGoogleAuthRequest(
    new Request("https://preview.example/api/auth/google/start"),
    { SESSION_SECRET: SECRET }
  );
  assert.equal(response.status, 503);
});

test("invalid account session is rejected", async () => {
  const env = { SESSION_SECRET: SECRET, DB: {
    prepare() { return { bind() { return this; }, first: async () => ({
      id: "u1", google_sub: "sub1", email: "user@example.com", role: "user", email_verified: 0
    }) }; }
  } };
  const response = await verifyAccountSession(new Request("https://worker.test/api/me", {
    headers: { authorization: "Bearer invalid" }
  }), env);
  assert.equal(response, null);
});
