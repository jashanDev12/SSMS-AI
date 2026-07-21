import neo4j from "neo4j-driver";
import { getNeo4jConfig } from "../config/neo4j.js";

let driver = null;

export function getDriver() {
  if (!driver) {
    const { uri, user, password } = getNeo4jConfig();
    driver = neo4j.driver(uri, neo4j.auth.basic(user, password));
  }
  return driver;
}

export async function verifyNeo4jConnection() {
  const session = getDriver().session();
  try {
    await session.run("RETURN 1 AS ok");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    await session.close();
  }
}

export async function runQuery(cypher, params = {}) {
  const session = getDriver().session();
  try {
    return await session.run(cypher, params);
  } finally {
    await session.close();
  }
}

export async function runWriteTransaction(work) {
  const session = getDriver().session();
  try {
    return await session.executeWrite(work);
  } finally {
    await session.close();
  }
}

export async function closeNeo4j() {
  if (driver) {
    await driver.close();
    driver = null;
  }
}

export async function ensureVectorIndex() {
  await runQuery(`
    CREATE VECTOR INDEX schema_embeddings IF NOT EXISTS
    FOR (n:Table|Procedure) ON (n.embedding)
    OPTIONS {
      indexConfig: {
        \`vector.dimensions\`: 768,
        \`vector.similarity_function\`: 'cosine'
      }
    }
  `);
}

export async function databaseHasKnowledge(databaseName) {
  const result = await runQuery(
    `
    MATCH (d:Database { name: $databaseName })-[:HAS_TABLE|HAS_PROCEDURE]->(n)
    RETURN count(n) AS nodeCount
    LIMIT 1
  `,
    { databaseName }
  );
  const count = result.records[0]?.get("nodeCount");
  return neo4j.isInt(count) ? count.toNumber() > 0 : Number(count) > 0;
}
