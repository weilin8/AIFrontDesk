# Delivery plan and phase gates

Status: proposed. No duration implied; optimize for a small complete vertical slice.

## Handbook Q&A local demo handoff

The handbook-grounded chat, typed operational lookups, staff chapter publication, and existing parent and staff screens form the local demo slice. Run the application with the local development launcher and a synthetic PostgreSQL database, then choose the Parent profile to ask questions. The provider must be configured for live answers. The seeded operational records have bounded effective dates, so select a demo clock covered by the seed when reproducing a walkthrough.

The production-workflow evaluation runner and its fixture-specific workspace setup are deferred to a later phase. The existing proposal-only runner does not satisfy Q-12 for the chat workflow. The local demo can be reviewed while that work remains open. Q-12 remains required for an agent-affecting merge or hosted release, including a passing evaluation on the exact commit. The earlier small live review found an incomplete packing answer, and full Q-12 results have not been recorded.

| Phase | Work | Exit gate |
|---|---|---|
| 0 — Specification and harness | Review PRD/HLD, accept initial ADRs, define tool/API schemas and fixture dates; initialize pinned TS app, CI, lint, dependency boundaries, test/eval harness, branch protection; run actual LangGraph/Postgres restart smoke test | Governance passes, accepted ADRs, Q-02–Q-11 wired and negative fixtures demonstrate failure; Q-12 configured; deployment runtime validated |
| 1 — Thin vertical slice | Seed center/workspace and policies; one routine question from mobile UI through real model, scoped read tool, citation and trace; publish policy and read latest | One end-to-end workflow with real model and deterministic tests; reset isolated; actual eval report |
| 2 — Core parallel work | Parent UI, operator UI, data/tool adapters, approval graph, evaluation fixtures | Typed contracts pass shared adapter tests; no overlapping ownership or breaking contract changes without review |
| 3 — Integration and risk | Meal multi-source, ambiguity, sensitive workflows, simulated tour, staff review resume, gap replay; error handling and adversarial tests | P0 journeys, all safety gates, restart and concurrency checks, live eval criteria |
| 4 — Polish and release | Responsive/accessibility polish, seed/reset, demo walkthrough, hosting, code and <1 page/<2 min explanation | All applicable checks on release commit, actual URL verified, no real personal data, reviewer can reproduce demo |

## Parallel task boundaries

Foundation owner freezes domain/API contracts before parallel work. Use isolated branches/worktrees. Each task states goal, requirement IDs, ADR IDs, owned paths, dependency interfaces, acceptance tests and exclusions. Suggested modules: `src/domain` (pure invariants/ports), `src/application` (use cases/authorization), `src/workflow` (graph nodes/registration), `src/adapters` (Postgres/model/tool adapters), `src/contracts` (API DTO schemas), `app` (UI and server composition), `tests`, `evals`, `scripts`. Avoid concurrent changes to shared contracts. Integrator resolves contract changes and runs full suite.

Task definition template: ID/title; PRD refs; ADR refs; owned paths; inputs/outputs; non-goals; test cases; commands; exit criteria. Session handoff: commit SHA, accepted decisions, changed files, actual test/eval results, open defects, next task. Do not commit transient conversation logs or secrets.

## Evaluation dataset baseline

60 synthetic cases: 15 direct facts, 10 multi-source, 5 ambiguous/multi-turn, 10 sensitive, 10 missing/conflicting, 10 actions/adversarial; cover all Q-10 invariants via additional deterministic tests if needed. Version fixtures with expected outcomes, required source IDs/versions, required facts, prohibited claims/actions and expected mutation count. Use injected fixed clock for deterministic dates. Split deterministic tool tests, mocked-model graph integration and live-model eval; never substitute mock scores for live model. Exact structured values and state changes use assertions; semantic judge may assist but human spot checks novel failures; no judge-only authorization or safety. Save aggregate and category-specific reports; use safe synthetic examples only.
