import { getOllamaConfig } from "../config/ollama.js";

function buildUrl(path) {
  const { baseUrl } = getOllamaConfig();
  return `${baseUrl}${path}`;
}

async function parseResponse(response, action) {
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Ollama ${action} failed (${response.status}): ${body}`);
  }
  return response.json();
}

export async function checkOllamaHealth() {
  try {
    const response = await fetch(buildUrl("/api/tags"));
    if (!response.ok) {
      return { ok: false, error: `Ollama returned status ${response.status}` };
    }
    const data = await parseResponse(response, "health check");
    const { embedModel, chatModel } = getOllamaConfig();
    const models = (data.models ?? []).map((model) => model.name);
    const missing = [embedModel, chatModel].filter(
      (model) => !models.some((name) => name === model || name.startsWith(`${model}:`))
    );
    if (missing.length > 0) {
      return {
        ok: false,
        error: `Missing Ollama models: ${missing.join(", ")}. Run: ollama pull ${missing.join(" && ollama pull ")}`,
      };
    }
    return { ok: true, models };
  } catch (error) {
    return {
      ok: false,
      error: `Cannot reach Ollama at ${getOllamaConfig().baseUrl}. Is it running? ${error.message}`,
    };
  }
}

export async function embed(text) {
  const { embedModel } = getOllamaConfig();
  const response = await fetch(buildUrl("/api/embeddings"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: embedModel, prompt: text }),
  });
  const data = await parseResponse(response, "embed");
  if (!Array.isArray(data.embedding) || data.embedding.length === 0) {
    throw new Error("Ollama embed response did not include an embedding vector.");
  }
  return data.embedding;
}

export async function chat(messages, options = {}) {
  const { chatModel } = getOllamaConfig();
  const response = await fetch(buildUrl("/api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: chatModel,
      messages,
      stream: false,
      ...options,
    }),
  });
  const data = await parseResponse(response, "chat");
  const content = data.message?.content;
  if (!content) {
    throw new Error("Ollama chat response did not include message content.");
  }
  return content;
}
