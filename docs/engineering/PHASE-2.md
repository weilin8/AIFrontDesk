# Phase 2 core components

Accepted ADR-0001 through ADR-0007 apply. The Phase 2 exit gate is shared typed adapter contracts. No architectural decision changes are needed. The delivery plan schedules complete parent and staff workflows and live semantic scoring for the integration and risk phase.

| Area | Requirements | Interface and verification |
|---|---|---|
| Parent chat | P-01, P-04, P-06 | Saved history, request status refresh, source details and simulated receipts use the existing conversation contract. Desktop and mobile fixture tests exercise restore, retry and rendering. |
| Staff workspace | O-01, O-02, O-04, E-01 | The hours editor and execution trace views are joined by scoped metrics and review triage. Integration tests cover pagination, isolation, resolution races and reset. |
| Typed reads | P-02, P-03, P-06, O-01 | Policy, calendar, tuition, meal and tour reads use the frozen tool contracts. Shared adapter tests exercise successful, missing, stale, conflicting and scoped outcomes. |
| Human approval | P-04, P-06, P-07 | A reusable LangGraph interrupt node and PostgreSQL approval store cover role separation, expiry, revalidation, concurrent decisions and checkpoint recovery. The isolated runner exercises the node for integration into the production graph. |
| Evaluation fixtures | E-02 | Concrete read projections for cases from the baseline corpus exercise actual Postgres records at the fixed demo clock. The existing 60-case live proposal suite keeps its own version and reporting. |

## Run locally

Run the existing `node scripts/demo-workspace.ts` command against the dedicated synthetic database before starting the app. It installs the base and Phase 2 schemas and creates a fresh workspace. For local verification, run `TEST_DATABASE_URL=… npm run verify` using a disposable PostgreSQL database. See [Phase 0 setup](PHASE-0.md).

The chat runtime continues to answer weekday hours. The operator overview tracks observed exchanges by topic and outcome. Failed and sensitive exchanges can enter the review queue, where staff can resolve or dismiss the queue item. Phase 3 integrates multi-source answers, policy gap replay, staff decisions, and simulated booking into parent and staff journeys.

## Local profile picker

Point the launcher at a dedicated synthetic demo database and open `http://127.0.0.1:3030`. Choose **Parent** or **Staff**. Use **Switch profile** to move between the two actors in the same workspace. A separate browser session starts a separate workspace. Restarting the launcher starts a new local demo session.

```sh
DATABASE_URL='postgresql://postgres@127.0.0.1:56563/postgres' npm run dev
```

Use the connection string for your running demo database. To configure it once for the workspace, put `DATABASE_URL` in the gitignored `.env.local` and run `npm run dev`. A workspace runner can supply a different port with `npm run dev -- --port 56790`. Open the printed loopback address. The regular hosted sign-in still uses provisioned access codes.

### Vercel AI Gateway

Add these server-only variables to the gitignored `.env.local`, then restart the local launcher.

```dotenv
AI_GATEWAY_API_KEY=<gateway key>
AI_GATEWAY_MODEL=openai/gpt-5.4-mini
AI_GATEWAY_BASE_URL=https://ai-gateway.vercel.sh/v1
```

The base URL defaults to Vercel AI Gateway. For a hosted demo, set these names in the deployment environment and mark the API key as secret. The app and general live eval runner also accept the existing `OPENAI_*` settings for direct OpenAI. The Phase 1 direct-provider report still uses its original configuration.
