import { headers } from "next/headers";
import { DemoEntry } from "../src/ui/desk.tsx";
import { profileDemo } from "./local-demo.ts";
import "./desk.css";

export default async function Home() {
  const host = (await headers()).get("host") ?? "";
  return <main><DemoEntry available={Boolean(await profileDemo(host))} /></main>;
}
