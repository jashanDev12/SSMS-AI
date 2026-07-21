import { askMultiline } from "./prompt.js";

function header(title) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

export async function gatherRequirements(rl) {
  header("Requirements");

  console.log("Describe what the stored procedure should do.");
  console.log("Tip: mention tables, actions (select/insert/update), filters, and output.\n");

  const requirements = await askMultiline(rl, "Goal / requirement description");

  const inputs = await askMultiline(
    rl,
    "Input parameters (optional — e.g. @CustomerId INT — customer to filter)",
    "Empty line to skip"
  );

  const outputs = await askMultiline(
    rl,
    "Expected output (optional — columns, row count, side effects)",
    "Empty line to skip"
  );

  const businessRules = await askMultiline(
    rl,
    "Business rules (optional — validations, status filters, date rules)",
    "Empty line to skip"
  );

  const edgeCases = await askMultiline(
    rl,
    "Edge cases (optional — not found, duplicates, nulls)",
    "Empty line to skip"
  );

  const notInScope = await askMultiline(
    rl,
    "NOT in scope (optional — what this SP should NOT do)",
    "Empty line to skip"
  );

  return { requirements, inputs, outputs, businessRules, edgeCases, notInScope };
}
