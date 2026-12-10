import type { NextRequest } from "next/server";
import { conversationLogQuery } from "../../../../src/contracts/conversation-log.ts";
import { inWorkspace } from "../../../../src/adapters/postgres-chat.ts";
import { conversationLog } from "../../../../src/adapters/postgres-conversation-log.ts";
import { handle, json, problem, signedSession } from "../../desk-http.ts";
import { db } from "../../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const query = conversationLogQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return problem(400, "invalid_input");
    const page = await inWorkspace(db().pool, session, client => conversationLog(client, session, query.data));
    return page ? json(page) : problem(404, "not_found");
  });
}
