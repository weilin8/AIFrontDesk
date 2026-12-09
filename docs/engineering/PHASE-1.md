# Phase 1. Little Oaks weekday hours

The first product slice covers P-01, P-02, O-01, E-01 and E-02 for regular weekday hours. ADR-0001 through ADR-0007 govern the slice. The remaining product journeys follow the delivery plan.

A parent access code opens mobile or desktop chat. The model proposes a typed policy lookup. PostgreSQL supplies the effective policy for the authenticated workspace and the server formats the hours and cites the version. A distinct staff access code opens the editor and execution traces. Publishing a new version updates the next eligible lookup. Earlier conversations and traces retain their original evidence. Reset restores seeded hours in that workspace and removes its history and checkpoints. Access codes expire after seven days.

## Run locally

Use the Phase 0 pinned Node and a disposable PostgreSQL database. Set `DATABASE_URL` to that database, then run `node scripts/demo-workspace.ts` to install the schema and create one synthetic workspace. Keep the two access codes it prints private. To exercise access-code sign-in, run `npx next dev --hostname 127.0.0.1` and open the local site in separate browser sessions for parent and staff. Provision another workspace to test isolation.

For the runtime, start with `OPENAI_MODEL=gpt-5.4-mini-2026-03-17` at low reasoning effort and supply a restricted `OPENAI_API_KEY` through the server environment. The model only selects the route, so larger models should be justified by measured results. [OpenAI model reference](https://developers.openai.com/api/docs/models/gpt-5.4-mini)

For deterministic verification point `TEST_DATABASE_URL` at a disposable database and run `npm run verify`. The browser suite starts a local model fixture and exercises the production build against actual PostgreSQL.

For the live Phase 1 report, run the production app against the migrated disposable database with the same model and environment. Set `PHASE1_EVAL_URL` to its origin and set `EVAL_INPUT_USD_PER_MILLION` and `EVAL_OUTPUT_USD_PER_MILLION` to the selected model's rates. Run `node evals/phase-1.ts`. The report at `eval-results/phase-1.json` records observed model and token usage, the two hours answers, handling of an unsupported question, original citation retention, and the commit. Run the existing `npm run eval:smoke` and `npm run eval:live` gates for agent-affecting merges.
