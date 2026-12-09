import type { RequestContext } from "./request-context.ts";

export type DemoSession = Pick<RequestContext, "workspaceId" | "centerId" | "actorId" | "role" | "timezone"> & {
  hoursPolicyId: string;
};
