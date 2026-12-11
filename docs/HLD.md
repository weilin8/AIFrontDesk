# High-level design — AI Front Desk POC

Status: proposed v0.2 | December 9, 2026 | Implemented baseline `f2f3271`

## Drivers

PRD G1–G4 guide a grounded front desk, durable human decisions, operator-owned knowledge, and future Brightwheel integration. ADR-0001 through ADR-0007 and ADR-0009 govern implementation. The [delivery plan](engineering/DELIVERY-PLAN.md) maps the checked-out workflows to the next UX phases.

## Implemented architecture

```mermaid
flowchart TD
  P[Parent chat] --> A[Next.js route handlers and scoped session]
  O[Staff desk] --> A
  A --> G[LangGraph front desk]
  G --> M[OpenAI-compatible model adapter]
  G --> U[Safety checks and application answer functions]
  U --> R[Typed operational reads and published handbook]
  A --> H[Approval and action services]
  H --> G
  A --> S[Conversation, publication, review and audit adapters]
  G -->|Checkpoints| DB[(PostgreSQL)]
  R --> DB
  H --> DB
  S --> DB
```

Next.js and React share a strict TypeScript codebase. Zod validates boundary contracts. The route-handler composition root wires PostgreSQL, the OpenAI-compatible adapter and LangGraph's Postgres checkpointer into application functions. The runtime supports direct OpenAI and Vercel AI Gateway via server environment configuration. Versions are pinned in the lockfile and the local and CI Node patch is pinned in `.nvmrc`. The approved hosting candidate is still Vercel Node with managed PostgreSQL. Managed connection, request duration and separate-invocation checkpoint behavior need preview evidence.

Domain code is framework-independent. Application code owns workflow rules and depends on typed contracts and ports. Workflow composes those rules, infrastructure implements the ports, and UI calls public APIs. The server derives workspace, center, actor and role from its session. Under ADR-0009, the code-free picker provisions synthetic actors through the loopback launcher and an explicitly configured protected preview. Parent and Staff use scoped cookies in separate URL namespaces. Standard hosted sign-in uses scoped access codes.

## Implemented workflow

1. `POST /api/chat` validates the parent session, conversation ownership, input and rate limit. It restores the conversation's latest intent and runs the bounded graph on a scoped exchange thread. The current tuition follow-up uses that prior intent and the program name. Other follow-ups receive limited conversational context.
2. Server safety checks handle urgent, restricted, allergy and illness requests. For routine questions the provider classifies the question into a typed intent. Application functions select deterministic reads and format structured facts. The graph can combine bounded routes. For handbook questions the scoped read supplies the seven current published chapters to a separate synthesis call. The application requires known cited chapter IDs and declines unsupported results. Citation validation establishes provenance. Semantic completeness remains an evaluation concern.
3. The production graph uses classify, answer and awaitHuman nodes. Tour confirmation and bounded reviews for illness and some missing evidence interrupt on the exchange thread. The server stores and validates the associated approval. Both parent confirmation and staff decisions use `POST /api/approvals/:id/decision`, with role-specific payloads and checks. It resumes the same exchange checkpoint and finalizes through the action adapter. Booking revalidates availability and the transaction enforces uniqueness and persists a simulated receipt.
4. Chat records the question and immutable response trace per exchange. Conversation reads overlay action results on the original exchange, and the parent manually refreshes pending status. The review view derives candidates from original outcomes/risk and joins queue dispositions. Staff decisions and queue dispositions are distinct today. The next UX phase reconciles their display so a completed item does not appear to be waiting.
5. Replay loads the original scoped exchange and invokes the front desk with fresh in-memory checkpoint state and current evidence. The route saves a separate replay trace, without committing an approval, booking or message. Gap resolution requires a linked replay and a staff disposition.

Approval binding includes scope, role, proposal fingerprint, expiry and reviewed sources. Resumed nodes can re-execute from the start, so effects must remain idempotent and durable. The checkpointer supplies workflow state and the approval service owns authorization. Staff decisions remain subject to hard safety limits. Preserve retry and restart behavior when changing the presentation or status projection.

## Domain and tool contracts

`RequestContext` (server-owned): workspaceId, centerId, actorId, role, conversationId, timezone, clock. Tool callers cannot pass tenant IDs, SQL, arbitrary URL or credentials. `ToolResult<T>`: status (`ok|not_found|stale|conflict|unavailable|forbidden`), typed data, immutable source refs, observedAt. `SourceRef`: type, recordId, version, title, effective interval; IDs resolved within scope. `AgentResponse`: outcome (`answered|clarification_required|confirmation_required|staff_review_pending|restricted|urgent|failed|action_completed|rejected`), message, intent, risk, sources, reasonCode, pendingActionId/receipt when appropriate. Actual outcomes assigned by application, not trusted from model.

