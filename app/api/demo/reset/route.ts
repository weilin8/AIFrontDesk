import type { NextRequest } from "next/server";
import { resetWorkspace } from "../../../../src/adapters/demo-workspaces.ts";
import { handle, json, problem, sameOrigin, signedSession } from "../../desk-http.ts";
import { db } from "../../desk-runtime.ts";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return problem(401, "unauthorized");
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    return await resetWorkspace(db().pool, session) ? json({}) : problem(409, "conflict");
  });
}
