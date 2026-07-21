import { verifyNeo4jConnection, databaseHasKnowledge } from "../models/neo4j-client.js";
import { checkOllamaHealth } from "../models/ollama-client.js";
import { syncKnowledge } from "../models/knowledge/ingest.js";
import { retrieve } from "../models/knowledge/retriever.js";
import { generateStoredProcedure } from "../models/knowledge/generator.js";

function header(title) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

export async function ensureServicesReady() {
  header("Checking Neo4j and Ollama");

  const neo4j = await verifyNeo4jConnection();
  if (!neo4j.ok) {
    throw new Error(`Neo4j connection failed: ${neo4j.error}\nStart Neo4j with: npm run neo4j:up`);
  }
  console.log("Neo4j: connected.");

  const ollama = await checkOllamaHealth();
  if (!ollama.ok) {
    throw new Error(ollama.error);
  }
  console.log("Ollama: ready.");
}

export async function runSync(pool, databaseName, options = {}) {
  await ensureServicesReady();
  header(`Syncing knowledge: ${databaseName}`);

  const result = await syncKnowledge(pool, databaseName, options);

  console.log("\nSync complete:");
  console.log(`  Tables:      ${result.tablesSynced}`);
  console.log(`  Procedures:  ${result.proceduresSynced}`);
  console.log(`  Embeddings:  ${result.embeddingsCreated}`);

  return result;
}

export async function runGenerate(databaseName, requirements) {
  await ensureServicesReady();

  const hasKnowledge = await databaseHasKnowledge(databaseName);
  if (!hasKnowledge) {
    throw new Error(
      `No synced knowledge found for database "${databaseName}". Run: npm run sync`
    );
  }

  header("Retrieving relevant schema context");
  const requirementText = [
    requirements.requirements,
    requirements.inputs,
    requirements.outputs,
    requirements.businessRules,
    requirements.edgeCases,
  ]
    .filter(Boolean)
    .join("\n");

  const retrieval = await retrieve(databaseName, requirementText);
  console.log(`Retrieved ${retrieval.sections.length} context sections (${retrieval.seedCount} vector hits).`);

  header("Generating stored procedure with Ollama");
  const generated = await generateStoredProcedure(requirements, retrieval.contextText);

  return { generated, retrieval };
}
