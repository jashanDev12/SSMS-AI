import { chat } from "../ollama-client.js";

const SYSTEM_PROMPT = `You are a senior SQL Server T-SQL developer.
Use ONLY the schema and procedure context provided by the user.
Do not invent tables, columns, or parameters.
If required information is missing, state assumptions clearly before the script.

Requirements for generated stored procedures:
- Use CREATE OR ALTER PROCEDURE
- Include SET NOCOUNT ON
- Validate input parameters where appropriate
- Use TRY/CATCH with meaningful error handling
- Prefer set-based operations over cursors
- Use schema-qualified object names (e.g. dbo.TableName)

Respond with:
1. A complete T-SQL script in a single \`\`\`sql code block
2. A brief explanation section after the code block covering join logic, filters, and assumptions`;

function buildUserPrompt(requirements, contextText) {
  const sections = [
    "## Retrieved schema context",
    contextText || "(no context retrieved — sync the database first)",
    "",
    "## Task",
    requirements.requirements || "(not provided)",
  ];

  const optional = [
    ["Input parameters", requirements.inputs],
    ["Expected output", requirements.outputs],
    ["Business rules", requirements.businessRules],
    ["Edge cases", requirements.edgeCases],
    ["NOT in scope", requirements.notInScope],
  ];

  for (const [heading, value] of optional) {
    if (value) {
      sections.push("", `### ${heading}`, value);
    }
  }

  sections.push("", "Generate the stored procedure now.");
  return sections.join("\n");
}

export function extractSqlFromResponse(response) {
  const fenced = response.match(/```sql\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();

  const generic = response.match(/```\s*([\s\S]*?)```/);
  if (generic) return generic[1].trim();

  return response.trim();
}

export function extractExplanation(response) {
  const afterSql = response.split(/```sql[\s\S]*?```/i)[1];
  if (afterSql?.trim()) return afterSql.trim();
  return "No separate explanation provided by the model.";
}

export async function generateStoredProcedure(requirements, contextText) {
  const userPrompt = buildUserPrompt(requirements, contextText);
  const response = await chat([
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
  ]);

  return {
    sql: extractSqlFromResponse(response),
    explanation: extractExplanation(response),
    rawResponse: response,
    userPrompt,
  };
}
