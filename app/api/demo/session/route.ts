import type { NextRequest } from "next/server";
import { demoSignIn } from "../../../../src/contracts/api.ts";
import { resolveSession } from "../../../../src/adapters/demo-workspaces.ts";
import { db } from "../../desk-runtime.ts";
import { handle, json, problem, readInput, sameOrigin, sessionCookie, signedSession } from "../../desk-http.ts";

export async function POST(request: NextRequest) {
  return handle(async () => {
    const input = await readInput(request, demoSignIn);
    if (!input) return problem(400, "invalid_input");
    const session = await resolveSession(db().pool, input.accessCode);
    if (!session) return problem(401, "unauthorized");
    const response = json({ role: session.role });
    response.cookies.set(sessionCookie, input.accessCode, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/",
    });
    return response;
  });
}

export async function GET(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    return session ? json({ role: session.role }) : problem(401, "unauthorized");
  });
}

export function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return problem(401, "unauthorized");
  const response = json({});
  response.cookies.delete(sessionCookie);
  return response;
}
