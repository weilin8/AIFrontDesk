import type { NextRequest } from "next/server";
import { knowledgePolicyView, policyPublish } from "../../../../src/contracts/api.ts";
import { inWorkspace } from "../../../../src/adapters/postgres-chat.ts";
import { latestTopicPolicy, publishTopicPolicy } from "../../../../src/adapters/postgres-knowledge.ts";
import { handle, json, problem, readInput, signedSession } from "../../desk-http.ts";
import { db } from "../../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const result = await inWorkspace(db().pool, session, client => latestTopicPolicy(client, session, "discounts"));
    return result === null ? json(knowledgePolicyView.parse(null)) : json(knowledgePolicyView.parse(result));
  });
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const input = await readInput(request, policyPublish);
    if (!input) return problem(400, "invalid_input");
    const result = await inWorkspace(db().pool, session, client => publishTopicPolicy(client, session, "discounts", input), true);
    if (result === "conflict") return problem(409, "conflict");
    return result ? json(knowledgePolicyView.parse(result)) : problem(404, "not_found");
  });
}
