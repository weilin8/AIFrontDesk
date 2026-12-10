import { z } from "zod";
import { opaqueId } from "./sources.ts";

export const presenceMode = z.enum(["automatic", "online", "away"]);
export const officePresence = z.strictObject({
  status: z.enum(["online", "away"]),
  mode: presenceMode.optional(),
});

export const presenceUpdate = z.union([
  z.strictObject({ tabId: opaqueId, active: z.boolean() }),
  z.strictObject({ mode: presenceMode }),
]);

export type OfficePresence = z.infer<typeof officePresence>;
export type PresenceUpdate = z.infer<typeof presenceUpdate>;
