import type { NextRequest } from "next/server";
import { policyStore } from "../../../../src/adapters/postgres-policy.ts";
import { handle, json, problem, signedSession } from "../../desk-http.ts";
import { db } from "../../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const policy = await policyStore(db().pool).latest(session);
    return policy ? json(policy) : problem(404, "not_found");
  });
}
