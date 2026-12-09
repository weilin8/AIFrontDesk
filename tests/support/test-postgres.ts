import { randomUUID } from "node:crypto";
import pg from "pg";

export async function withTestSchema<T>(exercise: (pool: pg.Pool, schema: string) => Promise<T>): Promise<T> {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error("Q-08 requires TEST_DATABASE_URL to point to a disposable Postgres database");
  const schema = "smoke_" + randomUUID().replaceAll("-", "");
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, max: 3 });
  try {
    await pool.query(`CREATE SCHEMA "${schema}"`);
    try {
      return await exercise(pool, schema);
    } finally {
      await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
    }
  } finally {
    await pool.end();
  }
}
