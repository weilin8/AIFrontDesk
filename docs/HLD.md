# High-level design — AI Front Desk POC

Status: proposed v0.1 | December 8, 2026

## Drivers

PRD G1–G4; action-oriented agent; human-in-the-loop as first-class capability; Brightwheel-native future integration; simple operations, testability and safe evolution. Initial design decisions are proposed in ADR-0001 through ADR-0007 and require human acceptance before Phase 1.

## Architecture and layering

```mermaid
flowchart TD
  P[Parent web UI] --> A[Server API and scoped context]
  O[Operator web UI] --> A
  A --> U[Application use cases and authorization]
  U --> G[LangGraph workflow adapter]
  G --> D[Domain policies and typed tool ports]
  D --> R[Ports: calendar, tuition, policy, menu, tours, review]
  G --> M[Model provider port]
  R -. implemented by .-> S[Seeded PostgreSQL adapters]
  R -. future .-> B[Brightwheel service adapters]
  G --> C[Durable checkpointer]
  U --> T[Audit and metrics ports]
  C --> DB[(PostgreSQL)]
  S --> DB
  T --> DB
```

Dependency direction is inward at compile time: domain → nothing external; application → domain/ports; workflow → application/domain/ports + LangGraph; infrastructure → inward interfaces and provider SDKs; API/composition root wires implementations; UI → public API contracts. Arrows above describe runtime flow; adapter implementations are injected. Domain owns business invariants. Avoid generic repository abstractions without a demonstrated need. Runtime LLM proposes tool calls and response; it has no authority over identity, approval, or mutation. Model provider and graph runtime are separate adapters; use injected fake models in deterministic tests.

## Stack proposal and tradeoffs

TypeScript strict mode; Next.js/React for UI/server API; LangGraph.js Graph API; model provider via typed interface (initial OpenAI); PostgreSQL and Postgres checkpointer (managed Supabase or equivalent); Zod for trust-boundary schema validation; Vitest, Playwright, ESLint and dependency-cruiser; GitHub Actions. Hosting candidate Vercel + managed PostgreSQL with Node runtime, connection strategy and request limits verified in Phase 0. Do not hold an HTTP request open while awaiting a human. If deployment runtime/checkpointer incompatibility arises, use a small persistent Node service and record an ADR. Pin runtime and dependency versions after smoke testing; no actual dependency version or provider compatibility has been verified in this planning package.

## Workflow

```mermaid
flowchart TD
  S[Request context and input checks] --> I[Intent and risk assessment]
  I -->|urgent| X[Immediate safety response]
  I -->|restricted| R[Safe refusal or authorized staff referral]
  I -->|allowed| E[Read tools and evidence]
  E --> V[Propose and validate response/action]
  V -->|grounded low-risk| A[Answer]
  V -->|ambiguous| Q[Clarify]
  V -->|missing or staff judgment| H[Create review and interrupt]
  V -->|routine booking| C[Parent confirmation interrupt]
  H --> W[Resume and verify reviewer, proposal, freshness]
  C --> W
  W -->|approved and allowed| T[Execute or send reviewed response]
  W -->|reject or expire| F[Safe final status]
  W -->|stale or conflict| E
  T --> Z[Persist result and audit]
  A --> Z
  Q --> Z
  R --> Z
  X --> Z
  F --> Z
```

Graph nodes: ingress, assessRisk, collectEvidence, propose, validate, reviewOrConfirm, revalidate, execute, respond, record. Nodes are small functions; state is serializable and typed. Persist thread ID, workspace/center, messages limited to needed synthetic content, source references, proposed action/response, risk and outcome, approval IDs and execution result. Server owns role, actor and scope; graph state is not the security authority. Limit read-tool iterations (initial max 5), timeout/retries (bounded, no blind write retries), token budget and total execution. Unknown outcomes fail safe. Urgent response is never blocked by review queue.

Use LangGraph `interrupt()` with durable checkpointing and `Command({resume: ...})` with the same thread ID. Resumed nodes may re-execute from their beginning: no non-idempotent effects before interrupt; review creation is an upsert by stable approval ID. Use separate mutation node; do not catch interrupt as an ordinary error. Store approvals durably in application DB; checkpoint is not authorization. Approval binds actor/role, scoped thread, action/payload hash, expiry and source versions. Approve/reject/edit via validated server endpoint; edits invalidate old approvals and revalidate policy. Compare current state/version, serialize competing resumes, reject replayed or wrong-role approvals, check authorization and freshness again before commit. Approval never overrides a hard restriction. Persist final execution result and receipt; reconcile checkpoint/application state on retry. If a crash occurs between review record and checkpoint creation, reconcile pending records and expose a recoverable error rather than duplicating work.

## Domain and tool contracts

`RequestContext` (server-owned): workspaceId, centerId, actorId, role, conversationId, timezone, clock. Tool callers cannot pass tenant IDs, SQL, arbitrary URL or credentials. `ToolResult<T>`: status (`ok|not_found|stale|conflict|unavailable|forbidden`), typed data, immutable source refs, observedAt. `SourceRef`: type, recordId, version, title, effective interval; IDs resolved within scope. `AgentResponse`: outcome (`answered|clarification_required|confirmation_required|staff_review_pending|restricted|urgent|failed|action_completed|rejected`), message, intent, risk, sources, reasonCode, pendingActionId/receipt when appropriate. Actual outcomes assigned by application, not trusted from model.

| Tool port | Seed adapter | Future authoritative service | Access |
|---|---|---|---|
| PolicySearch | Published versioned records | Handbook/center policy service | Read |
| Calendar | Hours, closure coverage, events | Calendar service | Read |
| Tuition | Program rates, validity | Billing/admissions rate schedule (not invoices) | Read |
| Meals | Date-specific menus | Meal planning service | Read |
| Tours | Availability and booking | Admissions/tour service | Read + confirmed write |
| Reviews | Review/feedback/decision store | Messaging/staff work queue | Controlled internal write |

