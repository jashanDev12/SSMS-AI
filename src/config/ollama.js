import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.resolve(__dirname, "../..", ".env");

dotenv.config({ path: ENV_FILE, quiet: true });

const DEFAULT_BASE_URL = "http://localhost:11434";
const DEFAULT_EMBED_MODEL = "nomic-embed-text";
const DEFAULT_CHAT_MODEL = "qwen2.5-coder:7b";

export function getOllamaConfig() {
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, "");
  const embedModel = process.env.OLLAMA_EMBED_MODEL?.trim() || DEFAULT_EMBED_MODEL;
  const chatModel = process.env.OLLAMA_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL;

  return { baseUrl, embedModel, chatModel };
}

export const EMBEDDING_DIMENSIONS = 768;
