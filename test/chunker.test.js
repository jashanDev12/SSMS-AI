import test from "node:test";
import assert from "node:assert/strict";
import { chunkTable, chunkProcedure, truncateContext } from "../src/models/knowledge/chunker.js";

const sampleTable = {
  fullName: "dbo.Customers",
  schema: "dbo",
  name: "Customers",
  columns: [
    { name: "CustomerId", dataType: "int", nullable: false, default: null },
    { name: "Name", dataType: "nvarchar(100)", nullable: false, default: null },
  ],
  primaryKeys: ["CustomerId"],
  foreignKeys: [],
  referencedBy: [],
  indexes: [],
};

test("chunkTable formats schema similar to prompt template", () => {
  const text = chunkTable(sampleTable);
  assert.match(text, /### dbo\.Customers/);
  assert.match(text, /CustomerId/);
  assert.match(text, /\*\*Primary key:\*\* CustomerId/);
});

test("chunkProcedure includes parameters and SQL body", () => {
  const analysis = {
    parameters: [{ name: "@CustomerId", dataType: "INT" }],
    reads: [{ object: "dbo.Customers", line: 5 }],
    writes: [],
    calledProcedures: [],
    warnings: [],
  };
  const text = chunkProcedure(
    "dbo.GetCustomer",
    "CREATE PROCEDURE dbo.GetCustomer AS SELECT 1",
    analysis
  );
  assert.match(text, /Procedure: dbo\.GetCustomer/);
  assert.match(text, /@CustomerId INT/);
  assert.match(text, /CREATE PROCEDURE/);
});

test("truncateContext respects token budget", () => {
  const sections = [
    { text: "a".repeat(4000) },
    { text: "b".repeat(4000) },
    { text: "c".repeat(4000) },
  ];
  const kept = truncateContext(sections, 2000);
  assert.equal(kept.length, 2);
});
