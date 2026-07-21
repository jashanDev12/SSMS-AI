import test from "node:test";
import assert from "node:assert/strict";
import { connectionStringForDatabase } from "../src/config/database.js";

test("replaces the database in a SQL Server connection string", () => {
  const result = connectionStringForDatabase(
    "Server=localhost;Database=master;User Id=test;Password=secret",
    "Sales"
  );

  assert.match(result, /Database=Sales$/);
  assert.doesNotMatch(result, /Database=master/i);
  assert.match(result, /Password=secret/);
});

test("rejects unsafe database names", () => {
  assert.throws(
    () => connectionStringForDatabase("Server=localhost", "Sales;Encrypt=false"),
    /Invalid database name/
  );
});
