import {
  getDatabaseConfig,
  connectionStringForDatabase,
} from "../config/database.js";
import {
  connect,
  testConnection,
  listDatabases,
} from "../models/database.js";
import { ask, askRequired } from "../views/prompt.js";

function header(title) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

export async function connectFromEnvironment() {
  header("SQL Server Connection");
  const config = getDatabaseConfig();

  console.log(`Using connection settings from .env (${config.serverLabel}).`);
  console.log("Connecting...");
  const test = await testConnection(config.connectionString);
  if (!test.ok) {
    throw new Error(`Connection failed: ${test.error}`);
  }

  console.log("Connected successfully.");
  return config;
}

export async function selectDatabase(rl, connectionString) {
  const discoveryPool = await connect(connectionString);
  try {
    const databases = await listDatabases(discoveryPool);
    if (databases.length === 0) {
      return askRequired(rl, "Database name");
    }

    console.log("\nAvailable databases:");
    databases.forEach((database, index) => console.log(`  ${index + 1}. ${database}`));
    console.log(`  ${databases.length + 1}. Enter custom database name`);

    while (true) {
      const answer = await ask(rl, "Select database number or type name");
      const selectedNumber = Number.parseInt(answer, 10);
      if (selectedNumber >= 1 && selectedNumber <= databases.length) {
        return databases[selectedNumber - 1];
      }
      if (selectedNumber === databases.length + 1) {
        return askRequired(rl, "Database name");
      }
      if (answer && Number.isNaN(selectedNumber)) return answer;
      console.log("Invalid selection.");
    }
  } finally {
    await discoveryPool.close();
  }
}

export function buildDatabaseConnection(connectionString, database) {
  return connectionStringForDatabase(connectionString, database);
}
