import { embed } from "../ollama-client.js";
import { runQuery } from "../neo4j-client.js";
import { truncateContext } from "./chunker.js";

function nodeKey(node) {
  const labels = node.labels ?? [];
  const props = node.properties ?? {};
  const kind = labels.includes("Procedure") ? "Procedure" : "Table";
  return `${kind}:${props.fullName}`;
}

export async function retrieve(databaseName, requirementText, options = {}) {
  const { topK = 8, maxTokens = 8000 } = options;
  const queryEmbedding = await embed(requirementText);

  const vectorResult = await runQuery(
    `
    CALL db.index.vector.queryNodes('schema_embeddings', $topK, $queryEmbedding)
    YIELD node, score
    WHERE node.database = $databaseName
    RETURN node, score, labels(node) AS labels
    ORDER BY score DESC
  `,
    { topK, queryEmbedding, databaseName }
  );

  const seedNodes = vectorResult.records.map((record) => ({
    node: record.get("node"),
    score: record.get("score"),
    labels: record.get("labels"),
  }));

  const expanded = new Map();

  for (const seed of seedNodes) {
    const key = nodeKey(seed.node);
    expanded.set(key, {
      fullName: seed.node.properties.fullName,
      kind: seed.labels.includes("Procedure") ? "Procedure" : "Table",
      text: seed.node.properties.text,
      score: seed.score,
      source: "vector",
    });

    const neighborResult = await runQuery(
      `
      MATCH (n { database: $databaseName, fullName: $fullName })
      MATCH (n)-[:FK_TO|REFERENCED_BY|READS|WRITES|CALLS*1..2]-(related)
      WHERE related:Table OR related:Procedure
      RETURN DISTINCT related, labels(related) AS labels
      LIMIT 20
    `,
      { databaseName, fullName: seed.node.properties.fullName }
    );

    for (const record of neighborResult.records) {
      const related = record.get("related");
      const labels = record.get("labels");
      const relatedKey = nodeKey(related);
      if (expanded.has(relatedKey)) continue;
      expanded.set(relatedKey, {
        fullName: related.properties.fullName,
        kind: labels.includes("Procedure") ? "Procedure" : "Table",
        text: related.properties.text,
        score: seed.score * 0.85,
        source: "graph",
      });
    }
  }

  const ranked = [...expanded.values()].sort((a, b) => b.score - a.score);
  const sections = ranked.map((item) => ({
    fullName: item.fullName,
    kind: item.kind,
    text: item.text,
    score: item.score,
    source: item.source,
  }));

  const contextSections = truncateContext(sections, maxTokens);
  const contextText = contextSections.map((section) => section.text).join("\n\n---\n\n");

  return {
    contextText,
    sections: contextSections,
    seedCount: seedNodes.length,
    totalCandidates: ranked.length,
  };
}
