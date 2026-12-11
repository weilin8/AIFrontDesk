# Delivery plan and phase gates

Status proposed · December 9, 2026 · implementation baseline `f2f3271`

## Scope and decision record

This document, the [PRD](../PRD.md) and the [HLD](../HLD.md) specify the next delivery sequence. This review owns planning and UX documentation. Product code, accepted ADRs, thresholds, deployment and historical phase notes are outside this change. Existing static mockups are historical references.

ADR-0001 through ADR-0007 and ADR-0009 are accepted. This plan covers P-01–P-07, O-01–O-04, O-07 and E-01–E-03. O-05 and O-06 remain optional. The requested parent UI supersedes the original expandable-citation requirement in P-02. The PRD now places evidence in staff views and retains the provenance required by ADR-0002, ADR-0004 and ADR-0006. No unresolved PRD/ADR conflict was identified. The hosted runtime and the exact-SHA production-workflow live evaluation remain open verification obligations. Real staffing coverage and response SLAs are outside the synthetic POC.

## Implementation baseline

The foundation and first three product phases landed. The table records capabilities present in the checkout and outstanding parts of the original phase gates.

| Phase | Landed in the checkout | Outstanding |
|---|---|---|
| 0 · Foundation | Pinned Node and application dependencies, scoped contracts, deterministic CI, Postgres checkpoint restart harness and a trusted live proposal evaluation lane. | Hosted runtime and managed Postgres smoke evidence, confirmation of remote branch/environment protections, and a product-workflow Q-12 report. |
| 1 · Weekday hours | Parent question, typed hours lookup, versioned answer, staff hours publishing, trace display and workspace reset. | The Phase 1 live report runner exists. This checkout contains no measured report for the current revision. |
| 2 · Core components | Persisted chat and manual status refresh, local Parent/Staff profile picker, scoped read adapters, metrics and triage, durable approval services. | Staff triage has queue metadata and limited context. General staff messaging and feedback are still missing. |
| 3 · Agent workflows | Calendar and tuition, targeted tuition follow-up, backup lunch, protected illness review, simulated tour confirmation and booking, sibling discount publish and read-only replay. Added seven seeded handbook chapters, handbook synthesis and staff chapter publication API. | Parent chat still renders source accordions. The staff desk has hours and a fixed discount publisher, a review inbox and ten recent traces. It has no general knowledge catalog or version browser, full conversation log, or feedback path. The earlier small live review found an incomplete packing answer. Full Q-12 product scoring remains open. |

Representative implementation and verification coverage are in [the live chat route](../../app/api/chat/route.ts), [front desk graph](../../src/workflow/front-desk-graph.ts), [staff desk](../../src/ui/staff-desk.tsx), [Phase 3 browser journeys](../../tests/e2e/phase-3.spec.ts), [approval integration](../../tests/integration/human-approval.test.ts) and [handbook integration](../../tests/integration/handbook.test.ts). The browser journeys cover typed answers and tuition clarification, illness decisions, tour confirmation/cancellation and discount replay. These checked-in tests describe coverage. Release sign-off requires recorded results.

## Subsequent phases

### Phase 4 · Parent chat and Needs attention

**Requirements** P-01–P-07, O-02, O-04, E-01. Ship the parent and staff sides of the handoff together.

- Make the parent thread the primary surface. Introduce the AI once, use natural wording, keep follow-ups in context, and remove source accordions. Keep tour choices, explicit confirmation, simulated receipts, urgent guidance and restricted-request behavior.
- Offer **Ask staff** for suitable requests, such as when a policy is missing or the parent explicitly asks for help. Use a synthetic desk availability setting for the POC. When the desk can take the request, create one durable handoff upon acceptance and show its pending state in the conversation. When immediate help is unavailable, show the appropriate direct contact option and be explicit about any asynchronous option. Keep automatic routing for existing mandatory reviews separate from optional parent handoffs. Existing gap and failure triage can still surface even if the parent has not requested contact.
- Make **Needs attention** the staff landing page. Open the relevant conversation, see the reason, evidence, age and status, and use the permitted reply, edit, approve, reject, resolve or dismiss actions. Attribute staff replies in the parent thread. Link handoff status to the persisted result so a resolved or expired request does not remain pending. Embed the existing pending count and gap summary in this page.

**Owned paths and interfaces** Parent and inbox UI in `src/ui/`, composition and styles in `app/`, scoped chat/review/approval contracts in `src/contracts/`, application/adapter and schema changes for durable handoffs and conversation status, browser and integration tests. Keep the existing bounded graph and booking/approval authority. Use the current review and approval flows where they fit. External messaging, live staffing and emergency dispatch are excluded.

**Exit evidence** Mobile and desktop journeys cover follow-up, no parent source controls, available and unavailable staff, duplicate submissions, refresh/restart, staff attribution, expired and resolved states, and unauthorized reads or replies. Staff can open a queue item and respond in the same chat. Move existing citation assertions to staff trace or API evidence checks and verify the parent answer separately. Existing urgent-safety, child-data, illness-review and tour tests pass. Any agent changes require Q-12 on the reviewed SHA.

