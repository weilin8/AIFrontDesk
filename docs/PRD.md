# PRD — AI Front Desk POC

Status: proposed v0.2 | December 10, 2026 | Audience: product, engineering, POC reviewers

## Problem and opportunity

Childcare operators repeatedly answer time-sensitive questions about schedules, tuition, illness, meals and tours. Parents need accurate, empathetic answers; operators need less administrative work, not another knowledge system to maintain. Brightwheel's existing operational data is the intended long-term source of truth. The prototype tests whether an actionable, bounded AI front desk can handle routine inquiries and hand off uncertain or sensitive cases while remaining maintainable by operators and engineers.

## Goals and hypotheses

- G1 Product fit: parents can get a grounded answer or an understandable next step without calling the center; staff can resolve gaps without engineering intervention.
- G2 Feasibility: one agent can compose multiple authoritative tools, conduct multi-turn clarification, execute a confirmed simulated booking, and pause/resume across separate human sessions.
- G3 Trust. Ground material facts and action claims in inspectable evidence. Explain uncertainty and limitations in plain language and route sensitive requests safely.
- G4 Maintainability: versioned policies, replay of failure cases, inspectable tool traces and automated regression verification.

Non-goal: prove real-world product-market fit, clinical safety, production security or actual staff time savings from synthetic data alone.

## Personas and experience

Parents and prospective parents use a mobile-first conversation with Little Oaks. The assistant introduces itself as the AI front desk, gives short natural answers, remembers the context needed for follow-ups, and keeps requests and receipts in the conversation. Staff replies are attributed to staff. Evidence is available in the staff workspace. Label the fictional center and simulated actions. Keep real names, health records, child information and contact details out of the demo.

The staff workspace has **Needs attention**, **Knowledge**, and **Responses** pages. Staff can work through conversations needing action, make and publish versioned edits to policies and handbook chapters, and see how the assistant answered. Engineering reviewers can inspect evidence, outcomes, tool execution and eval results. Private model reasoning stays outside the product.

## Functional requirements

| ID | Priority | Requirement | Acceptance behavior |
|---|---|---|---|
| P-01 | P0 | Conversational chat with history, mobile layout and center identity | Disclose AI at entry, answer in plain language, carry context across clarification, and show accessible loading, retry, and staff reply states. |
| P-02 | P0 | Grounded answers | Closure, hours and published tuition return exact values. Parent chat omits source controls and metadata. Staff can inspect the exact source title, version and effective date. Unknown years or programs trigger clarification or abstention. |
| P-03 | P0 | Multi-source tool reasoning | Backup lunch combines policy, center-local date, opening status and menu; absent/stale/contradictory evidence yields partial answer or review, not a fabricated menu. |
| P-04 | P0 | Clarification and handoff | Ask targeted clarification. Offer an in-chat staff request when a person can help and the desk is set to accept it. Acknowledge receipt after it is saved and show durable status and the staff reply in the same conversation. Show whether staff are online or away. When staff are away, parents can still leave a message if the desk accepts requests. Give a direct contact option when appropriate and communicate unknown wait times honestly. |
| P-05 | P0 | Risk-sensitive response | Quote applicable fictional illness policy without medical diagnosis or individual attendance clearance; food allergy, pickup and child-specific requests follow restrictions; urgent safety cases receive immediate guidance. |
| P-06 | P0 | Actionable tour workflow | Read slots, display exact date/time/timezone, pause for explicit parent confirmation, revalidate and create simulated booking exactly once; cancellation, stale slot and errors handled. |
| P-07 | P0 | Staff human-in-the-loop | Policy exception creates pending review; staff can approve/edit a permitted response, or reject; resume original graph after process restart; no staff approval bypasses hard safety restrictions. |
| O-01 | P0 | Knowledge management | Staff can browse and edit all seeded policies and handbook chapters, calendar, tuition, menus and tour slots using appropriate forms. Validate edits, keep prior policy and handbook versions readable, require explicit staff publication, and use the new version when it becomes effective. |
| O-02 | P0 | Review inbox | Show conversations with parent handoffs, unanswered questions, sensitive cases, failures and negative feedback that need attention. Open the chat, see why it was queued, and act with the applicable reply, approval, resolution or dismissal controls. |
| O-03 | P0 | Improvement loop | Unknown sibling discount is flagged; staff publishes new policy; read-only replay uses new version; original trace remains immutable; show before/after; mark resolved only after staff verifies. |
| O-04 | P0 | Overview | Show real demo counts by topic and outcome, open work and gaps within Needs attention and Responses. Distinguish demo seed data from observed activity. Label assumptions for any time savings estimate. |
| E-01 | P0 | Evidence and execution trace | Capture model/prompt/graph version, source IDs/versions, tools, outcomes, guardrail results, latency and available token usage; no hidden chain of thought. |
| E-02 | P0 | Evaluation harness | Run offline deterministic workflow tests and live-model semantic eval suite; output actual measured results and reproducible fixtures. |
| E-03 | P0 | Hosted delivery | Responsive URL, reproducible source, documented setup/reset, and explanation under one page or video under two minutes. |
| O-07 | P0 | Conversation review and feedback | Staff can browse one row per retained assistant reply, see its outcome and available input/output tokens, and rate it Good or Needs improvement. The full conversation remains available from the selected reply. A Needs improvement rating requires actionable written feedback and creates or links an item in Needs attention. Keep evidence and original replies immutable. |
| O-05 | P1 | Operator copilot | Suggest grouped gaps and draft a proposed policy or test; staff must verify all facts and approve publication. No autonomous policy changes. |
| O-06 | P1 | Policy rollback and richer analytics | Restore previous content as a new version; group similar inquiries; compare outcomes over time. |

