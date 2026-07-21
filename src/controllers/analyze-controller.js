import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { analyzeStoredProcedure } from "../models/analyzer.js";
import { formatStoredProcedureAnalysis } from "../views/analysis-view.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUTPUT_DIR = path.join(ROOT, "output");

function safeFilePart(value) {
  return value.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "procedure";
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export async function analyzeProcedureFile(input) {
  const sourceName = input === "-" ? "standard input" : path.resolve(input);
  const sqlText = input === "-" ? await readStdin() : await fs.readFile(sourceName, "utf8");
  const analysis = analyzeStoredProcedure(sqlText);
  const markdown = formatStoredProcedureAnalysis(analysis, sourceName);

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const baseName = safeFilePart(analysis.name ?? path.basename(sourceName, path.extname(sourceName)));
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const markdownFile = path.join(OUTPUT_DIR, `analysis-${baseName}-${timestamp}.md`);
  const jsonFile = path.join(OUTPUT_DIR, `analysis-${baseName}-${timestamp}.json`);

  await Promise.all([
    fs.writeFile(markdownFile, markdown, "utf8"),
    fs.writeFile(jsonFile, `${JSON.stringify(analysis, null, 2)}\n`, "utf8"),
  ]);

  return { analysis, markdownFile, jsonFile };
}
