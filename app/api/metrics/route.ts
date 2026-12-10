import type { NextRequest } from "next/server";
import { inWorkspace } from "../../../src/adapters/postgres-chat.ts";
import { operatorMetrics } from "../../../src/adapters/postgres-operator.ts";
import { handle, json, problem, signedSession } from "../desk-http.ts";
import { db, deskClock } from "../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const metrics = await inWorkspace(db().pool, session, client => operatorMetrics(client, session, deskClock().now()));
    return metrics ? json(metrics) : problem(404, "not_found");
  });
}
