import test from "node:test";
import assert from "node:assert/strict";

const ORIGINAL_FETCH = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test("embed calls Ollama embeddings API", async () => {
  process.env.OLLAMA_BASE_URL = "http://localhost:11434";
  process.env.OLLAMA_EMBED_MODEL = "nomic-embed-text";

  globalThis.fetch = async (url, options) => {
    assert.equal(url, "http://localhost:11434/api/embeddings");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "nomic-embed-text");
    assert.equal(body.prompt, "hello");
    return {
      ok: true,
      async json() {
        return { embedding: [0.1, 0.2, 0.3] };
      },
    };
  };

  const { embed } = await import("../src/models/ollama-client.js");
  const vector = await embed("hello");
  assert.deepEqual(vector, [0.1, 0.2, 0.3]);
});

test("checkOllamaHealth reports missing models", async () => {
  process.env.OLLAMA_BASE_URL = "http://localhost:11434";
  process.env.OLLAMA_EMBED_MODEL = "nomic-embed-text";
  process.env.OLLAMA_CHAT_MODEL = "qwen2.5-coder:7b";

  globalThis.fetch = async () => ({
    ok: true,
    async json() {
      return { models: [{ name: "nomic-embed-text:latest" }] };
    },
  });

  const { checkOllamaHealth } = await import("../src/models/ollama-client.js");
  const health = await checkOllamaHealth();
  assert.equal(health.ok, false);
  assert.match(health.error, /qwen2.5-coder:7b/);
});
