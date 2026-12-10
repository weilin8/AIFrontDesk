import type { NextRequest } from "next/server";
import { listKnowledge } from "../../../src/adapters/postgres-knowledge-catalog.ts";
import { inWorkspace } from "../../../src/adapters/postgres-chat.ts";
import { handle, json, problem, signedSession } from "../desk-http.ts";
import { db } from "../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const catalog = await inWorkspace(db().pool, session, client => listKnowledge(client, session));
    return catalog ? json(catalog) : problem(404, "not_found");
  });
}
