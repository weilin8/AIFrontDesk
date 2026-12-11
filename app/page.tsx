import { headers } from "next/headers";
import { Desk } from "../src/ui/desk.tsx";
import { profileDemo } from "./local-demo.ts";
import "./desk.css";

export default async function Home() {
  const host = (await headers()).get("host") ?? "";
  return <main>
    <Desk profilePicker={Boolean(profileDemo(host))} />
  </main>;
}
