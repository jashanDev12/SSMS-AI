import { query } from "./db.js";

function splitName(fullName) {
  const parts = fullName.split(".").map((part) => part.replace(/[\[\]]/g, ""));
  if (parts.length === 1) return { schema: "dbo", name: parts[0] };
  if (parts.length === 2) return { schema: parts[0], name: parts[1] };
  return { schema: parts[parts.length - 2], name: parts[parts.length - 1] };
}

export async function listTables(pool) {
  const rows = await query(pool, `
    SELECT TABLE_SCHEMA AS [schema], TABLE_NAME AS [name]
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE = 'BASE TABLE'
    ORDER BY TABLE_SCHEMA, TABLE_NAME
  `);
  return rows.map((row) => `${row.schema}.${row.name}`);
}

export async function listProcedures(pool) {
  const rows = await query(pool, `
    SELECT ROUTINE_SCHEMA AS [schema], ROUTINE_NAME AS [name]
    FROM INFORMATION_SCHEMA.ROUTINES
    WHERE ROUTINE_TYPE = 'PROCEDURE'
    ORDER BY ROUTINE_SCHEMA, ROUTINE_NAME
  `);
  return rows.map((row) => `${row.schema}.${row.name}`);
}

export async function listSynonyms(pool) {
  const rows = await query(pool, `
    SELECT
      SCHEMA_NAME(schema_id) AS [schema],
      name,
      base_object_name AS baseObject
    FROM sys.synonyms
    ORDER BY [schema], name
  `);
  return rows.map((row) => ({
    fullName: `${row.schema}.${row.name}`,
    baseObject: row.baseObject,
  }));
}

export async function getProcedureDefinition(pool, procedureName) {
  const { schema, name } = splitName(procedureName);
  const rows = await query(
    pool,
    `
    SELECT m.definition
    FROM sys.sql_modules m
    JOIN sys.objects o ON m.object_id = o.object_id
    JOIN sys.schemas s ON o.schema_id = s.schema_id
    WHERE o.type = 'P'
      AND s.name = @schema
      AND o.name = @name
  `,
    { schema, name }
  );
  return rows[0]?.definition ?? null;
}