| Tool port | Seed adapter | Future authoritative service | Access |
|---|---|---|---|
| PolicySearch | Published versioned records | Handbook/center policy service | Read |
| Calendar | Hours, closure coverage, events | Calendar service | Read |
| Tuition | Program rates, validity | Billing/admissions rate schedule (not invoices) | Read |
| Meals | Date-specific menus | Meal planning service | Read |
| Tours | Availability and booking | Admissions/tour service | Read + confirmed write |
| Staff decisions and review triage | Scoped approval store, review view and dispositions | Staff work queue | Server-controlled write |

Future service/API names are conceptual; no private Brightwheel endpoints are assumed. Model-visible tools have narrow schemas; no universal CRUD, generic query or external network tool. Write tools reachable only through authorized graph branches; application independently verifies approvals. Separate port interfaces for read/write when useful. Tool errors are explicit; absence is not a negative fact. Structured calendar/tuition/date facts come from deterministic lookups; dates use center timezone and injected clock. Policy retrieval uses published records scoped by effective interval/audience; use topic-filtered policy reads and a bounded full handbook set; conflicting policies require staff review unless explicit authority precedence resolves them. Keep structured data out of embeddings. A later retrieval adapter may implement hybrid search without changing callers.

## Persistence and correctness

PostgreSQL stores workspace and session records, policy versions, typed operational evidence, conversations, exchanges with embedded trace payloads, approvals, action results, bookings, dispositions and separate replay traces. LangGraph uses separate checkpoint tables. Existing scoped transactions and constraints protect version publication, conversation ownership, booking idempotency and workspace reset. Published policy versions and original execution traces remain available after later edits. Bookings and receipts must agree with persisted results.

Extend the same scoped database for new handoff status and per-response staff feedback. Keep original agent output, staff replies, feedback and replay outcomes separately attributable. A reset clears the workspace's new records along with existing conversations and traces. Bound transcript and trace access to staff of the same workspace and center, and parent access to the actor's own conversation. Keep inputs bounded and synthetic, minimize stored payloads, and keep credentials and private reasoning outside the UI and trace.

## Trust and safety

Layered checks: input risk/urgency and adversarial indicators; typed tool validation; server authorization; evidence existence and currentness; deterministic comparison of structured facts; semantic groundedness eval; action confirmation and transaction; safe fallback. Use structured response templates for critical values where practical. Citation validity is necessary but not sufficient for correctness. Model and retrieved content are untrusted instructions. Sensitive illness policy may be quoted; no individual medical clearance or diagnosis. Food allergy safety is not certified by menu. Pickup/custody and child records are restricted; no data/action tools for them. For urgent danger provide immediate contact/emergency guidance without promising dispatch. Staff review edits must meet same constraints. On model/provider failure no hallucinated answer, use safe static fallback and log reason.

## Current API and UI surfaces

| Surface | Implemented |
|---|---|
| Parent | `POST /api/chat` and `GET /api/conversations/:id` return history and current result. The UI restores the conversation ID from session storage and renders source accordions, pending refresh, and tour confirmation and receipts. |
| Staff triage | `GET /api/reviews` lists scoped queue metadata. Decision, replay and disposition routes provide bounded review controls. The UI offers a preset safe edit and a before/after replay. |
| Knowledge | Staff publish hours, manage the sibling discount through a topic route, and publish a known handbook chapter through `POST /api/handbook/:id/publish`. The screen exposes hours and a fixed discount publisher. A chapter catalog, staff editor and version browser remain planned. |
| Transparency | `GET /api/metrics` summarizes observed exchanges and pending reviews. `GET /api/traces` returns ten recent exchange traces with model, prompt, graph, evidence, tool outcomes, latency and usage when available. The staff UI lacks a conversation index, full transcripts and ratings. |

## Planned UX

### Parent conversation

Identify the AI front desk at entry. Use natural replies, short paragraphs and one targeted clarification at a time. The composer, in-thread status and optional next actions are the primary controls. Keep parent messages, assistant replies and staff replies visibly and accessibly attributed. Preserve loading, retry, conversation restoration and mobile keyboard/focus behavior. Keep exact dates, timezone and receipts for tour actions. Sources remain in the internal evidence contract and staff views. The parent presentation carries the answer and any plain-language uncertainty.

