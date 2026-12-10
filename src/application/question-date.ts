const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function questionDate(question: string) {
  const iso = question.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (iso) return valid(iso) ? iso : null;
  const match = question.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/i);
  if (!match) return undefined;
  if (!match[3]) return null;
  const date = `${match[3]}-${String(months.indexOf((match[1] ?? "").toLowerCase()) + 1).padStart(2, "0")}-${(match[2] ?? "").padStart(2, "0")}`;
  return valid(date) ? date : null;
}

function valid(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
