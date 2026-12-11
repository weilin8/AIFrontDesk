# High-level design — AI Front Desk POC

Implementation baseline `4cb2c4e` · December 10, 2026

## Drivers

PRD G1–G4 guide a grounded front desk, durable human decisions, operator-owned knowledge, and future Brightwheel integration. ADR-0001 through ADR-0007 and ADR-0011 govern implementation. The [delivery plan](engineering/DELIVERY-PLAN.md) tracks the implemented phases and outstanding release evidence.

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

Next.js and React share a strict TypeScript codebase. Zod validates boundary contracts. The route-handler composition root wires PostgreSQL, the OpenAI-compatible adapter and LangGraph's Postgres checkpointer into application functions. The runtime supports direct OpenAI and Vercel AI Gateway via server environment configuration. Versions are pinned in the lockfile and the local and CI Node patch is pinned in `.nvmrc`. The [preview deployment workflow](engineering/PREVIEW-CD.md) deploys verified main commits to Vercel Preview and checks that the public picker and health endpoint respond. Managed connection, request duration and separate-invocation checkpoint behavior need preview evidence.

Domain code is framework-independent. Application code owns workflow rules and depends on typed contracts and ports. Workflow composes those rules, infrastructure implements the ports, and UI calls public APIs. The server derives workspace, center, actor and role from its session. Under ADR-0011, the profile picker provisions synthetic actors through the loopback launcher and an explicitly configured public Vercel Preview. The stable and generated Preview URLs offer the same picker. The server requires valid Preview configuration, project identity, and an approved origin. Parent and Staff use scoped cookies in separate URL namespaces.

## Implemented workflow

1. `POST /api/chat` validates the parent session, conversation ownership, input and rate limit. It restores the conversation's latest intent and runs the bounded graph on a scoped exchange thread. A program name can continue a tuition question. A short date reply can continue a calendar or tour request.
2. Server safety checks handle urgent, restricted, allergy and illness requests. For routine questions the provider classifies the question into a typed intent. Application functions select deterministic reads and format structured facts. The graph can combine bounded routes. For handbook questions the scoped read supplies up to seven current published chapters to a separate synthesis call. The application requires known cited chapter IDs and declines unsupported results. Citation validation establishes provenance. Semantic completeness remains an evaluation concern.
3. The production graph uses classify, answer and awaitHuman nodes. Tour confirmation and bounded reviews for illness and some missing evidence interrupt on the exchange thread. The server stores and validates the associated approval. Both parent confirmation and staff decisions use `POST /api/approvals/:id/decision`, with role-specific payloads and checks. It resumes the same exchange checkpoint and finalizes through the action adapter. Booking revalidates availability and the transaction enforces uniqueness and persists a simulated receipt.
4. Chat stores the question and original response trace for each exchange. Parent history projects action results, request status and attributed staff replies. While a staff request or review is pending, a visible parent tab refreshes the conversation every four seconds and on return to the tab. Parents can also refresh manually.
5. Replay loads the original scoped exchange and invokes the front desk with fresh in-memory checkpoint state and current evidence. The route saves a separate replay trace, without committing an approval, booking or message. Gap resolution requires a linked replay and a staff disposition.

Approval binding includes scope, role, proposal fingerprint, expiry and reviewed sources. Resumed nodes can re-execute from the start, so effects must remain idempotent and durable. The checkpointer supplies workflow state and the approval service owns authorization. Staff decisions remain subject to hard safety limits. Preserve retry and restart behavior when changing the presentation or status projection.

## Domain and tool contracts

`RequestContext` (server-owned): workspaceId, centerId, actorId, role, conversationId, timezone, clock. Tool callers cannot pass tenant IDs, SQL, arbitrary URL or credentials. `ToolResult<T>`: status (`ok|not_found|stale|conflict|unavailable|forbidden`), typed data, immutable source refs, observedAt. `SourceRef`: type, recordId, version, title, effective interval; IDs resolved within scope. `AgentResponse`: outcome (`answered|acknowledged|clarification_required|confirmation_required|staff_review_pending|restricted|urgent|failed|action_completed|rejected`), message, intent, risk, sources, reasonCode, pendingActionId/receipt when appropriate. Actual outcomes assigned by application, not trusted from model.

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

The same database stores handoffs and staff replies, presence, knowledge version history and per-response ratings. Feedback and replay link to the original exchange. Workspace reset clears its conversations and associated records. Staff reads are scoped to the workspace and center. Parents can read their own conversations.

## Trust and safety

Layered checks: input risk/urgency and adversarial indicators; typed tool validation; server authorization; evidence existence and currentness; deterministic comparison of structured facts; semantic groundedness eval; action confirmation and transaction; safe fallback. Use structured response templates for critical values where practical. Citation validity is necessary but not sufficient for correctness. Model and retrieved content are untrusted instructions. Sensitive illness policy may be quoted; no individual medical clearance or diagnosis. Food allergy safety is not certified by menu. Pickup/custody and child records are restricted; no data/action tools for them. For urgent danger provide immediate contact/emergency guidance without promising dispatch. Staff review edits must meet same constraints. On model/provider failure no hallucinated answer, use safe static fallback and log reason.

## Current API and UI surfaces

The paths below name the shared route handlers. In the profile picker, the client calls them under `/demo/parent` or `/demo/staff` with the corresponding session cookie.

| Surface | Behavior and interfaces |
|---|---|
| Parent chat | `POST /api/chat` and `GET /api/conversations/:id` return the parent transcript, request status, tour confirmations and simulated receipts. The parent projection omits trace and source metadata. An explicit request for staff is saved with the chat exchange when the desk accepts requests. Accepting an offer sends `POST /api/conversations/:id/handoff`. A family can ask staff to confirm a time-sensitive detail even after receiving a grounded answer about backup lunch or blanket drop-off. |
| Office presence | Staff tabs report foreground activity to `/api/office-presence` every 15 seconds. Presence expires after 45 seconds. Staff can override Automatic with Online or Away. Parents see aggregate availability and can leave a message while staff are away if the desk accepts requests. The thread shows the office phone number alongside handoff offers, pending requests and the unavailable state. |
| Needs attention | `/api/reviews` and its detail route expose scoped cases, conversation and evidence. Staff can reply to accepted requests, decide approvals, dismiss cases, or replay a knowledge gap and verify its resolution. Workspace metrics distinguish observed activity from seeded events. |
| Knowledge | `GET /api/knowledge` lists policies, handbook chapters, calendar, tuition, menus and tour slots. `GET /api/knowledge/records/:id` returns content and history. After preview and explicit confirmation, staff publish via `POST` to the record with the expected version. |
| Responses | `GET /api/staff/responses` lists individual replies with pagination and outcome and unrated filters. Staff can inspect the original trace, token counts when available, and separate replays, or open the full conversation. `POST /api/staff/conversations/:id/ratings` saves feedback. A Needs improvement rating requires a note and links to a case in Needs attention. |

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
