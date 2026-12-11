import type { FrontDeskAnswer } from "./front-desk-answer.ts";

const thanks = /^(?:(?:ok(?:ay)?|got it|great|perfect)[,.! ]+)?(?:thank you|thanks)(?: so much| very much| a lot)?(?: for (?:letting me know|checking|the update|your help|helping))?(?:[ .!]*👍\p{Emoji_Modifier}?)?$/iu;
const understood = /^(?:ok(?:ay)?|got it|sounds good|that (?:helps|makes sense)|understood|will do|i see|i appreciate it|much appreciated|great|perfect|👍(?:\p{Emoji_Modifier})?)$/iu;

export function conversationAcknowledgment(question: string): FrontDeskAnswer | undefined {
  const phrase = question.trim().replace(/[\s.!…😊🙏]+$/u, "").replace(/\s+/g, " ");
  const message = thanks.test(phrase) ? "You’re welcome!" : understood.test(phrase) ? "Got it." : undefined;
  if (!message) return undefined;
  return {
    response: { outcome: "acknowledged", message, intent: "acknowledgment", risk: "routine", reasonCode: "conversation_acknowledgment", sources: [] },
    tools: [],
  };
}
