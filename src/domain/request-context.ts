export interface Scope {
  readonly workspaceId: string;
  readonly centerId: string;
}

export interface RequestContext extends Scope {
  readonly actorId: string;
  readonly role: "parent" | "staff";
  readonly conversationId: string;
  readonly timezone: string;
  readonly clock: { now(): Date };
}
