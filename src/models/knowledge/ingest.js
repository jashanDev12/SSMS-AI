import { EMBEDDING_DIMENSIONS } from "../../config/ollama.js";
import {
  listTables,
  listProcedures,
  getTableSchema,
  getProcedureDefinition,
} from "../schema.js";
import { analyzeStoredProcedure } from "../analyzer.js";
import { embed } from "../ollama-client.js";
import { ensureVectorIndex, runWriteTransaction } from "../neo4j-client.js";
import { chunkTable, chunkProcedure } from "./chunker.js";

function splitTableName(fullName) {
  const parts = fullName.split(".");
  if (parts.length === 1) return { schema: "dbo", name: parts[0] };
  return { schema: parts[0], name: parts[1] };
}

async function upsertDatabase(tx, databaseName) {
  await tx.run(
    `
    MERGE (d:Database { name: $databaseName })
    ON CREATE SET d.syncedAt = datetime()
    ON MATCH SET d.syncedAt = datetime()
  `,
    { databaseName }
  );
}

async function upsertTable(tx, databaseName, table, embedding) {
  const text = chunkTable(table);
  await tx.run(
    `
    MATCH (d:Database { name: $databaseName })
    MERGE (t:Table { database: $databaseName, fullName: $fullName })
    SET t.schema = $schema,
        t.name = $name,
        t.text = $text,
        t.embedding = $embedding,
        t.syncedAt = datetime()
    MERGE (d)-[:HAS_TABLE]->(t)
  `,
    {
      databaseName,
      fullName: table.fullName,
      schema: table.schema,
      name: table.name,
      text,
      embedding,
    }
  );

  for (const column of table.columns) {
    await tx.run(
      `
      MATCH (t:Table { database: $databaseName, fullName: $fullName })
      MERGE (c:Column { database: $databaseName, tableName: $fullName, name: $columnName })
      SET c.dataType = $dataType,
          c.nullable = $nullable,
          c.defaultValue = $defaultValue
      MERGE (t)-[:HAS_COLUMN]->(c)
    `,
      {
        databaseName,
        fullName: table.fullName,
        columnName: column.name,
        dataType: column.dataType,
        nullable: column.nullable,
        defaultValue: column.default ?? null,
      }
    );
  }
}

async function upsertForeignKeys(tx, databaseName, tables) {
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      const refParts = fk.references.split(".");
      const refSchema = refParts[0];
      const refTable = refParts[1];
      const refFullName = `${refSchema}.${refTable}`;

      await tx.run(
        `
        MATCH (parent:Table { database: $databaseName, fullName: $parentFullName })
        MATCH (ref:Table { database: $databaseName, fullName: $refFullName })
        MERGE (parent)-[r:FK_TO { name: $fkName, column: $column, referencedColumn: $referencedColumn }]->(ref)
      `,
        {
          databaseName,
          parentFullName: table.fullName,
          refFullName,
          fkName: fk.name,
          column: fk.column,
          referencedColumn: refParts[2] ?? null,
        }
      );

      await tx.run(
        `
        MATCH (parent:Table { database: $databaseName, fullName: $parentFullName })
        MATCH (ref:Table { database: $databaseName, fullName: $refFullName })
        MERGE (ref)-[r:REFERENCED_BY { name: $fkName, column: $referencedColumn, fromColumn: $column }]->(parent)
      `,
        {
          databaseName,
          parentFullName: table.fullName,
          refFullName,
          fkName: fk.name,
          column: fk.column,
          referencedColumn: refParts[2] ?? null,
        }
      );
    }
  }
}

