import { NextResponse, type NextRequest } from "next/server";
import { profileDemo, profileHeader } from "./app/local-demo.ts";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete(profileHeader);
  const path = /^\/demo\/(parent|staff)(\/api\/.*)$/.exec(request.nextUrl.pathname);
  if (!path) return NextResponse.next({ request: { headers } });
  const [, profile, apiPath] = path;
  if (!profile || !apiPath || apiPath === "/api/demo/session" || !profileDemo(request.headers.get("host") ?? "")) {
    return NextResponse.json({}, { status: 404 });
  }
  headers.set(profileHeader, profile);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/api/:path*", "/demo/:profile/api/:path*"] };
