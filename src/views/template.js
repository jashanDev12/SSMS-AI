import { formatRequirementAnalysis } from "./analysis-view.js";

function formatColumns(columns) {
  return columns
    .map((col) => `| ${col.name} | ${col.dataType} | ${col.nullable ? "YES" : "NO"} | ${col.default ?? ""} |`)
    .join("\n");
}

export function formatTableSection(table, sampleRows) {
  const lines = [
    `### ${table.fullName}`,
    "",
    `**Primary key:** ${table.primaryKeys.length ? table.primaryKeys.join(", ") : "(none detected)"}`,
    "",
    "| Column | Type | Nullable | Default |",
    "|--------|------|----------|---------|",
    formatColumns(table.columns),
    "",
  ];

  if (table.foreignKeys.length) {
    lines.push("**Foreign keys (outgoing):**");
    for (const fk of table.foreignKeys) {
      lines.push(`- ${fk.column} → ${fk.references} (${fk.name})`);
    }
    lines.push("");
  }
  if (table.referencedBy.length) {
    lines.push("**Referenced by (incoming):**");
    for (const ref of table.referencedBy) {
      lines.push(`- ${ref.from} → ${table.fullName}.${ref.column}`);
    }
    lines.push("");
  }
  if (table.indexes.length) {
    lines.push("**Indexes:**");
    for (const index of table.indexes) {
      lines.push(`- ${index.name}${index.unique ? " (unique)" : ""}: ${index.columns}`);
    }
    lines.push("");
  }
  if (sampleRows?.length) {
    lines.push(
      "<details>",
      "<summary>Sample rows (auto-fetched)</summary>",
      "",
      "```json",
      JSON.stringify(sampleRows, null, 2),
      "```",
      "",
      "</details>",
      ""
    );
  }
  return lines.join("\n");
}

export function buildPromptMarkdown(context) {
  const {
    server,
    database,
    taskType,
    requirements,
    inputs,
    outputs,
    businessRules,
    edgeCases,
    notInScope,
    selectedProcedures,
    procedureDefinitions,
    schema,
    synonyms,
    analysis,
    includeSamples,
  } = context;

  const lines = [
    "# Stored Procedure AI Prompt",
    "",
    `Generated: ${new Date().toISOString()}`,
    `Server: \`${server}\``,
    `Database: \`${database}\``,
    "",
    "---",
    "",
    "## Instructions for AI",
    "",
    "You are helping write or modify a SQL Server stored procedure.",
    "Use ONLY the schema and business rules below. Do not invent tables or columns.",
    "If information is missing, ask before assuming.",
    "",
    "---",
    "",
    "## 1. Task",
    "",
    `**Type:** ${taskType}`,
    "",
    "### Goal",
    requirements || "(not provided)",
    "",
  ];

  const optionalSections = [
    ["Input parameters", inputs],
    ["Expected output", outputs],
    ["Business rules", businessRules],
    ["Edge cases", edgeCases],
    ["NOT in scope", notInScope],
  ];
  for (const [heading, value] of optionalSections) {
    if (value) lines.push(`### ${heading}`, value, "");
  }

  if (selectedProcedures.length > 0) {
    lines.push("---", "", "## 2. Reference stored procedure(s)", "");
    for (const procedureName of selectedProcedures) {
      lines.push(`### ${procedureName}`, "");
      const definition = procedureDefinitions[procedureName];
      if (definition) lines.push("```sql", definition.trim(), "```");
      else lines.push("_(definition not found)_");
      lines.push("");
    }
  }

  if (schema.tables.length > 0) {
    lines.push("---", "", "## 3. Table schema (auto-gathered from database)", "");
    for (const table of schema.tables) {
      const samples = includeSamples ? context.sampleRows?.[table.fullName] : null;
      lines.push(formatTableSection(table, samples));
    }
  }

  if (synonyms.length > 0) {
    lines.push(
      "---",
      "",
      "## 4. Synonyms",
      "",
      "| Synonym | Points to |",
      "|---------|-----------|"
    );
    for (const synonym of synonyms) {
      lines.push(`| ${synonym.fullName} | ${synonym.baseObject} |`);
    }
    lines.push("");
  }

  const analysisText = formatRequirementAnalysis(analysis);
  if (analysisText.trim()) {
    lines.push("---", "", "## 5. Analysis notes", "", analysisText);
  }
  if (schema.suggestedRelated?.length > 0) {
    lines.push("---", "", "## 6. Related tables not included (review if needed)", "");
    for (const table of schema.suggestedRelated) lines.push(`- ${table}`);
    lines.push("");
  }

  lines.push(
    "---",
    "",
    "## 7. Deliverable",
    "",
    "Please provide:",
    "1. Complete `CREATE OR ALTER PROCEDURE` script",
    "2. Brief explanation of join logic and filters",
    "3. Example execution with sample parameters",
    "4. Any assumptions you had to make (should be none if schema is complete)",
    ""
  );
  return lines.join("\n");
}

export function buildRequirementsTemplate() {
  return `# Requirement worksheet (fill before running the tool, or paste answers when prompted)

## Goal
What should the stored procedure do? (one clear sentence)

## Input parameters
- @ParamName (data type) — description

## Expected output
- Result set columns OR insert/update behavior
- Expected row count (0, 1, many)

## Business rules
- Rule 1
- Rule 2

## Edge cases
- What if record not found?
- What if duplicate?
- Null handling?

## NOT in scope
- Things this SP should NOT do
`;
}
