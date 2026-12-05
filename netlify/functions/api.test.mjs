import test from "node:test";
import assert from "node:assert/strict";
import handler, { config } from "./api.mjs";

function configureNetlify(values = {}) {
  globalThis.Netlify = {
    env: {
      get(name) {
        return values[name];
      }
    }
  };
}

test("Netlify API function exposes the expected same-origin route", () => {
  assert.deepEqual(config, { path: "/api/*" });
});

test("Netlify API health route responds without database secrets", async () => {
  configureNetlify();
  const response = await handler(new Request("https://dahab-ai.netlify.app/api/health"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.databaseConfigured, false);
  assert.equal(body.authenticationConfigured, false);
  assert.equal(body.aiConfigured, false);
});

test("Netlify API refuses owner login until authentication secrets are configured", async () => {
  configureNetlify();
  const response = await handler(new Request("https://dahab-ai.netlify.app/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "not-a-real-password" })
  }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Authentication is not configured" });
});
