import { formatTableSection } from "../../views/template.js";

export function chunkTable(table) {
  return formatTableSection(table);
}

export function chunkProcedure(procedureName, definition, analysis) {
  const lines = [
    `### Procedure: ${procedureName}`,
    "",
    `**Parameters:** ${analysis.parameters.length ? analysis.parameters.map((param) => `${param.name} ${param.dataType}`).join(", ") : "(none)"}`,
    "",
  ];

  if (analysis.reads?.length) {
    lines.push("**Reads:**");
    for (const item of analysis.reads) {
      lines.push(`- ${item.object}`);
    }
    lines.push("");
  }

  if (analysis.writes?.length) {
    lines.push("**Writes:**");
    for (const item of analysis.writes) {
      lines.push(`- ${item.operation}: ${item.object}`);
    }
    lines.push("");
  }

  if (analysis.calledProcedures?.length) {
    lines.push("**Calls:**");
    for (const name of analysis.calledProcedures) {
      lines.push(`- ${name}`);
    }
    lines.push("");
  }

  if (analysis.warnings?.length) {
    lines.push("**Warnings:**");
    for (const warning of analysis.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push("");
  }

  if (definition) {
    lines.push("```sql", definition.trim(), "```");
  }

  return lines.join("\n");
}

export function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

export function truncateContext(sections, maxTokens = 8000) {
  const kept = [];
  let total = 0;

  for (const section of sections) {
    const tokens = estimateTokens(section.text);
    if (total + tokens > maxTokens) break;
    kept.push(section);
    total += tokens;
  }

  return kept;
}
