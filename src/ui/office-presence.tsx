"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useRef, useState } from "react";
import { officePresence, presenceMode, type OfficePresence, type PresenceUpdate } from "../contracts/office-presence.ts";

async function receive(response: Response) {
  if (!response.ok) throw new Error("Presence unavailable");
  return officePresence.parse(await response.json());
}

async function postPresence(update: PresenceUpdate) {
  return receive(await deskFetch("/api/office-presence", {
    method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(update),
  }));
}

export function useParentPresence() {
  const [presence, setPresence] = useState<OfficePresence | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      try {
        const result = await receive(await deskFetch("/api/office-presence", { signal: controller.signal }));
        if (!controller.signal.aborted) setPresence(result);
      } catch {
        if (!controller.signal.aborted) setPresence(null);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 4000);
    const onVisible = () => { void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return presence?.status;
}

export function PresenceLabel({ status }: { status?: OfficePresence["status"] }) {
  const label = status === "online" ? "Staff online" : status === "away" ? "Staff away" : "Staff availability unknown";
  return <strong className="presence-label" data-status={status}>{label}</strong>;
}

function useStaffPresence() {
  const [presence, setPresence] = useState<OfficePresence | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const modeChange = useRef(0);

  useEffect(() => {
    const tabId = crypto.randomUUID();
    let mounted = true;
    let updates = Promise.resolve();
    function send(active: boolean) {
      updates = updates.then(async () => {
        const revision = modeChange.current;
        try {
          const result = await postPresence({ tabId, active });
          if (mounted && revision === modeChange.current && revision % 2 === 0) setPresence(result);
        } catch {
          if (mounted && revision === modeChange.current && revision % 2 === 0) setPresence(null);
        }
      });
    }
    const sync = () => { send(!document.hidden); };
    const pause = () => { send(false); };
    sync();
    const timer = window.setInterval(() => { if (!document.hidden) sync(); }, 15_000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", sync);
    return () => {
      mounted = false;
      pause();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  async function changeMode(value: string) {
    modeChange.current += 1;
    setBusy(true);
    setError("");
    try {
      setPresence(await postPresence({ mode: presenceMode.parse(value) }));
    } catch {
      setError("Availability could not be updated.");
    } finally {
      modeChange.current += 1;
      setBusy(false);
    }
  }

  return { presence, busy, error, changeMode };
}

export function StaffPresence() {
  const { presence, busy, error, changeMode } = useStaffPresence();
  return <div className="staff-presence">
    <p role="status"><PresenceLabel status={presence?.status} /></p>
    <label>Demo availability
      <select value={presence?.mode ?? "automatic"} disabled={busy || !presence} onChange={event => { void changeMode(event.target.value); }}>
        <option value="automatic">Automatic</option>
        <option value="online">Online</option>
        <option value="away">Away</option>
      </select>
    </label>
    {error && <p role="alert">{error}</p>}
  </div>;
}
