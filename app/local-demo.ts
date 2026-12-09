export function localDemoSecret() {
  return process.env.NODE_ENV === "development" ? process.env.DESK_LOCAL_DEMO_SECRET : undefined;
}
