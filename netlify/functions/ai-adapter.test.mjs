import test from "node:test";
import assert from "node:assert/strict";
import { createWorkersAiCompat } from "./ai-adapter.mjs";

test("AI adapter remains disabled until both key and model are configured", () => {
  assert.equal(createWorkersAiCompat({ apiKey: "", model: "model" }), null);
  assert.equal(createWorkersAiCompat({ apiKey: "key", model: "model" }), null);
  assert.equal(createWorkersAiCompat({ apiKey: "key", model: "model", baseUrl: "" }), null);
});

test("AI adapter maps the legacy Workers AI call to chat completions", async () => {
  let request;
  const adapter = createWorkersAiCompat({
    apiKey: "test-secret",
    model: "approved-test-model",
    baseUrl: "https://provider.example/v1/",
    fetchImpl: async (url, init) => {
      request = { url, init };
      return {
        ok: true,
        async json() {
          return { choices: [{ message: { content: "  مرحباً  " } }] };
        }
      };
    }
  });

  const result = await adapter.run("@cf/legacy-model", {
    messages: [{ role: "user", content: "مرحبا" }],
    max_tokens: 300,
    chat_template_kwargs: { enable_thinking: false }
  });

  assert.equal(request.url, "https://provider.example/v1/chat/completions");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.authorization, "Bearer test-secret");
  assert.deepEqual(JSON.parse(request.init.body), {
    model: "approved-test-model",
    messages: [{ role: "user", content: "مرحبا" }],
    max_tokens: 300
  });
  assert.deepEqual(result, { response: "  مرحباً  " });
});

test("AI adapter does not expose provider error bodies", async () => {
  const adapter = createWorkersAiCompat({
    apiKey: "test-secret",
    model: "approved-test-model",
    baseUrl: "https://provider.example/v1",
    fetchImpl: async () => ({ ok: false, status: 429, async text() { return "private provider detail"; } })
  });

  await assert.rejects(
    () => adapter.run("legacy", { messages: [{ role: "user", content: "test" }] }),
    /status 429/
  );
});
