import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../../src/contracts/api.ts";
import { reviewDisposition } from "../../../../../src/contracts/operator.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { recordDisposition } from "../../../../../src/adapters/postgres-operator.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db, deskClock } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const change = await readInput(request, reviewDisposition);
    if (!params.success || !change) return problem(400, "invalid_input");
    const result = await inWorkspace(db().pool, session,
      client => recordDisposition(client, session, params.data.id, change.status, deskClock().now(),
        change.status === "resolved" ? change.replayTraceId : undefined), true);
    if (result === "saved") return json({ status: change.status });
    return result === "conflict" ? problem(409, "conflict") : problem(404, "not_found");
  });
}
