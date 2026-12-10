import { officePresence, type PresenceUpdate } from "../contracts/office-presence.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

const fresh = "clock_timestamp() - interval '45 seconds'";

export async function readOfficePresence(db: Database, session: DemoSession) {
  const { rows } = await db.query<{ mode: string; online: boolean }>(`
    SELECT presence_mode AS mode, CASE presence_mode
      WHEN 'online' THEN true WHEN 'away' THEN false ELSE EXISTS (
        SELECT 1 FROM desk_staff_presence
        WHERE (workspace_id, center_id) = ($1, $2) AND refreshed_at > ${fresh}
      ) END AS online
    FROM desk_workspaces WHERE (id, center_id) = ($1, $2)`, [session.workspaceId, session.centerId]);
  const row = rows[0];
  return officePresence.parse({
    status: row?.online ? "online" : "away",
    mode: session.role === "staff" ? row?.mode : undefined,
  });
}

export async function updateOfficePresence(db: Database, session: DemoSession, update: PresenceUpdate) {
  const scope = [session.workspaceId, session.centerId];
  if ("mode" in update) {
    await db.query("UPDATE desk_workspaces SET presence_mode = $3 WHERE (id, center_id) = ($1, $2)", [...scope, update.mode]);
  } else {
    await db.query(`DELETE FROM desk_staff_presence WHERE (workspace_id, center_id) = ($1, $2)
      AND (refreshed_at <= ${fresh} OR (actor_id, tab_id) = ($3, $4) AND NOT $5)`,
    [...scope, session.actorId, update.tabId, update.active]);
    if (update.active) {
      await db.query(`INSERT INTO desk_staff_presence (workspace_id, center_id, actor_id, tab_id) VALUES ($1, $2, $3, $4)
        ON CONFLICT (workspace_id, center_id, actor_id, tab_id) DO UPDATE SET refreshed_at = clock_timestamp()`,
      [...scope, session.actorId, update.tabId]);
    }
  }
  return readOfficePresence(db, session);
}
