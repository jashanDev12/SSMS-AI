import test from "node:test";
import assert from "node:assert/strict";
import {
  extractSqlFromResponse,
  extractExplanation,
} from "../src/models/knowledge/generator.js";

test("extractSqlFromResponse pulls SQL from fenced block", () => {
  const response = "Here is the script:\n```sql\nCREATE PROCEDURE dbo.Test AS SELECT 1;\n```\nDone.";
  assert.equal(extractSqlFromResponse(response), "CREATE PROCEDURE dbo.Test AS SELECT 1;");
});

test("extractExplanation returns text after SQL block", () => {
  const response = "```sql\nSELECT 1;\n```\n\nThis query returns one row.";
  assert.match(extractExplanation(response), /one row/);
});
