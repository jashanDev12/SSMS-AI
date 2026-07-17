const KEYWORD_TABLE_HINTS = [
  { keywords: ["customer", "client", "party"], hint: "Customer / client master table" },
  { keywords: ["order", "sales", "invoice"], hint: "Order / sales header table" },
  { keywords: ["detail", "line item", "item"], hint: "Order / transaction detail table" },
  { keywords: ["product", "item master", "sku"], hint: "Product / item master table" },
  { keywords: ["payment", "receipt"], hint: "Payment / receipt table" },
  { keywords: ["employee", "staff", "user"], hint: "Employee / user table" },
  { keywords: ["inventory", "stock"], hint: "Inventory / stock table" },
  { keywords: ["audit", "log", "history"], hint: "Audit / history table" },
  { keywords: ["status", "lookup", "type"], hint: "Lookup / reference table" },
];

export function analyzeRequirement(requirements, selectedTables, allTables, synonyms) {
  const text = requirements.toLowerCase();
  const selected = new Set(selectedTables.map((name) => name.toLowerCase()));
  const all = allTables.map((name) => name.toLowerCase());

  const missingRelated = [];
  const keywordSuggestions = [];
  const warnings = [];

  for (const { keywords, hint } of KEYWORD_TABLE_HINTS) {
    const mentioned = keywords.some((word) => text.includes(word));
    if (!mentioned) continue;

    const matchingTables = allTables.filter((table) =>
      keywords.some((word) => table.toLowerCase().includes(word))
    );

    const hasSelectedMatch = matchingTables.some((table) => selected.has(table.toLowerCase()));
    if (!hasSelectedMatch) {
      keywordSuggestions.push({
        hint,
        suggestedTables: matchingTables.length > 0 ? matchingTables : [`(no table found matching: ${keywords.join(", ")})`],
      });
    }
  }

  if (/\bjoin\b|\blookup\b|\bforeign key\b|\brelated\b/i.test(requirements) && selectedTables.length < 2) {
    warnings.push("Your requirement mentions joins/relationships but fewer than 2 tables are selected.");
  }

  if (/\binsert\b|\bupdate\b|\bdelete\b/i.test(requirements) && selectedTables.length === 0) {
    warnings.push("Write operations usually need at least one target table selected.");
  }

  if (/\bsynonym\b/i.test(requirements) && synonyms.length === 0) {
    warnings.push("You mentioned synonyms but this database has none defined.");
  }

  return {
    missingRelated,
    keywordSuggestions,
    warnings,
  };
}

export function formatAnalysis(analysis) {
  const lines = [];

  if (analysis.warnings.length > 0) {
    lines.push("### Warnings");
    for (const warning of analysis.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push("");
  }

  if (analysis.keywordSuggestions.length > 0) {
    lines.push("### Suggested additional tables to review");
    for (const suggestion of analysis.keywordSuggestions) {
      lines.push(`- **${suggestion.hint}**`);
      for (const table of suggestion.suggestedTables) {
        lines.push(`  - ${table}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}
