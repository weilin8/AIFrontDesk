"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useState, type SubmitEvent } from "react";
import type { DemoProfile } from "../contracts/demo-profile.ts";
import { demoSessionView } from "../contracts/api.ts";
import { Chat } from "./parent-chat.tsx";
import { StaffDesk } from "./staff-desk.tsx";

async function session(request?: RequestInit, path = "/api/demo/session") {
  const response = await deskFetch(path, request);
  const data: unknown = response.ok ? await response.json() : null;
  return demoSessionView.safeParse(data).data?.role ?? null;
}

function SignIn({ onSignedIn }: { onSignedIn: (role: "parent" | "staff") => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessCode = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setError("");
    try {
      const role = await session({
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessCode }),
      });
      if (role) onSignedIn(role);
      else setError("Check the demo access code and try again.");
    } catch {
      setError("The demo is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="card" onSubmit={event => { void submit(event); }}>
    <h2>Open your demo workspace</h2>
    <label htmlFor="code">Demo access code</label>
    <input id="code" name="code" type="password" autoComplete="off" required />
    <button disabled={busy}>{busy ? "Opening…" : "Open workspace"}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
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
  const path = "/api/demo/profile";
  const select = async () => await session(undefined, path) ?? session({
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: profile }),
  }, path);
  return navigator.locks.request("desk-demo-profile", select);
}

function Welcome({ children }: { children: React.ReactNode }) {
  return <div className="welcome">
    <header className="masthead"><p>Little Oaks Preschool</p><h1>AI Front Desk</h1></header>
    {children}
  </div>;
}

export function Desk({ profilePicker, profileRole }: { profilePicker: boolean; profileRole?: DemoProfile }) {
  if (profilePicker && !profileRole) return <Welcome><ProfilePicker /></Welcome>;
  return <SignedInDesk profileRole={profileRole} />;
}

function SignedInDesk({ profileRole }: { profileRole?: DemoProfile }) {
  const [role, setRole] = useState<DemoProfile | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    void (profileRole ? openProfile(profileRole) : session()).then(value => { if (active) setRole(value); }).catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, [profileRole]);

  async function signOut() {
    const response = await deskFetch("/api/demo/session", { method: "DELETE" });
    if (!response.ok) return;
    sessionStorage.removeItem("desk.conversation");
    setRole(null);
  }

  if (!checked) return <p role="status">Opening your workspace…</p>;
  if (!role) return <Welcome>{profileRole
    ? <section className="card"><p role="alert">The demo profile could not be opened.</p><a href="/">Choose a demo profile</a></section>
    : <SignIn onSignedIn={setRole} />}</Welcome>;
  return <div className={role === "staff" ? "staff-workspace" : "parent-workspace"}>
    <nav className="workspace-bar" aria-label="Workspace">
      <div className="workspace-brand"><span className="brand-mark" aria-hidden="true">✿</span>
        <div><strong>Little Oaks</strong><small>{role === "staff" ? "Staff desk" : "Preschool demo"}</small></div>
      </div>
      {profileRole
        ? <ProfileNavigation role={role} />
        : <button className="quiet" onClick={() => { void signOut(); }}>Sign out</button>}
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