The application decides when to offer **Ask staff**. Separate reply availability from whether the desk accepts requests. Signed-in foreground staff tabs report presence through a workspace-scoped API. A tab refreshes presence every 15 seconds and its record expires after 45 seconds. The parent sees only the aggregate Online or Away state. Staff can override the state through the demo control and return to Automatic at any time. Offer the request when the desk can accept it and staff can help. On a parent's acceptance, persist a scoped handoff with idempotency, then show that it was received. Show waiting, replied, closed, and expired or unavailable states in context. Reuse the existing refresh mechanism and keep status visible when reopening the chat. Staff messages appear as new attributed entries, with the original exchange retained in the audit record. Show Leave a message when the office is away and the desk accepts requests. If the desk cannot accept requests, offer the appropriate direct contact option. Acknowledge a response window only if the desk has an authoritative one. Urgent safety guidance remains immediate. Restricted requests keep their direct-contact guidance, and existing mandatory review and tour confirmation remain separate from the optional handoff.

### Staff pages

| Page | Main task | Interactions |
|---|---|---|
| Needs attention | Work conversations needing action | Default to open cases and show reason, age and state. Open the relevant thread and evidence. Use a safe staff reply, bounded approval/edit/reject, or resolve/dismiss as appropriate. Link policy gaps to Knowledge and show a before/after replay for verified resolution. Show pending and gap counts here. |
| Knowledge | Maintain policies and the family handbook | Browse all seeded policies and chapters by title or topic, inspect active content and historical versions, edit and preview, and publish with explicit confirmation and an effective date. Display who published each version when recorded. Handle stale edits as conflicts. Use typed fields for dates, rates, menus and slots. Explain where authoritative structured records overlap with handbook text. |
| Responses | Review individual assistant replies | List scoped replies with pagination, outcome and unrated filters. Open the selected reply with the conversation available on demand. Show the original transcript, staff replies, outcome and available input/output token usage per assistant turn. Evidence versions, tools, guardrails, latency and model/prompt/graph versions are inspectable at the turn. Label missing usage and separate replays. Offer Good or Needs improvement, with a required written reason for Needs improvement. Show observed activity separately from any demo seed activity. |

The new API contracts need staff-only scoped conversation reads, a bounded handoff submission and status projection, a knowledge catalog and version history, and a response-linked rating write. Existing approval and publish endpoints remain the starting point. Feedback records the staff author and a link to the original exchange. A negative rating creates or links one actionable queue case. Feedback leaves the original response, published knowledge and parent conversation content intact. Staff see only technical evidence needed to review the response. The model has no access to these staff mutation endpoints.

## POC vs production readiness

| Area | POC | Required after POC / before real rollout |
|---|---|---|
| Integration | Seed adapters | Contract-tested real Brightwheel APIs, source ownership, rate limits, SLAs and scoped credentials |
| Identity and isolation | Fictional workspaces, server-scoped session and role; adversarial scope tests | Real SSO/parent identity, RBAC/ABAC, defense-in-depth tenant isolation (DB/RLS or equivalent), service auth, thread/checkpoint/cache/log isolation, cross-tenant security testing and review |
| Knowledge | Seeded policies, structured records and seven versioned handbook chapters | Document ingestion, versioning/effective dates, hybrid/vector retrieval only if justified, document ACLs and retrieval eval |
| Privacy | Synthetic data, minimal retention, demo guardrails | Privacy/legal/security review, data minimization, consent where required, encryption/key management, retention/deletion/export, vendor controls and incident response |
| Reliability | Durable approvals, transaction, bounded failures | SLOs, load/chaos testing, queues/outbox/reconciliation, disaster recovery, rollout/canary/rollback, graph/checkpoint migrations, on-call |
| Safety | Explicit restrictions and synthetic evals | Domain expert policy review, multilingual/accessibility assessment, red-team tests, shadow pilot and staged risk-based enablement |
| Channels | Mobile web | Native app, messaging/SMS/voice integration, notification delivery, escalation staffing and SLA |
| Personalization | No child-specific data | Explicit permissions for family/child data, record-level authorization and purpose limitation |

Production isolation is a release blocker, not discretionary backlog. Use only synthetic family data and keep live Brightwheel credentials outside the POC. Pre-production verification includes attempts to enumerate or resume another tenant's threads, retrieve another tenant's sources, leak via caches/logs, and forge approvals. POC does not claim production compliance.

## Design alternatives

Direct tool calling + custom state machine: less dependency, more manual checkpoint/resume/retry complexity; viable if no HITL, rejected for this POC. LangGraph: explicit states and interrupt/resume, additional abstraction and migration burden; keep nodes framework-thin. Multi-agent: unnecessary coordination and expanded attack surface for these bounded workflows. Prompt-only/RAG: baseline for small static FAQ, insufficient for reliable transactions and dynamic precise facts. Vector-first: unnecessary for small curated policies, adds freshness/ACL/index overhead. Full production multi-tenancy: critical before live rollout, not needed for fictional single-center demo; preserve scoped contracts now.

## References

- [LangGraph.js interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
- [LangGraph.js persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence)
- [Thinking in LangGraph](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)