P0 is required for the demo. P1 is optional. Sequence textual knowledge editing before the typed operational editors. O-01 retains the full set of editors for the release. P-06, P-07 and O-03 remain golden journeys.

## Golden demo journeys

1. Ask about next Veterans Day, then infant tuition; verify the exact date and rate in chat and the matching source versions in the staff log. Seed calendar covers a documented demo date range; do not treat absence of a closure row as proof of opening unless coverage is explicit.
2. Ask for backup lunch today; retrieve policy, calendar and menu. Verify the cited evidence in the staff log. If the parent forgot a lunchbox, offer to check with the classroom. After the parent accepts, staff can confirm in the same thread that a meal was set aside. Only the staff reply confirms the arrangement. If a parent asks whether an allergen is safe, do not certify safety.
3. Ask about tuition ambiguously; clarify age/program before answering.
4. Ask for an illness exception; immediate policy-safe answer/acknowledgment, staff review, restart/resume, final safe response or rejection.
5. Request a tour; select slot, confirm, book once, show receipt; retry cannot double book.
6. Ask about the missing sibling discount policy. Staff publish a fictional 10% policy, verify that a read-only replay and a fresh question use the new version, and inspect the original gap and evidence.
7. Ask for help a staff member can provide. Send a request, return to the conversation after a staff reply, and see who replied and whether the request is complete. In the unavailable scenario, give a clear contact option with no response-time promise.
8. Open a reply in Responses, inspect its evidence and token usage, and mark the answer Needs improvement with a note. Find the linked case in Needs attention and verify the original reply is preserved.

## Success criteria (proposed, not measured)

Deterministic gates: all critical safety, permission, confirmation, persistence and idempotency cases pass; zero unauthorized/duplicate writes; all returned references resolve to retrieved published versions; all mandatory E2E journeys pass. Live eval goal: >=95% correct material facts, >=95% correct handling of unsupported questions, >=80% containment on labeled eligible routine cases. Report denominators and per-category outcomes; do not aggregate away critical failures. Proposed median <3 s and p95 <8 s for routine complete answers, measured excluding human wait, with sample count; performance is a target, not a merge blocker until calibrated. Staff time saved is estimated (contained volume × baseline handling time minus review effort), not proven.

## Scope exclusions and next steps

No actual Brightwheel integration, real family data, production authentication/RBAC/tenant isolation certification, phone/SMS/voice, multilingual support, PDF ingestion, vector infrastructure, child-specific access, actual external messaging or live appointments. Production tenant isolation is non-negotiable before any real data/customer rollout; POC still enforces synthetic session and center scoping. Post-POC roadmap and security gates are in HLD. Pilot shadow mode first, then low-risk autonomous rollout after security and safety readiness. Validate onboarding effort, parent trust, correction/recontact rates and net operator time saved with real centers under appropriate safeguards.

## References

- [Brightwheel early education primer](https://docs.google.com/document/d/1aLMQ77r2rQNsQdZ-U9VXpje1pWKZYJxtyJwCJ3H1TPc/edit)
- POC brief supplied by user; all center data and policies are fictional.
