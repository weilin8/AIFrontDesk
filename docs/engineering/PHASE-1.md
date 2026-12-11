# Phase 1. Little Oaks weekday hours

This historical walkthrough describes the weekday-hours implementation at Phase 1. For the current chat and release gates, see the [delivery plan](DELIVERY-PLAN.md).

The first product slice covers P-01, P-02, O-01, E-01 and E-02 for regular weekday hours. ADR-0001 through ADR-0007 govern the slice. The remaining product journeys follow the delivery plan.

The Parent profile opens mobile or desktop chat. The model proposes a typed policy lookup. PostgreSQL supplies the effective policy for the authenticated workspace and the server formats the hours and cites the version. The Staff profile opens the editor and execution traces. Publishing a new version updates the next eligible lookup. Earlier conversations and traces retain their original evidence. Reset restores seeded hours in that workspace and removes its history and checkpoints. Synthetic workspaces expire after seven days.

## Run locally

Use the Phase 0 pinned Node and a disposable PostgreSQL database. Set `DATABASE_URL` to that database and run `npm run dev`. Choose Parent or Staff in the picker, and use two windows in the same browser to share the workspace. Open a separate browser session to test isolation.

For the runtime, start with `OPENAI_MODEL=gpt-5.4-mini-2026-03-17` at low reasoning effort and supply a restricted `OPENAI_API_KEY` through the server environment. The model only selects the route, so larger models should be justified by measured results. [OpenAI model reference](https://developers.openai.com/api/docs/models/gpt-5.4-mini)

For deterministic verification point `TEST_DATABASE_URL` at a disposable database and run `npm run verify`. The browser suite starts a local model fixture and exercises the picker and desk against actual PostgreSQL.

For live evidence about weekday hours and the other supported journeys, use the [production-workflow evaluation](LIVE-EVALUATION.md).
