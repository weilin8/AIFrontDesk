import { deskFetch } from "./desk-fetch.ts";
import { useState, type SubmitEvent } from "react";
import { knowledgeDetail, knowledgePublish, type KnowledgeDetail, type KnowledgePublication, type KnowledgeVersion } from "../contracts/knowledge.ts";
import { formText, KnowledgeFields, policyContent, VersionContent } from "./knowledge-fields.tsx";

function operationalDraft(kind: string, form: FormData) {
  const instant = (name: string) => `${formText(form, name)}:00Z`;
  switch (kind) {
    case "tuition": return { amountInCents: Math.round(Number(formText(form, "rate")) * 100) };
    case "menu": return { items: formText(form, "items").split("\n").map(item => item.trim()).filter(Boolean) };
    case "tour_slot": return { startsAt: instant("startsAt") };
    default: return form.get("status") === "closed" ? { status: "closed", reason: formText(form, "reason") }
      : { status: "open", opensAt: instant("opensAt"), closesAt: instant("closesAt") };
  }
}

function previewVersion(detail: KnowledgeDetail, draft: KnowledgePublication): KnowledgeVersion {
  const { title, effectiveFrom, effectiveUntil, kind } = draft;
  const recordId = detail.versions[0]?.source.recordId ?? detail.id;
  const version = { source: { type: kind, recordId, title, effectiveFrom, effectiveUntil, version: detail.latestVersion + 1 },
    publishedAt: null, publishedBy: null };
  switch (kind) {
    case "policy": return { ...version, kind, data: { content: draft.content, audience: draft.audience } };
    case "tuition": return { ...version, kind, data: { ...draft.data, currency: "USD", interval: "month" } };
    case "tour_slot": return { ...version, kind, data: { ...draft.data, slotId: recordId, timeZone: "America/Los_Angeles" } };
    default: return { ...version, ...draft };
  }
}

function EffectiveDates({ detail }: { detail: KnowledgeDetail }) {
  const source = detail.versions[0]?.source;
  const fixedDay = detail.kind !== "policy" && detail.kind !== "tuition";
  if (fixedDay) return <>
    <label>Effective from<input name="effective" type="date" value={detail.topic} readOnly required /></label>
    <label>Effective until (exclusive)<input name="until" type="date"
      value={new Date(Date.parse(detail.topic) + 86_400_000).toISOString().slice(0, 10)} readOnly required /></label>
  </>;
  return <>
    <label>Effective from<input name="effective" type="date" defaultValue={source?.effectiveFrom ?? detail.asOf} required /></label>
    <label>Effective until (exclusive)<input name="until" type="date" defaultValue={source?.effectiveUntil ?? ""} /></label>
  </>;
}

function draftPublication(detail: KnowledgeDetail, form: FormData) {
  const { kind, topic, latestVersion } = detail;
  const fields = kind === "policy" ? { content: policyContent(topic, form), audience: form.get("audience") }
    : { data: operationalDraft(kind, form) };
  return knowledgePublish.safeParse({
    kind, ...fields, expectedVersion: latestVersion, confirmed: true, title: form.get("title"),
    effectiveFrom: form.get("effective"), effectiveUntil: formText(form, "until") || null,
  });
}

export function KnowledgeEditor({ detail, published }: { detail: KnowledgeDetail; published: (detail: KnowledgeDetail) => void }) {
  const [preview, setPreview] = useState<KnowledgePublication | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function review(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = draftPublication(detail, new FormData(event.currentTarget));
    setPreview(draft.success ? draft.data : null);
    setError(draft.success ? "" : "Check the content and date range before previewing.");
  }

  async function publish(draft: KnowledgePublication) {
    setBusy(true);
    setError("");
    try {
      const response = await deskFetch(`/api/knowledge/records/${detail.id}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft),
      });
      if (response.status === 409) throw new Error("The record changed, is booked, or overlaps another slot. Reload the record before trying again.");
      if (response.status === 400) throw new Error("Check the content and keep daily times within the listed Pacific date.");
      if (!response.ok) throw new Error();
      published(knowledgeDetail.parse(await response.json()));
    } catch (failure) {
      setError(failure instanceof Error && failure.message
        ? failure.message : "Publishing is unavailable. Reload the record to check whether it was saved.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="knowledge-editor">
    <h3>Edit and publish</h3>
    <form onSubmit={review} onChange={() => { setPreview(null); setError(""); }}>
      <fieldset disabled={busy}>
        <label>Title<input name="title" defaultValue={detail.title} maxLength={160} required /></label>
        <KnowledgeFields detail={detail} />
        <div className="times"><EffectiveDates detail={detail} /></div>
        <button className="secondary">Preview changes</button>
      </fieldset>
    </form>
    {preview && <section className="knowledge-preview" aria-label="Publication preview">
      <h4>Publication preview · {preview.title}</h4>
      <p>Effective {preview.effectiveFrom}{preview.effectiveUntil && ` until ${preview.effectiveUntil} (exclusive)`}</p>
      <VersionComparison detail={detail} draft={preview} />
      <button disabled={busy} onClick={() => { void publish(preview); }}>Publish version {preview.expectedVersion + 1}</button>
    </section>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function VersionComparison({ detail, draft }: { detail: KnowledgeDetail; draft: KnowledgePublication }) {
  const current = detail.versions.find(version => version.source.version === detail.effectiveVersion);
  return <div className="version-comparison">
    <section><h4>Current</h4>{current ? <VersionContent version={current} /> : <p>No version is currently published.</p>}</section>
    <section><h4>Proposed</h4><VersionContent version={previewVersion(detail, draft)} /></section>
  </div>;
}
