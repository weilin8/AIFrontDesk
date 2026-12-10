import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../../src/contracts/api.ts";
import { staffReplies, staffReply } from "../../../../../src/contracts/handoff.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { replyToHandoff } from "../../../../../src/adapters/postgres-handoff.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db, deskClock } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const input = await readInput(request, staffReply);
    if (!params.success || !input) return problem(400, "invalid_input");
    const result = await inWorkspace(db().pool, session,
      client => replyToHandoff(client, session, params.data.id, staffReplies[input.reply], deskClock().now()), true);
    if (result === "saved") return json({ status: "replied" });
    return result === "conflict" ? problem(409, "conflict") : problem(404, "not_found");
  });
}
