"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { demoSessionView } from "../contracts/api.ts";
import { Chat } from "./parent-chat.tsx";
import { StaffDesk } from "./staff-desk.tsx";

async function session(request?: RequestInit, path = "/api/demo/session") {
  const response = await fetch(path, request);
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

function ProfilePicker({ choose, busy, error }: {
  choose: (role: "parent" | "staff") => Promise<void>;
  busy: boolean;
  error: string;
}) {
  return <section className="card">
    <h2>Choose a demo profile</h2>
    <div className="times">
      <button disabled={busy} onClick={() => { void choose("parent"); }}>Parent</button>
      <button disabled={busy} onClick={() => { void choose("staff"); }}>Staff</button>
    </div>
    {busy && <p role="status">Opening workspace…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function Desk({ profilePicker }: { profilePicker: boolean }) {
  const [role, setRole] = useState<"parent" | "staff" | null>(null);
  const [checked, setChecked] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void session(undefined, profilePicker ? "/api/demo/profile" : "/api/demo/session").then(value => { if (active) setRole(value); }).catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, [profilePicker]);

  async function choose(profile: "parent" | "staff") {
    setBusy(true);
    setError("");
    try {
      const selected = await session({
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: profile }),
      }, "/api/demo/profile");
      if (!selected) throw new Error("Profile request failed");
      setRole(selected);
      setChoosing(false);
    } catch {
      setError("The demo workspace could not be opened. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/demo/session", { method: "DELETE" });
    if (!response.ok) return;
    sessionStorage.removeItem("desk.conversation");
    setRole(null);
  }

  if (!checked) return <p role="status">Opening your workspace…</p>;
  if (choosing || !role) return <div className="welcome">
    <header className="masthead"><p>Little Oaks Preschool</p><h1>AI Front Desk</h1></header>
    {profilePicker ? <ProfilePicker choose={choose} busy={busy} error={error} /> : <SignIn onSignedIn={setRole} />}
  </div>;
  return <div className={role === "staff" ? "staff-workspace" : "parent-workspace"}>
    <nav className="workspace-bar" aria-label="Workspace">
      <div className="workspace-brand"><span className="brand-mark" aria-hidden="true">✿</span>
        <div><strong>Little Oaks</strong><small>{role === "staff" ? "Staff desk" : "Preschool demo"}</small></div>
      </div>
      {profilePicker
        ? <button className="quiet" onClick={() => { setChoosing(true); }}>Switch profile</button>
        : <button className="quiet" onClick={() => { void signOut(); }}>Sign out</button>}
    </nav>
    {role === "staff" ? <StaffDesk /> : <Chat />}
  </div>;
}
