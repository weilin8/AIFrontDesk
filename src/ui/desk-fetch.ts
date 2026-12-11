import { demoProfile } from "../contracts/demo-profile.ts";

export function deskFetch(path: string, init?: RequestInit) {
  const [, area, role] = window.location.pathname.split("/");
  const profile = area === "demo" ? demoProfile(role) : null;
  return fetch(profile ? `/demo/${profile}${path}` : path, init);
}
