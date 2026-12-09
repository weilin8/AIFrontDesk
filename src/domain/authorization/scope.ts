import type { Scope } from "../request-context.ts";

export function sameScope(actor: Scope, resource: Scope): boolean {
  return actor.workspaceId === resource.workspaceId && actor.centerId === resource.centerId;
}
