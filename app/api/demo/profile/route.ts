import { createHmac, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { provisionWorkspace, resolveSession } from "../../../../src/adapters/demo-workspaces.ts";
import { demoSessionView } from "../../../../src/contracts/api.ts";
import { opaqueId } from "../../../../src/contracts/sources.ts";
import { localDemoSecret } from "../../../local-demo.ts";
import { handle, json, problem, readInput, sessionCookie, signedSession } from "../../desk-http.ts";
import { db } from "../../desk-runtime.ts";

const browserCookie = "desk_demo_browser";
const cookieOptions = { httpOnly: true, sameSite: "strict", path: "/", maxAge: 604_800 } as const;

function credential(secret: string, browser: string, role: "parent" | "staff") {
  const hash = createHmac("sha256", secret).update(`${browser}:${role}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(12, 15)}-8${hash.slice(15, 18)}-${hash.slice(18, 30)}`;
}

async function chooseProfile(request: NextRequest, secret: string, role: "parent" | "staff") {
  const { pool } = db();
  const prior = opaqueId.safeParse(request.cookies.get(browserCookie)?.value).data;
  if (prior) {
    const token = credential(secret, prior, role);
    if (await resolveSession(pool, token)) return { browser: prior, token };
  }

  const browser = randomUUID();
  const credentials = await provisionWorkspace(pool, {
    parent: credential(secret, browser, "parent"), staff: credential(secret, browser, "staff"),
  });
  return { browser, token: credentials[role] };
}

function secretFor(request: NextRequest) {
  const port = process.env.DESK_LOCAL_DEMO_PORT ?? "3030";
  const host = request.headers.get("host");
  return host === `127.0.0.1:${port}` || host === `localhost:${port}` ? localDemoSecret() : undefined;
}

export async function GET(request: NextRequest) {
  return handle(async () => {
    const secret = secretFor(request);
    if (!secret) return problem(404, "not_found");
    const browser = opaqueId.safeParse(request.cookies.get(browserCookie)?.value).data;
    if (!browser) return problem(401, "unauthorized");
    const session = await signedSession(request);
    if (!session || credential(secret, browser, session.role) !== request.cookies.get(sessionCookie)?.value) {
      return problem(401, "unauthorized");
    }
    return json({ role: session.role });
  });
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    const secret = secretFor(request);
    if (!secret) return problem(404, "not_found");
    if (request.headers.get("origin") !== `http://${request.headers.get("host") ?? ""}`) return problem(401, "unauthorized");
    const input = await readInput(request, demoSessionView);
    if (!input) return problem(400, "invalid_input");
    const { browser, token } = await chooseProfile(request, secret, input.role);
    const response = json(input);
    response.cookies.set(browserCookie, browser, cookieOptions);
    response.cookies.set(sessionCookie, token, cookieOptions);
    return response;
  });
}
