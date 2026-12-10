import type { NextRequest } from "next/server";
import { reviewListQuery } from "../../../src/contracts/api.ts";
import { inWorkspace } from "../../../src/adapters/postgres-chat.ts";
import { reviewQueue } from "../../../src/adapters/postgres-operator.ts";
import { handle, json, problem, signedSession } from "../desk-http.ts";
import { db, deskClock } from "../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const query = reviewListQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return problem(400, "invalid_input");
    const reviews = await inWorkspace(db().pool, session, client => reviewQueue(client, session, query.data, deskClock().now()));
    return reviews ? json(reviews) : problem(404, "not_found");
  });
}
