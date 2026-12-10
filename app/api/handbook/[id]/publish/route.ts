import type { NextRequest } from "next/server";
import { policyPublish, resourceParams } from "../../../../../src/contracts/api.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { publishHandbookChapter } from "../../../../../src/adapters/postgres-knowledge.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const input = await readInput(request, policyPublish);
    if (!params.success || !input) return problem(400, "invalid_input");
    const result = await inWorkspace(db().pool, session, client => publishHandbookChapter(client, session, params.data.id, input), true);
    return result ? json(result) : problem(409, "conflict");
  });
}
