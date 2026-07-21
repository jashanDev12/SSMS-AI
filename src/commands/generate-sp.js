#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { sql } from "../models/database.js";
import { connect } from "../models/database.js";
import { closeNeo4j } from "../models/neo4j-client.js";
import { createPrompt } from "../views/prompt.js";
import { gatherRequirements } from "../views/requirements.js";
import {
  connectFromEnvironment,
  selectDatabase,
  buildDatabaseConnection,
} from "../controllers/connection-controller.js";
import { runGenerate } from "../controllers/knowledge-controller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUTPUT_DIR = path.join(ROOT, "output");

function header(title) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

function buildMarkdownOutput(database, requirements, generated, retrieval) {
  const lines = [
    "# Generated Stored Procedure",
    "",
    `Database: \`${database}\``,
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Requirement",
    requirements.requirements || "(not provided)",
    "",
  ];

  const optional = [
    ["Input parameters", requirements.inputs],
    ["Expected output", requirements.outputs],
    ["Business rules", requirements.businessRules],
    ["Edge cases", requirements.edgeCases],
    ["NOT in scope", requirements.notInScope],
  ];

  for (const [heading, value] of optional) {
    if (value) lines.push(`### ${heading}`, value, "");
  }

  lines.push(
    "## Retrieved context",
    "",
    `Sections used: ${retrieval.sections.length}`,
    ""
  );

  for (const section of retrieval.sections) {
    lines.push(`- ${section.kind} \`${section.fullName}\` (score: ${section.score.toFixed(3)}, ${section.source})`);
  }

  lines.push("", "## Explanation", "", generated.explanation, "");
  return lines.join("\n");
}

async function main() {
  console.log(`
  SSMS AI — Local SP Generator
  ----------------------------
  Uses Neo4j (schema graph + vectors) and Ollama to generate stored procedures.
`);

  const rl = createPrompt();

  try {
    const environmentConfig = await connectFromEnvironment();
    const database = await selectDatabase(rl, environmentConfig.connectionString);
    const databaseConnection = buildDatabaseConnection(
      environmentConfig.connectionString,
      database
    );
    const pool = await connect(databaseConnection);

    header(`Working in database: ${database}`);
    const requirements = await gatherRequirements(rl);

    const { generated, retrieval } = await runGenerate(database, requirements);

    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const sqlFile = path.join(OUTPUT_DIR, `sp-generated-${database}-${timestamp}.sql`);
    const mdFile = path.join(OUTPUT_DIR, `sp-generated-${database}-${timestamp}.md`);

    await fs.writeFile(sqlFile, `${generated.sql}\n`, "utf8");
    await fs.writeFile(
      mdFile,
      buildMarkdownOutput(database, requirements, generated, retrieval),
      "utf8"
    );

    header("Done");
    console.log(`\nGenerated SQL:\n  ${sqlFile}`);
    console.log(`Explanation:\n  ${mdFile}`);
    console.log("\nNext steps:");
    console.log("  1. Review the generated script in SSMS");
    console.log("  2. Test with sample parameters");
    console.log("  3. Re-run npm run sync after schema changes\n");

    await pool.close();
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
  console.error("\nGeneration failed:", error.message);
  process.exit(1);
});
