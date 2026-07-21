import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.resolve(__dirname, "../..", ".env");

dotenv.config({ path: ENV_FILE, quiet: true });

function extractValue(connectionString, key) {
  const match = connectionString.match(new RegExp(`(?:^|;)\\s*${key}\\s*=\\s*([^;]+)`, "i"));
  return match?.[1]?.trim().replace(/^["']|["']$/g, "") ?? null;
}

export function getDatabaseConfig() {
  const connectionString = process.env.SQL_SERVER_CONNECTION_STRING?.trim();
  if (!connectionString) {
    throw new Error(
      `SQL_SERVER_CONNECTION_STRING is missing. Add it to ${ENV_FILE} (see .env.example).`
    );
  }

  return {
    connectionString,
    serverLabel:
      extractValue(connectionString, "server") ??
      extractValue(connectionString, "data source") ??
      "(configured in .env)",
  };
}

export function connectionStringForDatabase(connectionString, database) {
  if (!database || /[;\r\n]/.test(database)) {
    throw new Error("Invalid database name.");
  }

  const withoutDatabase = connectionString
    .replace(/(?:^|;)\s*(?:database|initial catalog)\s*=\s*[^;]*/gi, "")
    .replace(/^;+|;+$/g, "");

  return `${withoutDatabase};Database=${database}`;
}
