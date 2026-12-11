import type { ExecutionTrace } from "../contracts/operator.ts";

export type FrontDeskRoute = "hours" | "calendar" | "tuition" | "backup_lunch" | "tour" | "discounts" | "unsupported";
export type TuitionProgram = "infant" | "toddler" | "preschool";

export interface FrontDeskIntent {
  route: FrontDeskRoute;
  program?: TuitionProgram;
  onDate?: string;
  handbook?: boolean;
  handbookQuestion?: string;
  secondRoute?: "hours" | "calendar" | "tuition" | "backup_lunch";
  modelVersion: string;
  tokenUsage: ExecutionTrace["tokenUsage"];
}

export interface FrontDeskModel {
  version: string;
  classify(question: string): Promise<FrontDeskIntent>;
  answerHandbook?(question: string, evidence: { id: string; body: string }[]): Promise<{ answer: string; citations: string[]; supported: boolean; tokenUsage?: ExecutionTrace["tokenUsage"] }>;
}

export const frontDeskPromptVersion = "front-desk-route-v2";
export const frontDeskGraphVersion = "front-desk-phase-5-v3";
