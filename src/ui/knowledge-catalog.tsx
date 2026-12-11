import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useState } from "react";
import { knowledgeCatalog, knowledgeDetail, type KnowledgeDetail, type KnowledgeSummary } from "../contracts/knowledge.ts";
import { KnowledgeEditor } from "./knowledge-editor.tsx";
import { VersionContent } from "./knowledge-fields.tsx";

const categories = [
  ["policy", "Policies"], ["handbook", "Handbook"], ["calendar", "Calendar"],
  ["tuition", "Tuition"], ["menu", "Menus"], ["tour_slot", "Tour slots"],
] as const;

function category(item: KnowledgeSummary) {
  return item.topic === "handbook" ? "handbook" : item.kind;
}

function hints(detail: KnowledgeDetail) {
  switch (detail.topic) {
    case "handbook": return "Edit general guidance here. For exact operating hours, use Regular weekday hours or Calendar. For rates, meals and appointments, use Tuition, Menus and Tour slots.";
    case "hours": return "These hours are in Pacific time. Edit a specific date in Calendar for closures or special hours.";
    case "tours": return "Edit appointment times and availability in Tour slots.";
    case "backup_lunch": return "Edit date-specific opening status in Calendar and meal items in Menus.";
    default: return null;
  }
}

function KnowledgeHistory({ detail }: { detail: KnowledgeDetail }) {
  const effective = detail.versions.find(version => version.source.version === detail.effectiveVersion);
  return <>
    <h3>Effective content · {detail.asOf}</h3>
    {effective ? <><p>Published version {effective.source.version}</p><VersionContent version={effective} /></>
      : <p>{detail.latestVersion ? "No version is effective on this date." : "No sibling discount policy is published."}</p>}
    {detail.booked && <p>This slot already has a simulated booking and its time is fixed.</p>}
    {detail.versions.length > 0 && <section>
      <h3>Version history</h3>
      {detail.versions.map(version => <details key={version.source.version}>
        <summary>Version {version.source.version} · Effective {version.source.effectiveFrom}</summary>
        <p><strong>{version.source.title}</strong></p>
        <p>Effective {version.source.effectiveFrom}{version.source.effectiveUntil && ` until ${version.source.effectiveUntil} (exclusive)`}</p>
        <p>{version.publishedBy ? <>Published by staff <code>{version.publishedBy}</code></> : "Demo seed"}
          {" · "}{version.publishedAt ? <time dateTime={version.publishedAt}>{new Date(version.publishedAt).toLocaleString()}</time> : "Publication time unavailable"}
        </p>
        <VersionContent version={version} />
      </details>)}
    </section>}
  </>;
}

async function fetchKnowledge(id: string) {
  const result = await deskFetch(`/api/knowledge/records/${id}`);
  if (!result.ok) throw new Error("Record unavailable");
  return knowledgeDetail.parse(await result.json());
}

function useKnowledge(firstRecord: string | null) {
  const [catalog, setCatalog] = useState<KnowledgeSummary[]>([]);
  const [selected, setSelected] = useState(firstRecord);
  const [detail, setDetail] = useState<KnowledgeDetail | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<{ id: string; message: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailError, setDetailError] = useState(false);

  useEffect(() => {
    let current = true;
    void deskFetch("/api/knowledge").then(async response => {
      if (!response.ok) throw new Error("Catalog unavailable");
      const items = knowledgeCatalog.parse(await response.json());
      if (current) setCatalog(items);
    }).catch(() => { if (current) setError("The Knowledge catalog is unavailable."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!selected) return;
    let current = true;
    void fetchKnowledge(selected).then(value => { if (current) setDetail(value); })
      .catch(() => { if (current) setDetailError(true); });
    return () => { current = false; };
  }, [selected, revision]);

  function published(value: KnowledgeDetail) {
    setDetail(previous => previous?.id === value.id ? value : previous);
    setCatalog(items => items.map(item => item.id === value.id ? { ...item, title: value.title, latestVersion: value.latestVersion } : item));
    setNotice({ id: value.id, message: `Published version ${String(value.latestVersion)}.` });
  }

  function open(id: string | null) {
    setDetail(null);
    setDetailError(false);
    setNotice(null);
    setSelected(id);
    setRevision(revision + 1);
  }

  return { catalog, detail, detailError, error, loading, notice, open, published, revision, selected };
}

function CatalogList({ catalog, loading, error, open, selected }: Pick<ReturnType<typeof useKnowledge>, "catalog" | "loading" | "error" | "open" | "selected">) {
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");
  const matching = catalog.filter(item => (!group || category(item) === group) && `${item.title} ${item.topic}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="times">
      <label>Category <select value={group} onChange={event => { setGroup(event.target.value); }}>
        <option value="">All records</option>
        {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Find a record<input type="search" value={search} onChange={event => { setSearch(event.target.value); }} /></label>
    </div>
    {loading && <p role="status">Loading Knowledge…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !matching.length && <p>No matching records.</p>}
    <ul className="knowledge-list">{matching.map(item => <li key={item.id}>
      <button className="desk-row" aria-pressed={selected === item.id} onClick={() => { open(item.id); }}>{item.title}
        {item.kind !== "policy" && ` · ${item.topic}`}{item.latestVersion === 0 && " · Policy gap"}
      </button>
    </li>)}</ul>
  </>;
}

function CatalogRecord({ detail, detailError, notice, open, published, revision, selected }: ReturnType<typeof useKnowledge>) {
  return <>
    <div className="times">
      <button className="quiet" onClick={() => { open(null); }}>Browse catalog</button>
      <button className="secondary" onClick={() => { open(selected); }}>Reload record</button>
    </div>
    {detailError && <p role="alert">This record is unavailable.</p>}
    {!detail && !detailError && <p role="status">Loading record…</p>}
    {detail && <>
      <h3 className="knowledge-title">{detail.title}</h3>
      {hints(detail) && <p className="muted">{hints(detail)}</p>}
      <p role="status">{notice?.id === detail.id && notice.message}</p>
      <KnowledgeHistory detail={detail} />
      {!detail.booked && <KnowledgeEditor key={`${detail.id}:${String(detail.latestVersion)}:${String(revision)}`} detail={detail} published={published} />}
    </>}
  </>;
}

export function KnowledgeCatalog({ firstRecord, returnToReview }: { firstRecord: string | null; returnToReview: () => void }) {
  const knowledge = useKnowledge(firstRecord);
  return <section className="desk-split knowledge" data-selected={Boolean(knowledge.selected)} aria-labelledby="knowledge">
    <div className="desk-list">
      <h2 id="knowledge">Knowledge</h2>
      <CatalogList {...knowledge} />
    </div>
    <div className="desk-detail">
      {firstRecord && <button className="quiet" onClick={returnToReview}>Back to review case</button>}
      {knowledge.selected ? <CatalogRecord {...knowledge} /> : <div className="desk-empty">Choose a policy or handbook chapter.</div>}
    </div>
  </section>;
}
