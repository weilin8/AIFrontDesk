const vocabulary = new Set(
  ("what when how are is the your you usual regular normal standard business weekday daily school center preschool " +
  "operating little oaks hours of operation do open opening close closing time late early on weekdays monday through " +
  "friday from to can could please tell me about i know and for drop off pick up at in general").split(" "),
);

export function questionForModel(input: string) {
  const question = input.toLowerCase().trim().replace(/[?.!]+$/, "").replace(/\s+/g, " ");
  if (question.length === 0 || question.length > 180) return null;
  return question.split(" ").every(word => vocabulary.has(word)) ? question : null;
}
