# Hosted preview

Use an authenticated Vercel Preview deployment for synthetic testing under ADR-0001 through ADR-0007 and ADR-0009 and E-03. The production release has its own Q-12 requirement. The protected preview offers the same Parent and Staff picker as the local launcher.

Use the Next.js preset, Node 26, and the locked install. Keep the preview and its dedicated PostgreSQL instance in the same region. Enable Vercel Authentication on the project before uploading the build and check that unauthenticated requests to the deployed URL are challenged.

Run `node scripts/demo-workspace.ts` against the dedicated database with a setup identity to install the schema. The picker provisions a fresh synthetic workspace for each browser. Give a separate runtime login usage on the application and checkpoint schemas and only the table, sequence, and function permissions the runtime requires. On Supabase, remove Data API role grants on the app's tables, views, sequences, and functions. Test the runtime connection and anonymous database permissions before configuring the deploy.

Set these variables in Vercel's Preview environment:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Server-only URL for the restricted runtime login. Use the Supabase session pooler when IPv4 connectivity is needed. |
| `DATABASE_CA_CERT` | Provider's PEM CA certificate for Postgres. When configured, both application pools require TLS and verify the server against this CA. |
| `AI_GATEWAY_API_KEY` | Restricted model-provider credential. |
| `AI_GATEWAY_MODEL` | Model selected for the preview. |
| `DESK_HOSTED_DEMO_HOST` | Exact protected preview hostname, without scheme or path. |
| `DESK_HOSTED_DEMO_SECRET` | Server-only random secret used to derive synthetic role credentials. Set it only in the protected Preview environment. |
| `DESK_DEMO_CLOCK` | `2027-11-10T18:00:00Z`, within the demo calendar and tour fixtures. |

Deploy a clean, committed source tree. Record the SHA in deployment metadata. Verify that the hosted runtime stays behind Vercel Authentication. Select Parent, use **Open Staff window**, and verify that both windows stay signed in after reload. Ask for weekday hours and inspect the saved evidence, offer the synthetic November 15 tour, confirm it in a separate request, retry the confirmation, and verify the same receipt. Reset the synthetic workspace from the staff account and check that the previous conversation is gone. Record the deployed runtime, database TLS and pool checks, and the observed checkpoint and retry outcomes.

## Rehearse the forgotten lunch

Use the configured demo clock on November 10, 2027. In Parent chat, send “I just found my son’s lunchbox in the car. Is there a backup lunch today, or do I need to come back before lunch?” The first reply should give the published price and menu and offer to ask staff before lunch. Accept the offer in the thread.

In Needs attention, open the time-sensitive family request. Select **Backup lunch set aside** and send the confirmation after role-playing the classroom check. Return to Parent chat and verify that the attributed staff reply tells the parent whether they need to come back. If staff are away, the parent can leave a message and see the direct office contact for a decision they need soon.

For the rest-time variation, ask when preschool rest starts and whether you can drop off a forgotten blanket on your lunch break. Check the published rest time and blanket instructions, then send **Blanket drop-off confirmed** from the accepted request.
