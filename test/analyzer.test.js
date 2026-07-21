import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeStoredProcedure,
} from "../src/models/analyzer.js";
import { formatStoredProcedureAnalysis } from "../src/views/analysis-view.js";

const PROCEDURE = `
CREATE OR ALTER PROCEDURE [sales].[GetCustomerOrders]
  @CustomerId INT,
  @FromDate DATETIME2 = NULL,
  @TotalCount INT OUTPUT
AS
BEGIN
  SET NOCOUNT ON;
  BEGIN TRY
    BEGIN TRANSACTION;

    SELECT o.OrderId, c.Name
    FROM sales.Orders AS o
    JOIN dbo.Customers AS c ON c.CustomerId = o.CustomerId
    WHERE o.CustomerId = @CustomerId;

    UPDATE sales.Orders SET ViewedAt = SYSUTCDATETIME()
    WHERE CustomerId = @CustomerId;

    EXEC audit.RecordAccess @CustomerId;
    COMMIT TRANSACTION;
  END TRY
  BEGIN CATCH
    ROLLBACK TRANSACTION;
    THROW;
  END CATCH
END;
`;

test("analyzes procedure parameters, dependencies, and features", () => {
  const analysis = analyzeStoredProcedure(PROCEDURE);

  assert.equal(analysis.name, "sales.GetCustomerOrders");
  assert.deepEqual(
    analysis.parameters.map(({ name }) => name),
    ["@CustomerId", "@FromDate", "@TotalCount"]
  );
  assert.equal(analysis.parameters[2].output, true);
  assert.deepEqual(
    analysis.reads.map(({ object }) => object),
    ["sales.Orders", "dbo.Customers"]
  );
  assert.deepEqual(
    analysis.writes.map(({ operation, object }) => ({ operation, object })),
    [{ operation: "UPDATE", object: "sales.Orders" }]
  );
  assert.deepEqual(
    analysis.calledProcedures.map(({ name }) => name),
    ["audit.RecordAccess"]
  );
  assert.equal(analysis.features.transactions, true);
  assert.equal(analysis.features.errorHandling, true);
  assert.equal(analysis.features.noCount, true);
});

test("ignores object-like text in comments and strings", () => {
  const analysis = analyzeStoredProcedure(`
    CREATE PROCEDURE dbo.SafeExample AS
    BEGIN
      -- SELECT * FROM dbo.NotARealDependency
      SELECT 'JOIN dbo.AlsoNotReal' AS Message
      FROM dbo.RealTable;
    END
  `);

  assert.deepEqual(analysis.reads.map(({ object }) => object), ["dbo.RealTable"]);
});

test("warns when dynamic SQL limits static analysis", () => {
  const analysis = analyzeStoredProcedure(`
    CREATE PROCEDURE dbo.DynamicExample AS
    BEGIN
      DECLARE @sql nvarchar(max) = N'SELECT * FROM dbo.RuntimeTable';
      EXEC sys.sp_executesql @sql;
    END
  `);

  assert.equal(analysis.features.dynamicSql, true);
  assert.match(analysis.warnings.join("\n"), /Dynamic SQL/);
  assert.match(formatStoredProcedureAnalysis(analysis), /deterministic static analysis/);
});

test("rejects empty SQL", () => {
  assert.throws(() => analyzeStoredProcedure("  "), /non-empty string/);
});
