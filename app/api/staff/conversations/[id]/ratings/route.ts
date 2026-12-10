import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../../../src/contracts/api.ts";
import { ratingInput } from "../../../../../../src/contracts/response-rating.ts";
import { inWorkspace } from "../../../../../../src/adapters/postgres-chat.ts";
import { saveRating } from "../../../../../../src/adapters/postgres-response-ratings.ts";
import { handle, json, problem, readInput, signedSession } from "../../../../desk-http.ts";
import { db } from "../../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const input = await readInput(request, ratingInput);
    if (!params.success || !input) return problem(400, "invalid_input");
    const result = await inWorkspace(db().pool, session,
      client => saveRating(client, session, params.data.id, input), true);
    if (!result || result === "missing") return problem(404, "not_found");
    return result === "conflict" ? problem(409, "conflict") : json(result);
  });
}