export async function getTableSchema(pool, tableNames) {
  const parsed = tableNames.map((fullName) => ({
    fullName,
    ...splitName(fullName),
  }));

  const columns = await query(pool, `
    SELECT
      c.TABLE_SCHEMA AS tableSchema,
      c.TABLE_NAME AS tableName,
      c.COLUMN_NAME AS columnName,
      c.ORDINAL_POSITION AS ordinalPosition,
      c.DATA_TYPE AS dataType,
      c.CHARACTER_MAXIMUM_LENGTH AS maxLength,
      c.NUMERIC_PRECISION AS numericPrecision,
      c.NUMERIC_SCALE AS numericScale,
      c.IS_NULLABLE AS isNullable,
      c.COLUMN_DEFAULT AS columnDefault
    FROM INFORMATION_SCHEMA.COLUMNS c
    JOIN INFORMATION_SCHEMA.TABLES t
      ON c.TABLE_SCHEMA = t.TABLE_SCHEMA
     AND c.TABLE_NAME = t.TABLE_NAME
    WHERE t.TABLE_TYPE = 'BASE TABLE'
    ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION
  `);

  const primaryKeys = await query(pool, `
    SELECT
      tc.TABLE_SCHEMA AS tableSchema,
      tc.TABLE_NAME AS tableName,
      kcu.COLUMN_NAME AS columnName
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
    JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
      ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
     AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
    WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
    ORDER BY tc.TABLE_SCHEMA, tc.TABLE_NAME, kcu.ORDINAL_POSITION
  `);

  const foreignKeys = await query(pool, `
    SELECT
      fk.name AS fkName,
      OBJECT_SCHEMA_NAME(fk.parent_object_id) AS parentSchema,
      OBJECT_NAME(fk.parent_object_id) AS parentTable,
      COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS parentColumn,
      OBJECT_SCHEMA_NAME(fk.referenced_object_id) AS referencedSchema,
      OBJECT_NAME(fk.referenced_object_id) AS referencedTable,
      COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id) AS referencedColumn
    FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
    ORDER BY parentSchema, parentTable, fk.name
  `);

  const indexes = await query(pool, `
    SELECT
      s.name AS tableSchema,
      t.name AS tableName,
      i.name AS indexName,
      i.is_unique AS isUnique,
      STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS columns
    FROM sys.indexes i
    JOIN sys.tables t ON i.object_id = t.object_id
    JOIN sys.schemas s ON t.schema_id = s.schema_id
    JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
    JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    WHERE i.type > 0
    GROUP BY s.name, t.name, i.name, i.is_unique, i.index_id
    ORDER BY s.name, t.name, i.index_id
  `);

  const selected = new Set(parsed.map((item) => item.fullName.toLowerCase()));

  const tables = parsed.map(({ fullName, schema, name }) => {
    const tableColumns = columns
      .filter((col) => col.tableSchema === schema && col.tableName === name)
      .map((col) => ({
        name: col.columnName,
        dataType: formatDataType(col),
        nullable: col.isNullable === "YES",
        default: col.columnDefault,
      }));

    const pks = primaryKeys
      .filter((pk) => pk.tableSchema === schema && pk.tableName === name)
      .map((pk) => pk.columnName);

    const fks = foreignKeys
      .filter((fk) => fk.parentSchema === schema && fk.parentTable === name)
      .map((fk) => ({
        name: fk.fkName,
        column: fk.parentColumn,
        references: `${fk.referencedSchema}.${fk.referencedTable}.${fk.referencedColumn}`,
      }));

    const relatedFks = foreignKeys
      .filter((fk) => fk.referencedSchema === schema && fk.referencedTable === name)
      .map((fk) => ({
        name: fk.fkName,
        from: `${fk.parentSchema}.${fk.parentTable}.${fk.parentColumn}`,
        column: fk.referencedColumn,
      }));

    const tableIndexes = indexes
      .filter((idx) => idx.tableSchema === schema && idx.tableName === name)
      .map((idx) => ({
        name: idx.indexName,
        unique: idx.isUnique,
        columns: idx.columns,
      }));

    return {
      fullName,
      schema,
      name,
      columns: tableColumns,
      primaryKeys: pks,
      foreignKeys: fks,
      referencedBy: relatedFks,
      indexes: tableIndexes,
    };
  });

  const suggestedRelated = new Set();
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      const refTable = fk.references.split(".").slice(0, 2).join(".");
      if (!selected.has(refTable.toLowerCase())) suggestedRelated.add(refTable);
    }
    for (const ref of table.referencedBy) {
      const fromTable = ref.from.split(".").slice(0, 2).join(".");
      if (!selected.has(fromTable.toLowerCase())) suggestedRelated.add(fromTable);
    }
  }

  return { tables, suggestedRelated: [...suggestedRelated] };
}

export async function getSampleRows(pool, tableName, rowLimit = 3) {
  const { schema, name } = splitName(tableName);
  const safeSchema = schema.replace(/]/g, "]]");
  const safeName = name.replace(/]/g, "]]");

  try {
    const rows = await query(
      pool,
      `SELECT TOP (@limit) * FROM [${safeSchema}].[${safeName}]`,
      { limit: rowLimit }
    );
    return rows;
  } catch {
    return null;
  }
}

function formatDataType(col) {
  let type = col.dataType;
  if (col.maxLength && col.maxLength > 0 && ["varchar", "nvarchar", "char", "nchar", "binary", "varbinary"].includes(type)) {
    type += col.maxLength === -1 ? "(max)" : `(${col.maxLength})`;
  } else if (col.numericPrecision !== null && ["decimal", "numeric"].includes(type)) {
    type += `(${col.numericPrecision},${col.numericScale})`;
  }
  return type;
}
