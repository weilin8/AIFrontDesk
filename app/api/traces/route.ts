import type { NextRequest } from "next/server";
import { recentTraces } from "../../../src/adapters/postgres-chat.ts";
import { handle, json, problem, signedSession } from "../desk-http.ts";
import { db } from "../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    return session?.role === "staff" ? json(await recentTraces(db().pool, session)) : problem(401, "unauthorized");
  });
}
