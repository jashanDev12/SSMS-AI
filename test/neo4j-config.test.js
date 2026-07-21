import test from "node:test";
import assert from "node:assert/strict";

const ORIGINAL_ENV = { ...process.env };

test.afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

test("getNeo4jConfig reads connection settings from environment", async () => {
  process.env.NEO4J_URI = "bolt://localhost:7687";
  process.env.NEO4J_USER = "neo4j";
  process.env.NEO4J_PASSWORD = "secret";

  const { getNeo4jConfig } = await import("../src/config/neo4j.js");
  const config = getNeo4jConfig();

  assert.equal(config.uri, "bolt://localhost:7687");
  assert.equal(config.user, "neo4j");
  assert.equal(config.password, "secret");
});

test("getNeo4jConfig throws when password is missing", async () => {
  delete process.env.NEO4J_PASSWORD;
  process.env.NEO4J_URI = "bolt://localhost:7687";
  process.env.NEO4J_USER = "neo4j";

  const { getNeo4jConfig } = await import("../src/config/neo4j.js");
  assert.throws(() => getNeo4jConfig(), /NEO4J_PASSWORD is missing/);
});
