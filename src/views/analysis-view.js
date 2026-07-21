function yesNo(value) {
  return value ? "Yes" : "No";
}

export function formatStoredProcedureAnalysis(analysis, sourceName = "provided SQL") {
  const lines = [
    "# Stored Procedure Analysis",
    "",
    `**Source:** \`${sourceName}\`  `,
    `**Procedure:** \`${analysis.name ?? "(not detected)"}\`  `,
    `**Lines:** ${analysis.lineCount}`,
    "",
    "## Summary",
    "",
    `- Parameters: ${analysis.parameters.length}`,
    `- Objects read: ${analysis.reads.length}`,
    `- Write operations: ${analysis.writes.length}`,
    `- Called procedures: ${analysis.calledProcedures.length}`,
    `- Uses transactions: ${yesNo(analysis.features.transactions)}`,
    `- Uses dynamic SQL: ${yesNo(analysis.features.dynamicSql || analysis.features.possibleStringBuiltSql)}`,
    `- Has error handling: ${yesNo(analysis.features.errorHandling)}`,
    "",
  ];

  if (analysis.parameters.length) {
    lines.push("## Parameters", "", "| Name | Type | Default | Output | Line |", "|---|---|---|---|---:|");
    for (const parameter of analysis.parameters) {
      lines.push(`| ${parameter.name} | ${parameter.dataType} | ${parameter.default ?? ""} | ${yesNo(parameter.output)} | ${parameter.line} |`);
    }
    lines.push("");
  }

  lines.push("## Data access", "");
  if (analysis.objectOperations.length) {
    lines.push("| Operation | Object | First detected line |", "|---|---|---:|");
    for (const item of analysis.objectOperations) {
      lines.push(`| ${item.operation} | ${item.object} | ${item.line} |`);
    }
  } else {
    lines.push("No permanent object access was detected.");
  }
  lines.push("");

  if (analysis.calledProcedures.length) {
    lines.push("## Called procedures", "");
    for (const procedure of analysis.calledProcedures) {
      lines.push(`- \`${procedure.name}\` (line ${procedure.line})`);
    }
    lines.push("");
  }

  lines.push(
    "## Control and safety features",
    "",
    `- Branches: ${yesNo(analysis.features.branches)}`,
    `- Loops: ${yesNo(analysis.features.loops)}`,
    `- Cursors: ${yesNo(analysis.features.cursors)}`,
    `- Temporary objects: ${yesNo(analysis.features.temporaryObjects)}`,
    `- Result-producing SELECT statements: ${yesNo(analysis.features.resultSets)}`,
    `- SET NOCOUNT ON: ${yesNo(analysis.features.noCount)}`,
    ""
  );

  if (analysis.warnings.length) {
    lines.push("## Review warnings", "");
    for (const warning of analysis.warnings) lines.push(`- ${warning}`);
    lines.push("");
  }

  lines.push(
    "## Interpretation note",
    "",
    "This is deterministic static analysis. Dynamic SQL, runtime data, permissions, triggers, and unresolved cross-database objects can change actual behavior.",
    ""
  );
  return lines.join("\n");
}

export function formatRequirementAnalysis(analysis) {
  const lines = [];
  if (analysis.warnings.length > 0) {
    lines.push("### Warnings");
    for (const warning of analysis.warnings) lines.push(`- ${warning}`);
    lines.push("");
  }
  if (analysis.keywordSuggestions.length > 0) {
    lines.push("### Suggested additional tables to review");
    for (const suggestion of analysis.keywordSuggestions) {
      lines.push(`- **${suggestion.hint}**`);
      for (const table of suggestion.suggestedTables) lines.push(`  - ${table}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
