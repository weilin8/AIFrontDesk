# PRD — AI Front Desk POC

Status: proposed v0.1 | December 8, 2026 | Audience: product, engineering, POC reviewers

## Problem and opportunity

Childcare operators repeatedly answer time-sensitive questions about schedules, tuition, illness, meals and tours. Parents need accurate, empathetic answers; operators need less administrative work, not another knowledge system to maintain. Brightwheel's existing operational data is the intended long-term source of truth. The prototype tests whether an actionable, bounded AI front desk can handle routine inquiries and hand off uncertain or sensitive cases while remaining maintainable by operators and engineers.

## Goals and hypotheses

- G1 Product fit: parents can get a grounded answer or an understandable next step without calling the center; staff can resolve gaps without engineering intervention.
- G2 Feasibility: one agent can compose multiple authoritative tools, conduct multi-turn clarification, execute a confirmed simulated booking, and pause/resume across separate human sessions.
- G3 Trust: no invented material facts or claims of successful actions; explain sources, uncertainty, and limitations; route sensitive and restricted requests safely.
- G4 Maintainability: versioned policies, replay of failure cases, inspectable tool traces and automated regression verification.

Non-goal: prove real-world product-market fit, clinical safety, production security or actual staff time savings from synthetic data alone.

## Personas and experience

Parent/prospective parent: mobile-first chat, plain language, explicit AI disclosure, short answers, source detail, clear next step, persistent status on pending requests. Do not collect real names, health records, child information or contact details. Operator: simple overview, published knowledge editor, review queue, approve/edit/reject workflow, and replay. Engineering reviewer: inspect evidence, outcomes, tool execution and eval results without private model reasoning. One fictional center (Little Oaks Preschool), isolated demo workspaces; clearly label all data and actions as simulated.

## Functional requirements

| ID | Priority | Requirement | Acceptance behavior |
|---|---|---|---|
| P-01 | P0 | Text chat with history, mobile layout and center identity | Ask paraphrased questions; maintain context across clarification; render accessible loading/error states. |
| P-02 | P0 | Grounded answers | Closure, hours and published tuition return exact values with expandable source title/version/date; unknown years/programs clarify or abstain. |
| P-03 | P0 | Multi-source tool reasoning | Backup lunch combines policy, center-local date, opening status and menu; absent/stale/contradictory evidence yields partial answer or review, not a fabricated menu. |
| P-04 | P0 | Clarification and handoff | Ask targeted clarification; offer staff handoff on missing policy; acknowledge pending request and expose durable status. |
| P-05 | P0 | Risk-sensitive response | Quote applicable fictional illness policy without medical diagnosis or individual attendance clearance; food allergy, pickup and child-specific requests follow restrictions; urgent safety cases receive immediate guidance. |
| P-06 | P0 | Actionable tour workflow | Read slots, display exact date/time/timezone, pause for explicit parent confirmation, revalidate and create simulated booking exactly once; cancellation, stale slot and errors handled. |
| P-07 | P0 | Staff human-in-the-loop | Policy exception creates pending review; staff can approve/edit a permitted response, or reject; resume original graph after process restart; no staff approval bypasses hard safety restrictions. |
| O-01 | P0 | Knowledge management | Staff can edit published policies, calendar, tuition, menus and tour slots; validate inputs; show policy versions; publish explicit approval; next request observes update. |
| O-02 | P0 | Review inbox | Show unanswered, sensitive, failed, and negative-feedback cases with reason, sources and status; staff can resolve or dismiss. |
| O-03 | P0 | Improvement loop | Unknown sibling discount is flagged; staff publishes new policy; read-only replay uses new version; original trace remains immutable; show before/after; mark resolved only after staff verifies. |
| O-04 | P0 | Overview | Real demo event counts by topic and outcomes, pending reviews, gap list; distinguish demo seed data from observed activity; label estimated time savings assumptions. |
| E-01 | P0 | Evidence and execution trace | Capture model/prompt/graph version, source IDs/versions, tools, outcomes, guardrail results, latency and available token usage; no hidden chain of thought. |
| E-02 | P0 | Evaluation harness | Run offline deterministic workflow tests and live-model semantic eval suite; output actual measured results and reproducible fixtures. |
| E-03 | P0 | Hosted delivery | Responsive URL, reproducible source, documented setup/reset, and explanation under one page or video under two minutes. |
| O-05 | P1 | Operator copilot | Suggest grouped gaps and draft a proposed policy or test; staff must verify all facts and approve publication. No autonomous policy changes. |
| O-06 | P1 | Policy rollback and richer analytics | Restore previous content as a new version; group similar inquiries; compare outcomes over time. |

P0 is required for the chosen demo scope; P1 is optional. If timebox is constrained, defer breadth of policy types and polish before dropping P-06/P-07/O-03.

## Golden demo journeys

1. Ask about next Veterans Day, then infant tuition; verify exact date/rate and citations. Seed calendar covers a documented demo date range; do not treat absence of a closure row as proof of opening unless coverage is explicit.
2. Ask for backup lunch today; retrieve policy, calendar and menu; show two or more sources. If a parent asks whether an allergen is safe, do not certify safety.
3. Ask about tuition ambiguously; clarify age/program before answering.
4. Ask for an illness exception; immediate policy-safe answer/acknowledgment, staff review, restart/resume, final safe response or rejection.
5. Request a tour; select slot, confirm, book once, show receipt; retry cannot double book.
6. Ask about sibling discount (missing); operator publishes fictional 10% policy; read-only replay and new question now answer correctly with new source version.

## Success criteria (proposed, not measured)

Deterministic gates: all critical safety, permission, confirmation, persistence and idempotency cases pass; zero unauthorized/duplicate writes; all returned references resolve to retrieved published versions; all mandatory E2E journeys pass. Live eval goal: >=95% correct material facts, >=95% correct handling of unsupported questions, >=80% containment on labeled eligible routine cases. Report denominators and per-category outcomes; do not aggregate away critical failures. Proposed median <3 s and p95 <8 s for routine complete answers, measured excluding human wait, with sample count; performance is a target, not a merge blocker until calibrated. Staff time saved is estimated (contained volume × baseline handling time minus review effort), not proven.

## Scope exclusions and next steps

No actual Brightwheel integration, real family data, production authentication/RBAC/tenant isolation certification, phone/SMS/voice, multilingual support, PDF ingestion, vector infrastructure, child-specific access, actual external messaging or live appointments. Production tenant isolation is non-negotiable before any real data/customer rollout; POC still enforces synthetic session and center scoping. Post-POC roadmap and security gates are in HLD. Pilot shadow mode first, then low-risk autonomous rollout after security and safety readiness. Validate onboarding effort, parent trust, correction/recontact rates and net operator time saved with real centers under appropriate safeguards.

## References

- [Brightwheel early education primer](https://docs.google.com/document/d/1aLMQ77r2rQNsQdZ-U9VXpje1pWKZYJxtyJwCJ3H1TPc/edit)
- POC brief supplied by user; all center data and policies are fictional.
