import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../../src/contracts/api.ts";
import { handoffRequest } from "../../../../../src/contracts/handoff.ts";
import { history, inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { requestStaff } from "../../../../../src/adapters/postgres-handoff.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db, deskAvailability } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "parent") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const input = await readInput(request, handoffRequest);
    if (!params.success || !input) return problem(400, "invalid_input");
    const { id } = params.data;
    const desk = deskAvailability();
    const outcome = await inWorkspace(db().pool, session, async client => {
      const result = await requestStaff(client, session, id, input.exchangeId, desk);
      if (result === "missing") return problem(404, "not_found");
      if (result === "conflict") return problem(409, "conflict");
      return json(await history(client, session, id, desk));
    }, true);
    return outcome ?? problem(404, "not_found");
  });
}
