#!/usr/bin/env node

import process from "node:process";
import { analyzeProcedureFile } from "../controllers/analyze-controller.js";

function usage() {
  console.log(`
Stored Procedure Analyzer

Usage:
  npm run analyze -- path/to/procedure.sql
  cat procedure.sql | npm run analyze -- -

Creates a Markdown report and a JSON evidence file in output/.
`);
}

async function main() {
  const input = process.argv[2];
  if (!input || input === "--help" || input === "-h") {
    usage();
    process.exitCode = input ? 0 : 1;
    return;
  }

  const { analysis, markdownFile, jsonFile } = await analyzeProcedureFile(input);
  console.log(`Analyzed: ${analysis.name ?? "(procedure name not detected)"}`);
  console.log(`Markdown: ${markdownFile}`);
  console.log(`JSON:     ${jsonFile}`);
  if (analysis.warnings.length) {
    console.log(`Warnings: ${analysis.warnings.length} (review the Markdown report)`);
  }
}

main().catch((error) => {
  console.error(`Analysis failed: ${error.message}`);
  process.exitCode = 1;
});
