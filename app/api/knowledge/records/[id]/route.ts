import type { NextRequest } from "next/server";
import { knowledgeId, knowledgePublish } from "../../../../../src/contracts/knowledge.ts";
import { publishKnowledge, readKnowledge } from "../../../../../src/adapters/postgres-knowledge-catalog.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db, deskClock } from "../../../desk-runtime.ts";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const id = knowledgeId.safeParse((await context.params).id);
    if (!id.success) return problem(400, "invalid_input");
    const detail = await inWorkspace(db().pool, session, client => readKnowledge(client, session, id.data, deskClock().now()));
    return detail ? json(detail) : problem(404, "not_found");
  });
}

export async function POST(request: NextRequest, context: Context) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const id = knowledgeId.safeParse((await context.params).id);
    const change = await readInput(request, knowledgePublish);
    if (!id.success || !change) return problem(400, "invalid_input");
    return inWorkspace(db().pool, session, async client => {
      const result = await publishKnowledge(client, session, id.data, change);
      if (result === "invalid") return problem(400, "invalid_input");
      if (result === "conflict") return problem(409, "conflict");
      if (result === "missing") return problem(404, "not_found");
      return json(await readKnowledge(client, session, id.data, deskClock().now()));
    }, true).then(result => result ?? problem(404, "not_found"));
  });
}
