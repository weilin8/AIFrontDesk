import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import type { apiError } from "../../src/contracts/api.ts";
import { opaqueId } from "../../src/contracts/sources.ts";
import { resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { demoProfile } from "../../src/contracts/demo-profile.ts";
import { profileDemo, profileHeader } from "../local-demo.ts";
import { db } from "./desk-runtime.ts";

export const sessionCookie = "desk_session";

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export function problem(status: number, code: z.infer<typeof apiError>["code"]) {
  return json({ requestId: randomUUID(), code }, status);
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? request.nextUrl.host;
  return origin === null || origin === `${request.nextUrl.protocol}//${host}`;
}

async function boundedBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let content = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return content + decoder.decode();
      size += chunk.value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return null;
      }
      content += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readInput<T extends z.ZodType>(request: NextRequest, schema: T): Promise<z.output<T> | null> {
  if (!sameOrigin(request)) return null;
  try {
    const content = await boundedBody(request);
    return content === null ? null : schema.parse(JSON.parse(content));
  } catch {
    return null;
  }
}

export async function signedSession(request: NextRequest) {
  const profile = demoProfile(request.headers.get(profileHeader));
  if (profile && !profileDemo(request.headers.get("host") ?? "")) return null;
  const input = opaqueId.safeParse(request.cookies.get(profile ? `desk_session_${profile}` : sessionCookie)?.value);
  if (!input.success) return null;
  const session = await resolveSession(db().pool, input.data);
  return profile && session?.role !== profile ? null : session;
}

export async function handle(action: () => Promise<Response>) {
  try {
    return await action();
  } catch {
    return problem(503, "unavailable");
  }
}
