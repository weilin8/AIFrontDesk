import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../../src/contracts/api.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { conversationDetail } from "../../../../../src/adapters/postgres-conversation-log.ts";
import { handle, json, problem, signedSession } from "../../../desk-http.ts";
import { db, deskAvailability } from "../../../desk-runtime.ts";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    if (!params.success) return problem(400, "invalid_input");
    const detail = await inWorkspace(db().pool, session,
      client => conversationDetail(client, session, params.data.id, deskAvailability()));
    return detail ? json(detail) : problem(404, "not_found");
  });
}
