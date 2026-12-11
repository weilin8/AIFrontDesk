import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DemoEntry, Desk } from "../../../src/ui/desk.tsx";
import { demoProfile } from "../../../src/contracts/demo-profile.ts";
import { profileDemo } from "../../local-demo.ts";
import "../../desk.css";

export default async function ProfilePage({ params }: { params: Promise<{ role: string }> }) {
  const host = (await headers()).get("host") ?? "";
  const role = demoProfile((await params).role);
  if (!role) notFound();
  if (!await profileDemo(host)) return <main><DemoEntry available={false} /></main>;
  return <main><Desk profileRole={role} /></main>;
}
