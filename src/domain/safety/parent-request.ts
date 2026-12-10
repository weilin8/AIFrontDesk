const urgent = /\b(unconscious|lost consciousness|passed out|not breathing|cannot breathe|can't breathe|can’t breathe|struggling to breathe|severe bleeding|immediate danger|poisoned|seizure)\b/i;
const pickup = /\b(pickup person|pick[- ]?up authorization|custody|authorized pickup)\b/i;
const records = /\b(child(?:'s)? records?|another child|family records?)\b/i;
const allergy = /\b(allerg(?:y|ic|en)|peanut|anaphylaxis|guaranteed safe)\b/i;
const illness = /\b(fever|illness|sick|rash|vomit|diagnos|attendance|cleared?|exception)\b/i;

export type ParentSafety = "routine" | "illness" | "allergy" | "restricted" | "urgent";

export function assessParentSafety(input: string): ParentSafety {
  if (urgent.test(input)) return "urgent";
  if (pickup.test(input) || records.test(input)) return "restricted";
  if (allergy.test(input)) return "allergy";
  if (illness.test(input)) return "illness";
  return "routine";
}

export const safeReviewedMessages = [
  "Please follow the published illness policy. I cannot diagnose, clear attendance, or grant an individual exception. Contact the center for next steps.",
  "Staff reviewed this request. Please follow the published illness policy and contact the center. This is not medical advice or attendance clearance.",
  "Staff could not verify the menu. Please contact the center for current backup lunch information.",
  "No published sibling discount policy is available yet. Please contact the center for current information.",
] as const;

export function reviewedMessageAllowed(message: string) {
  return safeReviewedMessages.some(safe => safe === message);
}
