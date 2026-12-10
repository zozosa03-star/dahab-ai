import test from "node:test";
import assert from "node:assert/strict";
import { handlePasswordAuthRequest } from "../src/password-auth.js";

const SECRET = "test-account-session-secret-at-least-thirty-two-characters";
function dbMock() {
  const users = [];
  const rateLimits = new Map();
  return {
    users,
    prepare(sql) {
      let args = [];
      const q = {
        bind(...values) { args = values; return q; },
        first: async () => {
          if (sql.includes("INSERT INTO auth_rate_limits")) {
            const count = (rateLimits.get(args[0]) || 0) + 1;
            rateLimits.set(args[0], count);
            return { attempt_count: count };
          }
          if (sql.includes("SELECT id FROM users WHERE email")) return users.find(u => u.email === args[0]) || null;
          if (sql.includes("SELECT id, email, display_name, password_hash")) return users.find(u => u.email === args[0]) || null;
          return null;
        },
        run: async () => {
          if (sql.startsWith("INSERT INTO users")) {
            users.push({ id: args[0], google_sub: null, email: args[1], display_name: args[2],
              password_hash: args[3], password_salt: args[4], role: "user", email_verified: 0 });
          }
          return { meta: { changes: 1 } };
        }
      };
      return q;
    }
  };
}
async function request(path, body, env, extraHeaders = {}) {
  return handlePasswordAuthRequest(new Request("https://preview.example" + path, {
    method: "POST", headers: { "content-type": "application/json", ...extraHeaders }, body: JSON.stringify(body)
  }), env);
}

test("email registration creates a normal user and returns an account session", async () => {
  const DB = dbMock();
  const response = await request("/api/auth/register", {
    email: "person@example.com", password: "a-strong-user-password", displayName: "Test User"
  }, { DB, SESSION_SECRET: SECRET });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.token, undefined);
  assert.match(response.headers.get('set-cookie') || '', /HttpOnly/);
  assert.equal(data.role, "user");
  assert.equal(DB.users.length, 1);
  assert.equal(DB.users[0].role, "user");
  assert.equal(DB.users[0].email_verified, 0);
  assert.notEqual(DB.users[0].password_hash, "a-strong-user-password");
});

test("registered email and password can sign in", async () => {
  const DB = dbMock();
  const env = { DB, SESSION_SECRET: SECRET };
  await request("/api/auth/register", { email: "person@example.com", password: "a-strong-user-password" }, env);
  const response = await request("/api/auth/login", { email: "person@example.com", password: "a-strong-user-password" }, env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).token, undefined);
  assert.match(response.headers.get('set-cookie') || '', /HttpOnly/);
});

test("duplicate email and incorrect password are rejected", async () => {
  const DB = dbMock();
  const env = { DB, SESSION_SECRET: SECRET };
  await request("/api/auth/register", { email: "person@example.com", password: "a-strong-user-password" }, env);
  const duplicate = await request("/api/auth/register", { email: "person@example.com", password: "another-strong-password" }, env);
  assert.equal(duplicate.status, 409);
  const wrong = await request("/api/auth/login", { email: "person@example.com", password: "wrong-password-123" }, env);
  assert.equal(wrong.status, 401);
});

test("email authentication is throttled after repeated attempts", async () => {
  const DB = dbMock();
  const env = { DB, SESSION_SECRET: SECRET };
  for (let i = 0; i < 10; i++) {
    const response = await request("/api/auth/login", {
      email: "guess@example.com", password: "wrong-password-123"
    }, env);
    assert.equal(response.status, 401);
  }
  const blocked = await request("/api/auth/login", {
    email: "guess@example.com", password: "wrong-password-123"
  }, env);
  assert.equal(blocked.status, 429);
});


test("authentication is throttled by IP across different email addresses", async () => {
  const DB = dbMock();
  const env = { DB, SESSION_SECRET: SECRET };
  for (let i = 0; i < 10; i++) {
    const response = await request("/api/auth/login", {
      email: `guess-${i}@example.com`, password: "wrong-password-123"
    }, env, { "cf-connecting-ip": "192.0.2.10" });
    assert.equal(response.status, 401);
  }
  const blocked = await request("/api/auth/login", {
    email: "another-person@example.com", password: "wrong-password-123"
  }, env, { "cf-connecting-ip": "192.0.2.10" });
  assert.equal(blocked.status, 429);
});

test("authentication rate limits are isolated between IP addresses", async () => {
  const DB = dbMock();
  const env = { DB, SESSION_SECRET: SECRET };
  for (let i = 0; i < 10; i++) {
    const response = await request("/api/auth/login", {
      email: `guess-${i}@example.com`, password: "wrong-password-123"
    }, env, { "cf-connecting-ip": "192.0.2.11" });
    assert.equal(response.status, 401);
  }
  const otherIp = await request("/api/auth/login", {
    email: "new-person@example.com", password: "wrong-password-123"
  }, env, { "cf-connecting-ip": "192.0.2.12" });
  assert.equal(otherIp.status, 401);
});
