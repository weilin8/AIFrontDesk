import type { KnowledgeDetail, KnowledgeVersion } from "../contracts/knowledge.ts";

const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", timeStyle: "short", dateStyle: "medium",
});
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function localTime(instant: string) {
  return pacific.format(new Date(instant));
}

export function VersionContent({ version }: { version: KnowledgeVersion }) {
  switch (version.kind) {
    case "policy": return <>
      <p className="knowledge-text">{version.data.content}</p>
      <p className="muted">Audience {version.data.audience}</p>
    </>;
    case "calendar": return version.data.status === "closed" ? <p>Closed · {version.data.reason}</p>
      : <p>Open · {localTime(version.data.opensAt)} to {localTime(version.data.closesAt)} Pacific</p>;
    case "tuition": return <p>{dollars.format(version.data.amountInCents / 100)} per month</p>;
    case "menu": return <ul>{version.data.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
    case "tour_slot": return <p>{localTime(version.data.startsAt)} Pacific</p>;
  }
}

function PolicyFields({ detail, version }: { detail: KnowledgeDetail; version?: KnowledgeVersion }) {
  const policy = version?.kind === "policy" ? version.data : undefined;
  return <>
    <PolicyContent topic={detail.topic} content={policy?.content ?? ""} />
    <label>Audience <select name="audience" defaultValue={policy?.audience ?? "all"}>
      <option value="all">Everyone</option><option value="parent">Parents</option><option value="staff">Staff only</option>
    </select></label>
  </>;
}

function PolicyContent({ topic, content }: { topic: string; content: string }) {
  switch (topic) {
    case "hours": {
      const [opens, closes] = content.split("–");
      return <div className="times">
        <label>Opens at<input name="opens" type="time" defaultValue={opens} required /></label>
        <label>Closes at<input name="closes" type="time" defaultValue={closes} required /></label>
      </div>;
    }
    case "backup_lunch": return <label>Price per meal (USD, optional)
      <input name="price" type="number" min="0" max="9999.99" step="0.01" defaultValue={content.match(/\$([\d.]+)/)?.[1]} />
    </label>;
    case "illness": return <label>Fever-free period (hours)
      <input name="feverHours" type="number" min="1" max="999" step="1" defaultValue={content.match(/(\d+) hours/)?.[1]} required />
    </label>;
    default: return <label>Content
      <textarea name="content" rows={topic === "handbook" ? 12 : 5} maxLength={["discounts", "tours"].includes(topic) ? 2000 : 10000} defaultValue={content} required />
    </label>;
  }
}

export function formText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function policyContent(topic: string, form: FormData) {
  switch (topic) {
    case "hours": return `${formText(form, "opens")}–${formText(form, "closes")}`;
    case "backup_lunch": {
      const price = formText(form, "price");
      return `Backup lunch is available on open days${price ? ` for $${Number(price).toFixed(2)} per meal` : ""}.`;
    }
    case "illness": return `The Little Oaks demo handbook requires a fever-free period of ${formText(form, "feverHours")} hours.`;
    default: return formText(form, "content");
  }
}

export function UtcInput({ label, name, time }: { label: string; name: string; time?: string }) {
  return <label>{label} (UTC)
    <input type="datetime-local" name={name} defaultValue={time?.slice(0, 16)} required />
  </label>;
}

function CalendarFields({ version }: { version: Extract<KnowledgeVersion, { kind: "calendar" }> }) {
  return <fieldset>
    <legend>Calendar status</legend>
    <label>Open or closed <select name="status" defaultValue={version.data.status}>
      <option value="open">Open</option><option value="closed">Closed</option>
    </select></label>
    <label>Closure reason<input name="reason" defaultValue={version.data.status === "closed" ? version.data.reason : ""} maxLength={160} /></label>
    <label>Opens at (UTC)<input type="datetime-local" name="opensAt" defaultValue={version.data.status === "open" ? version.data.opensAt.slice(0, 16) : undefined} /></label>
    <label>Closes at (UTC)<input type="datetime-local" name="closesAt" defaultValue={version.data.status === "open" ? version.data.closesAt.slice(0, 16) : undefined} /></label>
  </fieldset>;
}

export function KnowledgeFields({ detail }: { detail: KnowledgeDetail }) {
  const version = detail.versions[0];
  if (!version || version.kind === "policy") return <PolicyFields detail={detail} version={version} />;
  switch (version.kind) {
    case "calendar": return <CalendarFields version={version} />;
    case "tuition": return <label>Monthly rate (USD)
      <input type="number" name="rate" min="0" max="1000000" step="0.01" defaultValue={(version.data.amountInCents / 100).toFixed(2)} required />
    </label>;
    case "menu": return <label>Menu items (one per line)
      <textarea name="items" rows={5} defaultValue={version.data.items.join("\n")} required />
    </label>;
    case "tour_slot": return <UtcInput label="Tour starts at" name="startsAt" time={version.data.startsAt} />;
  }
}
