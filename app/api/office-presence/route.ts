import type { NextRequest } from "next/server";
import { presenceUpdate } from "../../../src/contracts/office-presence.ts";
import { inWorkspace } from "../../../src/adapters/postgres-chat.ts";
import { readOfficePresence, updateOfficePresence } from "../../../src/adapters/postgres-office-presence.ts";
import { handle, json, problem, readInput, signedSession } from "../desk-http.ts";
import { db } from "../desk-runtime.ts";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (!session) return problem(401, "unauthorized");
    const presence = await inWorkspace(db().pool, session, client => readOfficePresence(client, session));
    return presence ? json(presence) : problem(404, "not_found");
  });
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const update = await readInput(request, presenceUpdate);
    if (!update) return problem(400, "invalid_input");
    const presence = await inWorkspace(db().pool, session, client => updateOfficePresence(client, session, update), true);
    return presence ? json(presence) : problem(404, "not_found");
  });
}
