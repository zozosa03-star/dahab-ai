export function createWorkersAiCompat({ apiKey, model, baseUrl, fetchImpl = fetch }) {
  if (!apiKey || !model) return null;
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");

  const endpoint = \`${(baseUrl || "https://api.openai.com/v1").replace(/\\/+$/, "")}/chat/completions\`;

  return {
    async run(_legacyModel, options = {}) {
      if (!Array.isArray(options.messages) || options.messages.length === 0) {
        throw new TypeError("At least one chat message is required.");
      }

      const payload = { model, messages: options.messages };
      if (Number.isInteger(options.max_tokens) && options.max_tokens > 0) {
        payload.max_tokens = options.max_tokens;
      }

      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: \`Bearer ${apiKey}\`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        // Do not surface provider response bodies; they can contain sensitive diagnostics.
        throw new Error(\`AI provider request failed with status ${response.status}.\`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new Error("AI provider returned an empty or unsupported response.");
      }
      return { response: content };
    }
  };
}
