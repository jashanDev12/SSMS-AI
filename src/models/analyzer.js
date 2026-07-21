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

const IDENTIFIER_PART = String.raw`(?:\[[^\]]+\]|[#@]?[A-Za-z_][\w$#@]*)`;
const OBJECT_NAME = String.raw`${IDENTIFIER_PART}(?:\s*\.\s*${IDENTIFIER_PART}){0,3}`;

function cleanIdentifier(value) {
  return value
    .replace(/\s+/g, "")
    .split(".")
    .map((part) => part.replace(/^\[|\]$/g, ""))
    .join(".");
}

function stripCommentsAndStrings(sql) {
  let result = "";
  let state = "normal";

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    const next = sql[i + 1];

    if (state === "lineComment") {
      if (char === "\n") {
        state = "normal";
        result += "\n";
      } else {
        result += " ";
      }
    } else if (state === "blockComment") {
      if (char === "*" && next === "/") {
        result += "  ";
        i += 1;
        state = "normal";
      } else {
        result += char === "\n" ? "\n" : " ";
      }
    } else if (state === "string") {
      if (char === "'" && next === "'") {
        result += "  ";
        i += 1;
      } else if (char === "'") {
        result += " ";
        state = "normal";
      } else {
        result += char === "\n" ? "\n" : " ";
      }
    } else if (char === "-" && next === "-") {
      result += "  ";
      i += 1;
      state = "lineComment";
    } else if (char === "/" && next === "*") {
      result += "  ";
      i += 1;
      state = "blockComment";
    } else if (char === "'") {
      result += " ";
      state = "string";
    } else {
      result += char;
    }
  }
  return result;
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function collectMatches(text, regex, mapper) {
  const matches = [];
  for (const match of text.matchAll(regex)) {
    matches.push(mapper(match, lineNumberAt(text, match.index)));
  }
  return matches;
}

