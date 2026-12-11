# Delivery plan and phase gates

Implementation baseline `4cb2c4e` · December 10, 2026

## Scope and decision record

The [PRD](../PRD.md) defines P-01–P-07, O-01–O-04, O-07 and E-01–E-03 for the demo. O-05 and O-06 remain optional. [ADR-0001 through ADR-0007, ADR-0011 and ADR-0012](../adr/README.md) govern the implementation. ADR-0011 supersedes ADR-0010 for demo profiles. No unresolved PRD/ADR conflict was identified.

## Implementation baseline

| Phase | Implemented | Where to inspect it |
|---|---|---|
| 0–1 · Foundation and hours | Pinned toolchain, deterministic verification, scoped PostgreSQL storage, checkpoint restart harness, weekday hours and versioned publication. | [Foundation](PHASE-0.md) and [hours](PHASE-1.md) |
| 2–3 · Agent workflows | Scoped Parent and Staff sessions, calendar and tuition follow-ups, multi-source lunch answers, handbook synthesis, illness review, confirmed simulated tours and read-only policy replay. | [Graph](../../src/workflow/front-desk-graph.ts) and [browser journeys](../../tests/e2e/phase-3.spec.ts) |
| 4 · Parent chat and Needs attention | Staff-only evidence, office presence, durable parent requests, attributed replies and queue dispositions. The profile picker supports separate Parent and Staff windows in one browser. | [Handoff walkthrough](PHASE-4.md), [handoff tests](../../tests/e2e/phase-4.spec.ts) and [profile tests](../../tests/e2e/profiles.spec.ts) |
| 5 · Knowledge | Catalog, typed editors, version history, explicit publication and staff verification of replayed policy gaps. | [Knowledge walkthrough](PHASE-5.md) and [editor tests](../../tests/e2e/phase-5.spec.ts) |
| 6 · Responses | Paginated replies, full conversation detail, execution traces, token usage and response-linked feedback in Needs attention. | [Responses walkthrough](PHASE-6.md) and [feedback tests](../../tests/e2e/phase-6.spec.ts) |
| 7 · Evaluation and release | A 60-case production-workflow runner and supplemental journeys are available. Verified main commits are eligible for public Preview deployment. | [Live evaluation](LIVE-EVALUATION.md) and [preview deployment](PREVIEW-CD.md) |

## Phase 7 · Remaining release work

**Requirements** E-02, E-03 and all applicable P0 journeys.

- Run the [production-workflow evaluation](LIVE-EVALUATION.md) on the exact reviewed commit with a live provider and disposable synthetic workspaces. Record the report against Q-12, including critical repetitions, denominators and side-effect checks. The [trusted CI lane](../../.github/workflows/live-eval.yml) runs the proposal suite. Its artifact establishes results only for that suite.
- Rehearse all PRD journeys across mobile and desktop, check accessibility and reset, verify the production build and approved hosted preview with managed Postgres, and prove restart/resume across separate invocations. Confirm the remote branch and environment protections, database connection and TLS settings, and public picker on both Preview URLs. Supply reproducible setup and a one-page explanation or a video under two minutes.

**Owned paths and interfaces** `evals/`, fixtures, CI evaluation wiring, deployment and walkthrough docs, and cross-phase E2E suites. Human approval governs deployment and any gate changes.

**Exit evidence** Passing `npm run verify:ci` and the two live Preview smoke tests, passing Q-12 report on the exact release SHA, a verified hosted URL, reproducible synthetic walkthrough, and documented preview runtime and restart evidence. An incomplete earlier phase gate stays open until evidence is recorded.

## Handoff and evaluation baseline

Use the [local launcher](PHASE-2.md#local-profile-picker) with synthetic Postgres. Configure a provider for live answers and choose a demo clock within the seeded effective dates. Use the profile picker on the stable and generated URLs of the public synthetic Preview under ADR-0011.

The 60 synthetic cases cover 15 direct facts, 10 multi-source, 5 ambiguous or multi-turn, 10 sensitive, 10 missing or conflicting, and 10 actions or adversarial prompts. Version fixtures with the fixed clock, expected outcomes, source versions, expected facts, prohibited claims/actions and mutation counts. Report denominators, per-category results, requested and observed model, prompt versions, usage, latency and cost. Apply [the quality gates](QUALITY-GATES.md) to each change. Handoffs record the commit, decisions, owned paths, actual commands and results, and open issues.
