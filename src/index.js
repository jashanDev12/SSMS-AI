#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, testConnection, listDatabases, sql } from "./db.js";
import {
  listTables,
  listProcedures,
  listSynonyms,
  getProcedureDefinition,
  getTableSchema,
  getSampleRows,
} from "./schema.js";
import { analyzeRequirement } from "./analyzer.js";
import { buildPromptMarkdown, buildRequirementsTemplate } from "./template.js";
import {
  createPrompt,
  ask,
  askRequired,
  askYesNo,
  askChoice,
  askMultiSelect,
  askMultiline,
} from "./prompt.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT, "output");

function header(title) {
  console.log("\n" + "=".repeat(60));
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

async function buildConnectionConfig(rl) {
  header("SQL Server Connection");

  const server = await askRequired(rl, "Server name", "localhost");
  const useWindowsAuth = await askYesNo(rl, "Use Windows Authentication?", true);

  let config;
  if (useWindowsAuth) {
    config = {
      server,
      options: {
        encrypt: true,
        trustServerCertificate: true,
        enableArithAbort: true,
        trustedConnection: true,
      },
    };
  } else {
    const user = await askRequired(rl, "Username");
    const password = await askRequired(rl, "Password");
    config = {
      server,
      user,
      password,
      options: {
        encrypt: true,
        trustServerCertificate: true,
        enableArithAbort: true,
      },
    };
  }

  console.log("\nConnecting...");
  const test = await testConnection(config);
  if (!test.ok) {
    console.error(`\nConnection failed: ${test.error}`);
    console.error("\nTips:");
    console.error("- Check server name (e.g. localhost, .\\SQLEXPRESS, SERVER\\INSTANCE)");
    console.error("- Ensure SQL Server allows remote/TCP connections");
    console.error("- For Windows Auth, your Windows user needs access");
    process.exit(1);
  }

  console.log("Connected successfully.\n");
  return config;
}

async function chooseDatabase(rl, pool) {
  const databases = await listDatabases(pool);
  if (databases.length === 0) {
    return askRequired(rl, "Database name");
  }

  console.log("\nAvailable databases:");
  databases.forEach((db, i) => console.log(`  ${i + 1}. ${db}`));
  console.log(`  ${databases.length + 1}. Enter custom database name`);

  while (true) {
    const answer = await ask(rl, "Select database number or type name");
    const asNumber = Number.parseInt(answer, 10);
    if (asNumber >= 1 && asNumber <= databases.length) return databases[asNumber - 1];
    if (asNumber === databases.length + 1) return askRequired(rl, "Database name");
    if (answer && !Number.isNaN(asNumber) === false && answer.length > 0) return answer;
    console.log("Invalid selection.");
  }
}

async function gatherRequirements(rl) {
  header("Requirements");

  console.log("Describe what the stored procedure should do.");
  console.log("Tip: mention tables, actions (select/insert/update), filters, and output.\n");

  const requirements = await askMultiline(rl, "Goal / requirement description");

  const inputs = await askMultiline(
    rl,
    "Input parameters (optional — e.g. @CustomerId INT — customer to filter)",
    "Empty line to skip"
  );

  const outputs = await askMultiline(
    rl,
    "Expected output (optional — columns, row count, side effects)",
    "Empty line to skip"
  );

  const businessRules = await askMultiline(
    rl,
    "Business rules (optional — validations, status filters, date rules)",
    "Empty line to skip"
  );

  const edgeCases = await askMultiline(
    rl,
    "Edge cases (optional — not found, duplicates, nulls)",
    "Empty line to skip"
  );

  const notInScope = await askMultiline(
    rl,
    "NOT in scope (optional — what this SP should NOT do)",
    "Empty line to skip"
  );

  return { requirements, inputs, outputs, businessRules, edgeCases, notInScope };
}

async function main() {
  console.log(`
  SSMS AI Assistant
  -----------------
  Connects to SQL Server, gathers schema, and builds
  a structured AI prompt for stored procedure tasks.
`);

  const rl = createPrompt();

  try {
    const baseConfig = await buildConnectionConfig(rl);
    let pool = await connect(baseConfig);

    const database = await chooseDatabase(rl, pool);
    await pool.close();

    const config = { ...baseConfig, database };
    pool = await connect(config);

    header(`Working in database: ${database}`);

    const taskType = await askChoice(rl, "What are you working on?", [
      "Create new stored procedure",
      "Modify existing stored procedure",
      "Both — modify existing and use extra tables",
    ]);

    const allTables = await listTables(pool);
    const allProcedures = await listProcedures(pool);
    const synonyms = await listSynonyms(pool);

    console.log(`\nFound ${allTables.length} tables, ${allProcedures.length} procedures, ${synonyms.length} synonyms.`);

    let selectedTables = [];
    let selectedProcedures = [];

    const needsTables = taskType !== "Modify existing stored procedure" || await askYesNo(rl, "Do you also need to select related tables?", true);
    const needsProcedure = taskType !== "Create new stored procedure";

    if (needsTables && allTables.length > 0) {
      selectedTables = await askMultiSelect(
        rl,
        "Select tables involved in this task:",
        allTables.slice(0, 200)
      );
      if (allTables.length > 200) {
        console.log(`  (Showing first 200 of ${allTables.length} tables — type custom names if needed)`);
      }
    } else if (needsTables) {
      console.log("\nNo tables found in this database.");
      const custom = await ask(rl, "Type table names manually (comma-separated)", "");
      if (custom) selectedTables = custom.split(",").map((s) => s.trim()).filter(Boolean);
    }

    if (needsProcedure && allProcedures.length > 0) {
      selectedProcedures = await askMultiSelect(
        rl,
        "Select stored procedure(s) to reference:",
        allProcedures.slice(0, 200)
      );
    } else if (needsProcedure) {
      const custom = await ask(rl, "Type procedure name manually", "");
      if (custom) selectedProcedures = [custom];
    }

    const requirements = await gatherRequirements(rl);

    header("Analyzing requirement vs selected objects");

    let schema = { tables: [], suggestedRelated: [] };
    if (selectedTables.length > 0) {
      schema = await getTableSchema(pool, selectedTables);
    }

    const analysis = analyzeRequirement(
      requirements.requirements,
      selectedTables,
      allTables,
      synonyms
    );

    if (analysis.keywordSuggestions.length > 0 || schema.suggestedRelated.length > 0) {
      console.log("\nPotential gaps detected:\n");

      for (const warning of analysis.warnings) {
        console.log(`  ⚠ ${warning}`);
      }

      for (const suggestion of analysis.keywordSuggestions) {
        console.log(`\n  • ${suggestion.hint}`);
        for (const table of suggestion.suggestedTables) {
          console.log(`    - ${table}`);
        }
      }

      if (schema.suggestedRelated.length > 0) {
        console.log("\n  • Related tables linked by foreign keys (not yet selected):");
        for (const table of schema.suggestedRelated) {
          console.log(`    - ${table}`);
        }
      }

      const addMore = await askYesNo(rl, "\nAdd more tables to the selection?", false);
      if (addMore) {
        const extra = await askMultiSelect(
          rl,
          "Select additional tables:",
          [...new Set([...schema.suggestedRelated, ...allTables.slice(0, 200)])]
        );
        selectedTables = [...new Set([...selectedTables, ...extra])];
        schema = await getTableSchema(pool, selectedTables);
      }
    } else {
      console.log("No obvious missing tables detected.");
    }

    const includeSamples = await askYesNo(rl, "Include sample rows (TOP 3) for each table?", false);

    const sampleRows = {};
    if (includeSamples) {
      for (const tableName of selectedTables) {
        sampleRows[tableName] = await getSampleRows(pool, tableName, 3);
      }
    }

    const procedureDefinitions = {};
    for (const procName of selectedProcedures) {
      procedureDefinitions[procName] = await getProcedureDefinition(pool, procName);
    }

    const prompt = buildPromptMarkdown({
      server: config.server,
      database,
      taskType,
      ...requirements,
      selectedTables,
      selectedProcedures,
      procedureDefinitions,
      schema,
      synonyms,
      analysis,
      includeSamples,
      sampleRows,
    });

    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const outputFile = path.join(OUTPUT_DIR, `sp-prompt-${database}-${timestamp}.md`);
    await fs.writeFile(outputFile, prompt, "utf8");

    const worksheetFile = path.join(ROOT, "requirement-worksheet.md");
    try {
      await fs.access(worksheetFile);
    } catch {
      await fs.writeFile(worksheetFile, buildRequirementsTemplate(), "utf8");
    }

    header("Done");
    console.log(`\nPrompt file created:\n  ${outputFile}`);
    console.log(`\nRequirement worksheet:\n  ${worksheetFile}`);
    console.log("\nNext steps:");
    console.log("  1. Open the prompt file");
    console.log("  2. Paste it into a NEW AI chat (fresh context)");
    console.log("  3. Review 'Related tables not included' section before sending");
    console.log("  4. After AI generates the SP, test in SSMS and paste errors back\n");
  } finally {
    rl.close();
    try {
      await sql.close();
    } catch {
      // pool may not exist
    }
  }
}

main().catch((error) => {
  console.error("\nUnexpected error:", error.message);
  process.exit(1);
});