function uniqueBy(items, keyBuilder) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyBuilder(item).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseParameters(sqlWithoutComments) {
  const headerMatch = sqlWithoutComments.match(
    new RegExp(String.raw`\b(?:CREATE\s+(?:OR\s+ALTER\s+)?|ALTER\s+)PROCEDURE\s+${OBJECT_NAME}([\s\S]*?)\bAS\b`, "i")
  );
  if (!headerMatch) return [];

  const parameterText = headerMatch[1];
  const parameterRegex = /(@[A-Za-z_][\w$#@]*)\s+([A-Za-z_][\w]*(?:\s*\([^)]*\))?)(?:\s*=\s*([^,\n]+?))?\s*(OUTPUT|OUT)?\s*(?=,|\n|$)/gi;
  return collectMatches(parameterText, parameterRegex, (match) => ({
    name: match[1],
    dataType: match[2].replace(/\s+/g, ""),
    default: match[3]?.trim() ?? null,
    output: Boolean(match[4]),
    line: lineNumberAt(sqlWithoutComments, headerMatch.index + headerMatch[0].indexOf(parameterText) + match.index),
  }));
}

function collectObjectOperations(cleanSql) {
  const patterns = [
    { operation: "READ", regex: new RegExp(String.raw`\b(?:FROM|JOIN)\s+(${OBJECT_NAME})`, "gi") },
    { operation: "INSERT", regex: new RegExp(String.raw`\bINSERT\s+(?:INTO\s+)?(${OBJECT_NAME})`, "gi") },
    { operation: "UPDATE", regex: new RegExp(String.raw`\bUPDATE\s+(${OBJECT_NAME})`, "gi") },
    { operation: "DELETE", regex: new RegExp(String.raw`\bDELETE\s+(?:FROM\s+)?(${OBJECT_NAME})`, "gi") },
    { operation: "MERGE", regex: new RegExp(String.raw`\bMERGE\s+(?:INTO\s+)?(${OBJECT_NAME})`, "gi") },
  ];

  const operations = patterns.flatMap(({ operation, regex }) =>
    collectMatches(cleanSql, regex, (match, line) => ({
      operation,
      object: cleanIdentifier(match[1]),
      line,
    }))
  );

  const aliases = new Set(
    collectMatches(
      cleanSql,
      /\bWITH\s+([A-Za-z_][\w$#@]*)\s+AS\s*\(/gi,
      (match) => match[1].toLowerCase()
    )
  );

  return uniqueBy(
    operations.filter(({ object }) => {
      const normalized = object.toLowerCase();
      return !normalized.startsWith("@") && !normalized.startsWith("#") && !aliases.has(normalized);
    }),
    (item) => `${item.operation}:${item.object}`
  ).sort((a, b) => a.line - b.line);
}

function collectCalledProcedures(cleanSql) {
  const regex = new RegExp(
    String.raw`\bEXEC(?:UTE)?\s+(?:@[A-Za-z_][\w$#@]*\s*=\s*)?(${OBJECT_NAME})`,
    "gi"
  );
  return uniqueBy(
    collectMatches(cleanSql, regex, (match, line) => ({
      name: cleanIdentifier(match[1]),
      line,
    })).filter(({ name }) => !name.startsWith("@")),
    (item) => item.name
  );
}

function detectFeatures(cleanSql, originalSql) {
  const tests = [
    ["transactions", /\bBEGIN\s+TRAN(?:SACTION)?\b|\bCOMMIT(?:\s+TRAN(?:SACTION)?)?\b|\bROLLBACK(?:\s+TRAN(?:SACTION)?)?\b/i],
    ["errorHandling", /\bBEGIN\s+TRY\b|\bBEGIN\s+CATCH\b|\bTHROW\b|\bRAISERROR\b/i],
    ["dynamicSql", /\bsp_executesql\b|\bEXEC(?:UTE)?\s*\(/i],
    ["temporaryObjects", /(?:^|[^\w])#[A-Za-z_][\w$#@]*|\bDECLARE\s+@[A-Za-z_][\w$#@]*\s+TABLE\b/i],
    ["cursors", /\bDECLARE\s+\w+\s+CURSOR\b/i],
    ["loops", /\bWHILE\b/i],
    ["branches", /\bIF\b|\bELSE\b/i],
    ["resultSets", /\bSELECT\b/i],
  ];

  const features = Object.fromEntries(tests.map(([name, regex]) => [name, regex.test(cleanSql)]));
  features.noCount = /\bSET\s+NOCOUNT\s+ON\b/i.test(cleanSql);
  features.possibleStringBuiltSql =
    /\b(?:SET|SELECT)\s+@[A-Za-z_][\w$#@]*\s*(?:=|\+=)\s*(?:N)?'/i.test(originalSql);
  return features;
}

function buildWarnings(analysis) {
  const warnings = [];
  if (!analysis.name) warnings.push("A CREATE/ALTER PROCEDURE declaration was not detected.");
  if (analysis.features.dynamicSql || analysis.features.possibleStringBuiltSql) {
    warnings.push("Dynamic SQL is present; some object dependencies and behavior cannot be resolved statically.");
  }
  if (analysis.features.transactions && !analysis.features.errorHandling) {
    warnings.push("Transactions are used without an obvious TRY/CATCH block.");
  }
  if (!analysis.features.noCount) warnings.push("SET NOCOUNT ON was not detected.");
  if (analysis.features.cursors || analysis.features.loops) {
    warnings.push("Cursor or loop processing may require a performance review.");
  }
  if (analysis.objectOperations.length === 0) {
    warnings.push("No permanent table or view references were detected.");
  }
  return warnings;
}

export function analyzeStoredProcedure(sqlText) {
  if (typeof sqlText !== "string" || !sqlText.trim()) {
    throw new TypeError("Stored procedure SQL must be a non-empty string.");
  }

  const cleanSql = stripCommentsAndStrings(sqlText);
  const declaration = cleanSql.match(
    new RegExp(String.raw`\b(?:CREATE\s+(?:OR\s+ALTER\s+)?|ALTER\s+)PROCEDURE\s+(${OBJECT_NAME})`, "i")
  );
  const objectOperations = collectObjectOperations(cleanSql);
  const features = detectFeatures(cleanSql, sqlText);
  const analysis = {
    name: declaration ? cleanIdentifier(declaration[1]) : null,
    parameters: parseParameters(cleanSql),
    objectOperations,
    calledProcedures: collectCalledProcedures(cleanSql),
    features,
    lineCount: sqlText.split(/\r?\n/).length,
  };

  analysis.reads = uniqueBy(
    objectOperations.filter(({ operation }) => operation === "READ").map(({ object, line }) => ({ object, line })),
    (item) => item.object
  );
  analysis.writes = uniqueBy(
    objectOperations.filter(({ operation }) => operation !== "READ"),
    (item) => `${item.operation}:${item.object}`
  );
  analysis.warnings = buildWarnings(analysis);
  return analysis;
}

export function analyzeRequirement(requirements, selectedTables, allTables, synonyms) {
  const text = requirements.toLowerCase();
  const selected = new Set(selectedTables.map((name) => name.toLowerCase()));
  const keywordSuggestions = [];
  const warnings = [];

  for (const { keywords, hint } of KEYWORD_TABLE_HINTS) {
    if (!keywords.some((word) => text.includes(word))) continue;
    const matchingTables = allTables.filter((table) =>
      keywords.some((word) => table.toLowerCase().includes(word))
    );
    if (!matchingTables.some((table) => selected.has(table.toLowerCase()))) {
      keywordSuggestions.push({
        hint,
        suggestedTables: matchingTables.length > 0
          ? matchingTables
          : [`(no table found matching: ${keywords.join(", ")})`],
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

  return { missingRelated: [], keywordSuggestions, warnings };
}