async function upsertProcedure(tx, databaseName, procedureName, definition, analysis, embedding) {
  const text = chunkProcedure(procedureName, definition, analysis);
  const { schema, name } = splitTableName(procedureName);

  await tx.run(
    `
    MATCH (d:Database { name: $databaseName })
    MERGE (p:Procedure { database: $databaseName, fullName: $fullName })
    SET p.schema = $schema,
        p.name = $name,
        p.definition = $definition,
        p.text = $text,
        p.analysisJson = $analysisJson,
        p.embedding = $embedding,
        p.syncedAt = datetime()
    MERGE (d)-[:HAS_PROCEDURE]->(p)
  `,
    {
      databaseName,
      fullName: procedureName,
      schema,
      name,
      definition: definition ?? "",
      text,
      analysisJson: JSON.stringify(analysis),
      embedding,
    }
  );

  for (const read of analysis.reads ?? []) {
    const objectName = read.object.split(".").slice(-2).join(".");
    await tx.run(
      `
      MATCH (p:Procedure { database: $databaseName, fullName: $procedureName })
      MATCH (t:Table { database: $databaseName, fullName: $tableName })
      MERGE (p)-[:READS]->(t)
    `,
      { databaseName, procedureName, tableName: objectName }
    );
  }

  for (const write of analysis.writes ?? []) {
    const objectName = write.object.split(".").slice(-2).join(".");
    await tx.run(
      `
      MATCH (p:Procedure { database: $databaseName, fullName: $procedureName })
      MATCH (t:Table { database: $databaseName, fullName: $tableName })
      MERGE (p)-[r:WRITES { operation: $operation }]->(t)
    `,
      { databaseName, procedureName, tableName: objectName, operation: write.operation }
    );
  }

  for (const called of analysis.calledProcedures ?? []) {
    await tx.run(
      `
      MATCH (p:Procedure { database: $databaseName, fullName: $procedureName })
      MATCH (c:Procedure { database: $databaseName, fullName: $calledName })
      MERGE (p)-[:CALLS]->(c)
    `,
      { databaseName, procedureName, calledName: called }
    );
  }
}

function validateEmbedding(embedding) {
  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Embedding dimension mismatch: expected ${EMBEDDING_DIMENSIONS}, got ${embedding.length}. Check OLLAMA_EMBED_MODEL.`
    );
  }
}

export async function syncKnowledge(pool, databaseName, options = {}) {
  const { tablesOnly = false, proceduresOnly = false, tableFilter = null } = options;

  await ensureVectorIndex();

  let tableNames = [];
  if (!proceduresOnly) {
    const allTables = await listTables(pool);
    tableNames = tableFilter?.length ? tableFilter : allTables;
  }

  let procedureNames = [];
  if (!tablesOnly) {
    procedureNames = await listProcedures(pool);
  }

  const schema = tableNames.length > 0 ? await getTableSchema(pool, tableNames) : { tables: [] };

  const tablePayloads = [];
  for (const table of schema.tables) {
    const embedding = await embed(chunkTable(table));
    validateEmbedding(embedding);
    tablePayloads.push({ table, embedding });
    process.stdout.write(`  Embedded table: ${table.fullName}\n`);
  }

  const procedurePayloads = [];
  for (const procedureName of procedureNames) {
    const definition = await getProcedureDefinition(pool, procedureName);
    if (!definition) continue;
    const analysis = analyzeStoredProcedure(definition);
    const embedding = await embed(chunkProcedure(procedureName, definition, analysis));
    validateEmbedding(embedding);
    procedurePayloads.push({ procedureName, definition, analysis, embedding });
    process.stdout.write(`  Embedded procedure: ${procedureName}\n`);
  }

  await runWriteTransaction(async (tx) => {
    await upsertDatabase(tx, databaseName);

    for (const { table, embedding } of tablePayloads) {
      await upsertTable(tx, databaseName, table, embedding);
    }

    if (schema.tables.length > 0) {
      await upsertForeignKeys(tx, databaseName, schema.tables);
    }

    for (const { procedureName, definition, analysis, embedding } of procedurePayloads) {
      await upsertProcedure(tx, databaseName, procedureName, definition, analysis, embedding);
    }
  });

  return {
    databaseName,
    tablesSynced: tablePayloads.length,
    proceduresSynced: procedurePayloads.length,
    embeddingsCreated: tablePayloads.length + procedurePayloads.length,
  };
}
