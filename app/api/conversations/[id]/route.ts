import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../src/contracts/api.ts";
import { history, inWorkspace, openConversation } from "../../../../src/adapters/postgres-chat.ts";
import { handle, json, problem, signedSession } from "../../desk-http.ts";
import { db, deskAvailability } from "../../desk-runtime.ts";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "parent") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    if (!params.success) return problem(400, "invalid_input");
    const { id } = params.data;
    return await inWorkspace(db().pool, session, async client => {
      return await openConversation(client, session, id, true) ? json(await history(client, session, id, deskAvailability())) : problem(404, "not_found");
    }) ?? problem(404, "not_found");
  });
}
