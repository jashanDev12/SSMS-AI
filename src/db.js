import sql from "mssql";

export async function connect(config) {
  const pool = await sql.connect(config);
  return pool;
}

export async function testConnection(config) {
  let pool;
  try {
    pool = await sql.connect(config);
    await pool.request().query("SELECT 1 AS ok");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    if (pool) await pool.close();
  }
}

export async function listDatabases(pool) {
  const result = await pool.request().query(`
    SELECT name
    FROM sys.databases
    WHERE state_desc = 'ONLINE'
      AND name NOT IN ('master', 'tempdb', 'model', 'msdb')
    ORDER BY name
  `);
  return result.recordset.map((row) => row.name);
}

export async function query(pool, text, params = {}) {
  const request = pool.request();
  for (const [key, value] of Object.entries(params)) {
    request.input(key, value);
  }
  const result = await request.query(text);
  return result.recordset;
}

export { sql };
