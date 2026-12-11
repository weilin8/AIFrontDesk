"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useState } from "react";
import type { DemoProfile } from "../contracts/demo-profile.ts";
import { demoSessionView } from "../contracts/api.ts";
import { Chat } from "./parent-chat.tsx";
import { StaffDesk } from "./staff-desk.tsx";

async function session(request?: RequestInit) {
  const response = await deskFetch("/api/demo/profile", request);
  const data: unknown = response.ok ? await response.json() : null;
  return demoSessionView.safeParse(data).data?.role ?? null;
}

function ProfilePicker() {
  return <section className="card">
    <h2>Choose a demo profile</h2>
    <div className="times">
      <a className="profile-link" href="/demo/parent">Parent · Maya Chen (Leo’s mom)</a>
      <a className="profile-link" href="/demo/staff">Staff · Nora</a>
    </div>
  </section>;
}

async function openProfile(profile: DemoProfile) {
  const select = async () => await session() ?? session({
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: profile }),
  });
  return navigator.locks.request("desk-demo-profile", select);
}

function Welcome({ children }: { children: React.ReactNode }) {
  return <div className="welcome">
    <header className="masthead"><p>Little Oaks Preschool</p><h1>AI Front Desk</h1></header>
    {children}
  </div>;
}

export function DemoEntry({ available }: { available: boolean }) {
  return <Welcome>{available ? <ProfilePicker /> : <section className="card">
    <p role="alert">The Little Oaks demo is unavailable.</p>
  </section>}</Welcome>;
}

export function Desk({ profileRole }: { profileRole: DemoProfile }) {
  const [role, setRole] = useState<DemoProfile | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    void openProfile(profileRole).then(value => { if (active) setRole(value); }).catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, [profileRole]);

  if (!checked) return <p role="status">Opening your workspace…</p>;
  if (!role) return <Welcome><section className="card">
    <p role="alert">The demo profile could not be opened.</p><a href="/">Choose a demo profile</a>
  </section></Welcome>;
  return <div className={role === "staff" ? "staff-workspace" : "parent-workspace"}>
    <nav className="workspace-bar" aria-label="Workspace">
      <div className="workspace-brand"><span className="brand-mark" aria-hidden="true">✿</span>
        <div><strong>Little Oaks</strong><small>{role === "staff" ? "Staff desk" : "Preschool demo"}</small></div>
      </div>
      <ProfileNavigation role={role} />
    </nav>
    {role === "staff" ? <StaffDesk /> : <Chat />}
  </div>;
}

function ProfileNavigation({ role }: { role: DemoProfile }) {
  const parent = role === "parent";
  return <div className="times">
    <a href="/">Switch profile</a>
    <a href={parent ? "/demo/staff" : "/demo/parent"} target="_blank" rel="noopener">
      {parent ? "Open Staff window" : "Open Parent window"}
    </a>
  </div>;
}
