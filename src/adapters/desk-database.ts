import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import pg from "pg";

export function deskDatabase(connectionString: string) {
  const options = { connectionString, connectionTimeoutMillis: 5_000 };
  const pool = new pg.Pool(options);
  const checkpointPool = new pg.Pool(options);
  const checkpointer = new PostgresSaver(checkpointPool, undefined, { schema: "desk_checkpoints" });
  return { pool, checkpointPool, checkpointer };
}
