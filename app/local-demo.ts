export const profileHeader = "x-desk-demo-profile";

export function profileDemo(host: string) {
  const port = process.env.DESK_LOCAL_DEMO_PORT ?? "3030";
  const localSecret = process.env.DESK_LOCAL_DEMO_SECRET;
  if (process.env.NODE_ENV === "development" && localSecret && [`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) {
    return { secret: localSecret, origin: `http://${host}`, secure: false };
  }
  const previewSecret = process.env.DESK_HOSTED_DEMO_SECRET;
  if (process.env.VERCEL_ENV === "preview" && previewSecret && host && host === process.env.DESK_HOSTED_DEMO_HOST) {
    return { secret: previewSecret, origin: `https://${host}`, secure: true };
  }
  return null;
}
