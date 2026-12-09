import type { NextRequest } from "next/server";
import { policyPublish, resourceParams } from "../../../../../src/contracts/api.ts";
import { regularHours } from "../../../../../src/application/hours-policy.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { policyStore } from "../../../../../src/adapters/postgres-policy.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const change = await readInput(request, policyPublish);
    if (!params.success || !change || !regularHours(change.content)) return problem(400, "invalid_input");
    if (session.hoursPolicyId !== params.data.id) return problem(404, "not_found");
    const { id } = params.data;
    const source = await inWorkspace(db().pool, session, client => policyStore(client).publish(session, id, change));
    return source ? json(source) : problem(409, "conflict");
  });
}
