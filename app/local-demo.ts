export const profileHeader = "x-desk-demo-profile";

function loopbackDemo(host: string) {
  const port = process.env.DESK_LOCAL_DEMO_PORT ?? "3030";
  const secret = process.env.DESK_LOCAL_DEMO_SECRET;
  if (process.env.NODE_ENV !== "development" || !secret) return null;
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) return null;
  return { secret, origin: `http://${host}`, secure: false };
}

function hostedOrigins() {
  const generated = process.env.VERCEL_URL;
  const stable = process.env.DESK_HOSTED_DEMO_STABLE_HOST;
  const hostname = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (!generated || !generated.endsWith(".vercel.app") || !hostname.test(generated)) return null;
  if (!stable || stable === generated || !hostname.test(stable)) return null;
  return [`https://${generated}`, `https://${stable}`];
}

async function requiresVercelAuthentication(origin: string) {
  try {
    const response = await fetch(`${origin}/api/health`, {
      cache: "no-store", credentials: "omit", redirect: "manual", signal: AbortSignal.timeout(2500),
    });
    void response.body?.cancel().catch(() => undefined);
    const location = response.headers.get("location");
    return response.status === 302 && Boolean(location?.startsWith("https://vercel.com/sso-api?"));
  } catch {
    return false;
  }
}

function hostedSecret() {
  const secret = process.env.DESK_HOSTED_DEMO_SECRET;
  const project = process.env.DESK_HOSTED_DEMO_PROJECT_ID;
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "preview" ||
      !project || project !== process.env.VERCEL_PROJECT_ID ||
      !secret || secret.length < 32 || !process.env.DATABASE_URL?.match(/^postgres(?:ql)?:\/\//)) return null;
  return secret;
}

export async function profileDemo(host: string) {
  const local = loopbackDemo(host);
  if (local) return local;
  const secret = hostedSecret();
  const origins = hostedOrigins();
  const origin = `https://${host}`;
  if (!secret || !origins?.includes(origin)) return null;
  const protectedOrigins = await Promise.all(origins.map(requiresVercelAuthentication));
  return protectedOrigins.every(Boolean) ? { secret, origin, secure: true } : null;
}