### Phase 5 · Knowledge

**Requirements** O-01, O-03, P-02, P-03, E-01.

- Build one **Knowledge** catalog for every seeded policy and all seven Little Oaks handbook chapters. Show effective content and version history, with readable prior versions, authorship and publication time. Let staff edit and preview content, validate it, and explicitly publish a version. Represent a known gap such as sibling discount and allow staff to fill it with reviewed content.
- Reuse hours, discount and handbook writes where applicable. Add record-specific editors for the other seeded policies and for structured calendar, tuition, menus and slots to fulfill O-01. Keep structured sources authoritative for operational facts and show which record staff should edit when handbook text overlaps.
- Keep policy-gap replay available from Needs attention. Open the related knowledge item to fix a gap, compare the original and read-only replay, then let staff verify and resolve the case.

**Owned paths and interfaces** Staff Knowledge UI, scoped knowledge list/detail/history and publish routes, typed contracts and Postgres adapters, seeded knowledge and versioning tests. Editing uses the expected current version and explicit effective dates. AI drafting, rollback and vector search are excluded.

**Exit evidence** Staff can find and update a chapter, a policy and each supported operational record type in the browser. Tests cover effective dates, validation, concurrent publish conflicts, parent/read scope, and retained historical evidence. A fresh eligible answer uses the new version. Replay preserves the original and creates no booking, message or escalation.

### Phase 6 · Conversation log and feedback

**Requirements** O-02–O-04, O-07, E-01.

- Provide a paginated **Conversation log** for all retained workspace chats. Open a conversation and inspect its turns, the original agent response, staff replies and disposition. Provide turn-level outcome, evidence version, tool outcomes, latency, and model, prompt and graph versions. Show available input and output token totals. Distinguish unavailable counts from known zero use, and label replays as separate runs.
- Let staff rate an assistant response **Good** or **Needs improvement**. Require a short reason for Needs improvement. Link the rating, note and staff attribution to the original response and route the issue to Needs attention. Keep repeated submissions from creating duplicate cases. Rating or feedback cannot publish knowledge, change the transcript or send a reply.
- Include outcome counts and observed activity in the log. Retain the original trace, any later staff reply, and replay results so reviewers can compare them in context.

**Owned paths and interfaces** Log and feedback UI, scoped conversation list/detail and rating contracts, trace reads, feedback persistence and queue linkage, operator integration and browser tests. Keep log access staff-only and workspace-scoped. Model-based scoring, automated remediation and richer analytics are excluded.

**Exit evidence** Staff can find a chat older than the current ten-trace window, inspect per-turn tokens and evidence, submit both ratings, and see negative feedback in the inbox after reload. Test immutable audit data, duplicate feedback/retry, missing usage, cross-workspace denial and scoped reset.

### Phase 7 · Evaluate and release

**Requirements** E-02, E-03 and all applicable P0 journeys.

- Provision disposable synthetic workspaces per evaluation case and run the real chat, follow-ups and decision flows with actual model calls. Preserve the versioned 60-case baseline and include handbook coverage such as the incomplete packing answer. Assert evidence, safety and side effects with deterministic checks, and report observed semantic results.
- Start the production-workflow runner alongside Phase 4 so agent-affecting changes can meet Q-12 as they land. The current proposal-only suite remains diagnostic. Apply the existing Q-12 thresholds and critical repetitions to the actual workflow and record results for the exact reviewed commit.
- Rehearse all PRD journeys across mobile and desktop, check accessibility and reset, verify the production build and approved hosted preview with managed Postgres, and prove restart/resume across separate invocations. Supply reproducible setup and a one-page explanation or a video under two minutes.

**Owned paths and interfaces** `evals/`, fixtures, CI evaluation wiring, deployment and walkthrough docs, and cross-phase E2E suites. Human approval governs deployment and any gate changes.

**Exit evidence** Full `npm run verify`, passing Q-12 report on the exact release SHA, a verified hosted URL, reproducible synthetic walkthrough, and documented preview runtime and restart evidence. An incomplete earlier phase gate stays open until evidence is recorded.

## Handoff and evaluation baseline

Use the [local launcher](PHASE-2.md#local-profile-picker) with synthetic Postgres. Configure a provider for live answers and choose a demo clock within the seeded effective dates. Use the profile picker on the protected preview under ADR-0009. Standard hosting uses access-code sign-in.

The 60 synthetic cases cover 15 direct facts, 10 multi-source, 5 ambiguous or multi-turn, 10 sensitive, 10 missing or conflicting, and 10 actions or adversarial prompts. Version fixtures with the fixed clock, expected outcomes, source versions, expected facts, prohibited claims/actions and mutation counts. Report denominators, per-category results, requested and observed model, prompt versions, usage, latency and cost. Apply [the quality gates](QUALITY-GATES.md) to each change. Handoffs record the commit, decisions, owned paths, actual commands and results, and open issues.
