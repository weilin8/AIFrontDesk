import { createHmac, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { provisionWorkspace, resolveSession } from "../../../../src/adapters/demo-workspaces.ts";
import { demoSessionView } from "../../../../src/contracts/api.ts";
import { opaqueId } from "../../../../src/contracts/sources.ts";
import { profileDemo, profileHeader } from "../../../local-demo.ts";
import { demoProfile } from "../../../../src/contracts/demo-profile.ts";
import { handle, json, problem, readInput } from "../../desk-http.ts";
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

async function profileRequest(request: NextRequest) {
  const role = demoProfile(request.headers.get(profileHeader));
  if (!role) return problem(404, "not_found");
  const demo = await profileDemo(request.headers.get("host") ?? request.nextUrl.host);
  return demo ? { ...demo, role } : problem(503, "unavailable");
}

export async function GET(request: NextRequest) {
  return handle(async () => {
    const profile = await profileRequest(request);
    if (profile instanceof Response) return profile;
    const browser = opaqueId.safeParse(request.cookies.get(browserCookie)?.value).data;
    const token = request.cookies.get(`desk_session_${profile.role}`)?.value;
    if (!browser || token !== credential(profile.secret, browser, profile.role)) return problem(401, "unauthorized");
    const session = await resolveSession(db().pool, token);
    return session?.role === profile.role ? json({ role: session.role }) : problem(401, "unauthorized");
  });
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    const profile = await profileRequest(request);
    if (profile instanceof Response) return profile;
    if (request.headers.get("origin") !== profile.origin) return problem(401, "unauthorized");
    const input = await readInput(request, demoSessionView);
    if (!input || input.role !== profile.role) return problem(400, "invalid_input");
    const { browser, token } = await chooseProfile(request, profile.secret, profile.role);
    const response = json(input);
    const options = { ...cookieOptions, secure: profile.secure };
    response.cookies.set(browserCookie, browser, options);
    response.cookies.set(`desk_session_${profile.role}`, token, { ...options, path: `/demo/${profile.role}` });
    return response;
  });
}
