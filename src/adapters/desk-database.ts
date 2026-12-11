import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import pg from "pg";

export function deskDatabase(connectionString: string, ca?: string) {
  const options: pg.PoolConfig = { connectionString, connectionTimeoutMillis: 5_000 };
  if (ca) {
    const url = new URL(connectionString);
    for (const option of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"]) url.searchParams.delete(option);
    options.connectionString = url.toString();
    options.ssl = { ca, rejectUnauthorized: true };
  }
  const pool = new pg.Pool(options);
  const checkpointPool = new pg.Pool(options);
  const checkpointer = new PostgresSaver(checkpointPool, undefined, { schema: "desk_checkpoints" });
  return { pool, checkpointPool, checkpointer };
}
