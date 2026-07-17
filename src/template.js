import { formatAnalysis } from "./analyzer.js";

function formatColumns(columns) {
  return columns
    .map((col) => {
      const flags = [];
      if (!col.nullable) flags.push("NOT NULL");
      if (col.default) flags.push(`DEFAULT ${col.default}`);
      const suffix = flags.length ? ` — ${flags.join(", ")}` : "";
      return `| ${col.name} | ${col.dataType} | ${col.nullable ? "YES" : "NO"} | ${col.default ?? ""} |`;
    })
    .join("\n");
}

function formatTableSection(table, sampleRows) {
  const lines = [];
  lines.push(`### ${table.fullName}`);
  lines.push("");
  lines.push("**Primary key:** " + (table.primaryKeys.length ? table.primaryKeys.join(", ") : "(none detected)"));
  lines.push("");

  lines.push("| Column | Type | Nullable | Default |");
  lines.push("|--------|------|----------|---------|");
  lines.push(formatColumns(table.columns));
  lines.push("");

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
    for (const idx of table.indexes) {
      lines.push(`- ${idx.name}${idx.unique ? " (unique)" : ""}: ${idx.columns}`);
    }
    lines.push("");
  }

  if (sampleRows && sampleRows.length > 0) {
    lines.push("<details>");
    lines.push("<summary>Sample rows (auto-fetched)</summary>");
    lines.push("");
    lines.push("```json");
    lines.push(JSON.stringify(sampleRows, null, 2));
    lines.push("```");
    lines.push("");
    lines.push("</details>");
    lines.push("");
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
    selectedTables,
    selectedProcedures,
    procedureDefinitions,
    schema,
    synonyms,
    analysis,
    includeSamples,
  } = context;

  const lines = [];
  lines.push("# Stored Procedure AI Prompt");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`Server: \`${server}\``);
  lines.push(`Database: \`${database}\``);
  lines.push("");

  lines.push("---");
  lines.push("");
  lines.push("## Instructions for AI");
  lines.push("");
  lines.push("You are helping write or modify a SQL Server stored procedure.");
  lines.push("Use ONLY the schema and business rules below. Do not invent tables or columns.");
  lines.push("If information is missing, ask before assuming.");
  lines.push("");

  lines.push("---");
  lines.push("");
  lines.push("## 1. Task");
  lines.push("");
  lines.push(`**Type:** ${taskType}`);
  lines.push("");
  lines.push("### Goal");
  lines.push(requirements || "(not provided)");
  lines.push("");

  if (inputs) {
    lines.push("### Input parameters");
    lines.push(inputs);
    lines.push("");
  }

  if (outputs) {
    lines.push("### Expected output");
    lines.push(outputs);
    lines.push("");
  }

  if (businessRules) {
    lines.push("### Business rules");
    lines.push(businessRules);
    lines.push("");
  }

  if (edgeCases) {
    lines.push("### Edge cases");
    lines.push(edgeCases);
    lines.push("");
  }

  if (notInScope) {
    lines.push("### NOT in scope");
    lines.push(notInScope);
    lines.push("");
  }

  if (selectedProcedures.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## 2. Reference stored procedure(s)");
    lines.push("");
    for (const procName of selectedProcedures) {
      lines.push(`### ${procName}`);
      lines.push("");
      const definition = procedureDefinitions[procName];
      if (definition) {
        lines.push("```sql");
        lines.push(definition.trim());
        lines.push("```");
      } else {
        lines.push("_(definition not found)_");
      }
      lines.push("");
    }
  }

  if (schema.tables.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## 3. Table schema (auto-gathered from database)");
    lines.push("");
    for (const table of schema.tables) {
      const samples = includeSamples ? context.sampleRows?.[table.fullName] : null;
      lines.push(formatTableSection(table, samples));
    }
  }

  if (synonyms.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## 4. Synonyms");
    lines.push("");
    lines.push("| Synonym | Points to |");
    lines.push("|---------|-----------|");
    for (const syn of synonyms) {
      lines.push(`| ${syn.fullName} | ${syn.baseObject} |`);
    }
    lines.push("");
  }

  const analysisText = formatAnalysis(analysis);
  if (analysisText.trim()) {
    lines.push("---");
    lines.push("");
    lines.push("## 5. Analysis notes");
    lines.push("");
    lines.push(analysisText);
  }

  if (schema.suggestedRelated?.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## 6. Related tables not included (review if needed)");
    lines.push("");
    for (const table of schema.suggestedRelated) {
      lines.push(`- ${table}`);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("## 7. Deliverable");
  lines.push("");
  lines.push("Please provide:");
  lines.push("1. Complete `CREATE OR ALTER PROCEDURE` script");
  lines.push("2. Brief explanation of join logic and filters");
  lines.push("3. Example execution with sample parameters");
  lines.push("4. Any assumptions you had to make (should be none if schema is complete)");
  lines.push("");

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
