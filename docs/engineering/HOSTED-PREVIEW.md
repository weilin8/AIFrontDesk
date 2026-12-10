# Hosted preview

Use an authenticated Vercel Preview deployment for synthetic testing under ADR-0001 through ADR-0008 and E-03. The production release has its own Q-12 requirement. Hosted parent and staff sign in with separate synthetic access codes.

Use the Next.js preset, Node 26, and the locked install. Keep the preview and its dedicated PostgreSQL instance in the same region. Enable Vercel Authentication on the project before uploading the build and check that unauthenticated requests to the deployed URL are challenged.

Run `node scripts/demo-workspace.ts` against the dedicated database with a setup identity to install the schema and issue demo codes. Store the codes privately. Give a separate runtime login usage on the application and checkpoint schemas and only the table, sequence, and function permissions the runtime requires. On Supabase, remove Data API role grants on the app's tables, views, sequences, and functions. Test the runtime connection and anonymous database permissions before configuring the deploy.

Set these variables in Vercel's Preview environment:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Server-only URL for the restricted runtime login. Use the Supabase session pooler when IPv4 connectivity is needed. |
| `DATABASE_CA_CERT` | Provider's PEM CA certificate for Postgres. When configured, both application pools require TLS and verify the server against this CA. |
| `AI_GATEWAY_API_KEY` | Restricted model-provider credential. |
| `AI_GATEWAY_MODEL` | Model selected for the preview. |
| `DESK_DEMO_CLOCK` | `2027-11-10T18:00:00Z`, within the demo calendar and tour fixtures. |

Deploy a clean, committed source tree. Record the SHA in deployment metadata. Verify that the hosted runtime stays behind Vercel Authentication. Sign in with both roles, ask for weekday hours and inspect the saved evidence, offer the synthetic November 15 tour, confirm it in a separate request, retry the confirmation, and verify the same receipt. Reset the synthetic workspace from the staff account and check that the previous conversation is gone. Record the deployed runtime, database TLS and pool checks, and the observed checkpoint and retry outcomes.
