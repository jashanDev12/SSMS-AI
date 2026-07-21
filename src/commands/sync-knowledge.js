#!/usr/bin/env node

import process from "node:process";
import { sql } from "../models/database.js";
import { connect } from "../models/database.js";
import { closeNeo4j } from "../models/neo4j-client.js";
import { createPrompt } from "../views/prompt.js";
import {
  connectFromEnvironment,
  selectDatabase,
  buildDatabaseConnection,
} from "../controllers/connection-controller.js";
import { runSync } from "../controllers/knowledge-controller.js";

function parseArgs(argv) {
  const options = {
    tablesOnly: false,
    proceduresOnly: false,
    tableFilter: null,
    database: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--tables-only") {
      options.tablesOnly = true;
    } else if (arg === "--procedures-only") {
      options.proceduresOnly = true;
    } else if (arg === "--full") {
      options.tableFilter = null;
    } else if (arg === "--tables") {
      const value = argv[i + 1];
      if (!value) throw new Error("--tables requires a comma-separated list.");
      options.tableFilter = value.split(",").map((item) => item.trim()).filter(Boolean);
      i += 1;
    } else if (!arg.startsWith("-") && !options.database) {
      options.database = arg;
    }
  }

  if (options.tablesOnly && options.proceduresOnly) {
    throw new Error("Use either --tables-only or --procedures-only, not both.");
  }

  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const rl = createPrompt();

  try {
    const environmentConfig = await connectFromEnvironment();
    const database = options.database ?? await selectDatabase(rl, environmentConfig.connectionString);
    const databaseConnection = buildDatabaseConnection(
      environmentConfig.connectionString,
      database
    );
    const pool = await connect(databaseConnection);

    await runSync(pool, database, {
      tablesOnly: options.tablesOnly,
      proceduresOnly: options.proceduresOnly,
      tableFilter: options.tableFilter,
    });
  } finally {
    rl.close();
    await closeNeo4j();
    try {
      await sql.close();
    } catch {
      // pool may not exist
    }
  }
}

main().catch((error) => {
  console.error("\nSync failed:", error.message);
  process.exit(1);
});