Future service/API names are conceptual; no private Brightwheel endpoints are assumed. Model-visible tools have narrow schemas; no universal CRUD, generic query or external network tool. Write tools reachable only through authorized graph branches; application independently verifies approvals. Separate port interfaces for read/write when useful. Tool errors are explicit; absence is not a negative fact. Structured calendar/tuition/date facts come from deterministic lookups; dates use center timezone and injected clock. Policy retrieval uses published records scoped by effective interval/audience; return small full set/category filtering; conflicting policies require staff review unless explicit authority precedence resolves them. Keep structured data out of embeddings. A later retrieval adapter may implement hybrid search without changing callers.

## Persistence and correctness

PostgreSQL tables (conceptual): demo_workspaces, centers, policy_versions, calendar_entries/coverage, tuition_rates, daily_menus, tour_slots, bookings, conversations, messages, approvals, review_items, feedback, execution_traces; LangGraph checkpoint tables separate. Scope all application rows by workspace and center; opaque IDs, composite scope-aware foreign keys/queries. Atomic policy publish with monotonic version; old traces reference original versions. Unique booking slot and action/idempotency keys scoped by workspace; conditional slot reservation and receipt in one transaction. Repeated resumes return prior receipt, never double-book. Demo expiration/reset scoped to workspace; do not reset other reviewers. Store no real contact details, no real child records. Limit text input and warn not to enter personal data; minimize/redact traces and set short retention. Keep secrets server-side; rate limit public demo and protect demo admin with per-workspace capability/session. Never expose trace or checkpoint by arbitrary thread ID.

## Trust and safety

Layered checks: input risk/urgency and adversarial indicators; typed tool validation; server authorization; evidence existence and currentness; deterministic comparison of structured facts; semantic groundedness eval; action confirmation and transaction; safe fallback. Use structured response templates for critical values where practical. Citation validity is necessary but not sufficient for correctness. Model and retrieved content are untrusted instructions. Sensitive illness policy may be quoted; no individual medical clearance or diagnosis. Food allergy safety is not certified by menu. Pickup/custody and child records are restricted; no data/action tools for them. For urgent danger provide immediate contact/emergency guidance without promising dispatch. Staff review edits must meet same constraints. On model/provider failure no hallucinated answer, use safe static fallback and log reason.

## APIs and UI

Illustrative server routes: `POST /api/chat`, `GET /api/conversations/:id`, `POST /api/approvals/:id/decision`, `GET /api/reviews`, `POST /api/policies/:id/publish`, `POST /api/reviews/:id/replay`, `GET /api/metrics`, `GET /api/traces/:id`. Exact schemas finalized in foundation. API owns session checks and validates payloads. Pending workflow returns immediately with status and correlation ID; UI polls or refreshes status; no held-open socket. Parent sees sources and action receipt; operator sees queue, publish form, before/after replay and trace. Replay is read-only, fresh state, new evidence, no booking/escalation side effects; original result stays immutable. Operator may mark a gap resolved after reviewing replay. Capture actual outcomes, latency, token usage if provided, and prompt/model/graph/source versions; redact and avoid private reasoning.

## POC vs production readiness

| Area | POC | Required after POC / before real rollout |
|---|---|---|
| Integration | Seed adapters | Contract-tested real Brightwheel APIs, source ownership, rate limits, SLAs and scoped credentials |
| Identity and isolation | Fictional workspaces, server-scoped session and role; adversarial scope tests | Real SSO/parent identity, RBAC/ABAC, defense-in-depth tenant isolation (DB/RLS or equivalent), service auth, thread/checkpoint/cache/log isolation, cross-tenant security testing and review |
| Knowledge | Small editable records | Document ingestion, versioning/effective dates, hybrid/vector retrieval only if justified, document ACLs and retrieval eval |
| Privacy | Synthetic data, minimal retention, demo guardrails | Privacy/legal/security review, data minimization, consent where required, encryption/key management, retention/deletion/export, vendor controls and incident response |
| Reliability | Durable approvals, transaction, bounded failures | SLOs, load/chaos testing, queues/outbox/reconciliation, disaster recovery, rollout/canary/rollback, graph/checkpoint migrations, on-call |
| Safety | Explicit restrictions and synthetic evals | Domain expert policy review, multilingual/accessibility assessment, red-team tests, shadow pilot and staged risk-based enablement |
| Channels | Mobile web | Native app, messaging/SMS/voice integration, notification delivery, escalation staffing and SLA |
| Personalization | No child-specific data | Explicit permissions for family/child data, record-level authorization and purpose limitation |

Production isolation is a release blocker, not discretionary backlog. POC must not use live credentials or real families. Pre-production verification includes attempts to enumerate or resume another tenant's threads, retrieve another tenant's sources, leak via caches/logs, and forge approvals. POC does not claim production compliance.

## Design alternatives

Direct tool calling + custom state machine: less dependency, more manual checkpoint/resume/retry complexity; viable if no HITL, rejected for this POC. LangGraph: explicit states and interrupt/resume, additional abstraction and migration burden; keep nodes framework-thin. Multi-agent: unnecessary coordination and expanded attack surface for these bounded workflows. Prompt-only/RAG: baseline for small static FAQ, insufficient for reliable transactions and dynamic precise facts. Vector-first: unnecessary for small curated policies, adds freshness/ACL/index overhead. Full production multi-tenancy: critical before live rollout, not needed for fictional single-center demo; preserve scoped contracts now.

## References

- [LangGraph.js interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
- [LangGraph.js persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence)
- [Thinking in LangGraph](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)
