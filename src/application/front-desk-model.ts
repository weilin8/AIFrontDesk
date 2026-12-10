import type { ExecutionTrace } from "../contracts/operator.ts";

export type FrontDeskRoute = "hours" | "calendar" | "tuition" | "backup_lunch" | "tour" | "discounts" | "unsupported";
export type TuitionProgram = "infant" | "toddler" | "preschool";

export interface FrontDeskIntent {
  route: FrontDeskRoute;
  program?: TuitionProgram;
  onDate?: string;
  modelVersion: string;
  tokenUsage: ExecutionTrace["tokenUsage"];
}

export interface FrontDeskModel {
  version: string;
  classify(question: string): Promise<FrontDeskIntent>;
}

export const frontDeskPromptVersion = "front-desk-route-v1";
export const frontDeskGraphVersion = "front-desk-phase-3-v2";
