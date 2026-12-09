import { Annotation, Command, END, START, StateGraph, interrupt } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import pg from "pg";

const State = Annotation.Root({
  proposal: Annotation<string>(),
  decision: Annotation<"pending" | "approved" | "rejected">(),
});

function compile(checkpointer: PostgresSaver, propose: () => string) {
  return new StateGraph(State)
    .addNode("propose", () => ({ proposal: propose(), decision: "pending" as const }))
    .addNode("review", ({ proposal }) => {
      const decision: unknown = interrupt({ proposal });
      if (decision !== "approved" && decision !== "rejected") throw new Error("Invalid smoke input");
      return { decision };
    })
    .addEdge(START, "propose")
    .addEdge("propose", "review")
    .addEdge("review", END)
    .compile({ checkpointer });
}

async function main() {
  const [operation, schema, threadId, decision] = process.argv.slice(2);
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString || !schema || !threadId || (operation !== "start" && operation !== "resume")) {
    throw new Error("Checkpoint smoke requires TEST_DATABASE_URL, an operation, a schema, and a thread");
  }
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, max: 2 });
  try {
    const checkpointer = new PostgresSaver(pool, undefined, { schema });
    if (operation === "start") await checkpointer.setup();
    const graph = compile(checkpointer, () => {
      if (operation !== "start") throw new Error("Proposal was unexpectedly regenerated");
      return "Fictional policy response for review";
    });
    const config = { configurable: { thread_id: threadId }, durability: "sync" as const };
    await graph.invoke(operation === "start" ? {} : new Command({ resume: decision }), config);
    const snapshot = await graph.getState(config);
    const values: unknown = snapshot.values;
    console.log(JSON.stringify({ values, next: snapshot.next }));
  } finally {
    await pool.end();
  }
}

await main();
