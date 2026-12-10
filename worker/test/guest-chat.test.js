import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const SECRET = "test-session-secret-that-is-long-enough-for-hmac-123456";

function database(quotaRow = { request_count: 1 }) {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      statements.push(sql);
      const statement = {
        first: async () => quotaRow,
        run: async () => ({ meta: { changes: 1 } }),
        bind() { return statement; }
      };
      return statement;
    }
  };
}

async function guestToken(env) {
  const response = await worker.fetch(new Request("https://worker.test/api/guest/session", {
    method: "POST"
  }), env);
  assert.equal(response.status, 201);
  return (await response.json()).token;
}

test("guest session is issued with chat-only capability", async () => {
  const env = { SESSION_SECRET: SECRET, DB: database() };
  const response = await worker.fetch(new Request("https://worker.test/api/guest/session", {
    method: "POST"
  }), env);
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.equal(payload.role, "guest");
  assert.deepEqual(payload.capabilities, ["chat"]);
  assert.equal(payload.dailyMessageLimit, 20);
  assert.ok(payload.token);
});

test("guest can chat while usage is below the daily limit", async () => {
  const DB = database({ request_count: 1 });
  const env = {
    SESSION_SECRET: SECRET,
    DB,
    AI_FREE_MODE_ENABLED: "true",
    AI: { run: async () => ({ response: "أهلاً بك" }) }
  };
  const token = await guestToken(env);
  const response = await worker.fetch(new Request("https://worker.test/api/chat", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "cf-connecting-ip": "203.0.113.10" },
    body: JSON.stringify({ messages: [{ role: "user", content: "مرحبا" }] })
  }), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, "أهلاً بك");
  assert.ok(DB.statements.some(sql => sql.includes("INSERT INTO guest_usage")));
});

test("guest cannot access owner-only project routes", async () => {
  const env = { SESSION_SECRET: SECRET, DB: database() };
  const token = await guestToken(env);
  const response = await worker.fetch(new Request("https://worker.test/api/projects", {
    headers: { authorization: `Bearer ${token}` }
  }), env);
  assert.equal(response.status, 401);
});

test("guest is blocked after the daily quota is exhausted", async () => {
  const env = {
    SESSION_SECRET: SECRET,
    DB: database(null),
    AI: { run: async () => ({ response: "should not run" }) }
  };
  const token = await guestToken(env);
  const response = await worker.fetch(new Request("https://worker.test/api/chat", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "cf-connecting-ip": "203.0.113.11" },
    body: JSON.stringify({ messages: [{ role: "user", content: "مرحبا" }] })
  }), env);
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /20 رسالة/);
});

test("guest session endpoint fails closed without D1 quota storage", async () => {
  const response = await worker.fetch(new Request("https://worker.test/api/guest/session", {
    method: "POST"
  }), { SESSION_SECRET: SECRET });
  assert.equal(response.status, 503);
});

test("guest entry stays disabled until the quota migration exists", async () => {
  const DB = {
    prepare() {
      return { first: async () => { throw new Error("no such table: guest_usage"); } };
    }
  };
  const response = await worker.fetch(new Request("https://worker.test/api/guest/session", {
    method: "POST"
  }), { SESSION_SECRET: SECRET, DB });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /ترحيل guest chat/);
});
