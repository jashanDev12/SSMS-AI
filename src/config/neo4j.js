import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.resolve(__dirname, "../..", ".env");

dotenv.config({ path: ENV_FILE, quiet: true });

export function getNeo4jConfig() {
  const uri = process.env.NEO4J_URI?.trim();
  const user = process.env.NEO4J_USER?.trim();
  const password = process.env.NEO4J_PASSWORD?.trim();

  if (!uri) {
    throw new Error(`NEO4J_URI is missing. Add it to ${ENV_FILE} (see .env.example).`);
  }
  if (!user) {
    throw new Error(`NEO4J_USER is missing. Add it to ${ENV_FILE} (see .env.example).`);
  }
  if (!password) {
    throw new Error(`NEO4J_PASSWORD is missing. Add it to ${ENV_FILE} (see .env.example).`);
  }

  return { uri, user, password };
}
