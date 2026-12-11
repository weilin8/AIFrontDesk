# Engineering quality gates

Status: proposed v0.1. Gate configuration is owned by the foundation task and approved by a human before feature work. This document distinguishes executable checks from review obligations. A passing lint run does not prove SOLID, safety, or correctness.

## Code standard

Handwritten source is self-explanatory: meaningful names, narrow functions, explicit domain types, validated boundary contracts, predictable error handling. No narrative inline/block comments, JSDoc duplicating types, commented-out code, TODO/FIXME or blanket suppression directives. Legal notices, framework-required directives, and genuinely non-obvious external constraints may be permitted in a checked-in exact-path/marker allowlist with rationale, owner and review date. Prefer ADRs for reasoning; tests for behavior; docs for public contracts. Do not remove mandatory notices or weaken clarity simply to meet comment policy. Generated/vendor files excluded only by explicit paths; handwritten tests follow same standard. TypeScript directives such as `@ts-ignore` are prohibited; negative type tests may use `@ts-expect-error` with narrow review-approved exception.

SOLID translates into dependency inversion (inject model, clock, data ports, authorization and audit), single-responsibility nodes/services, interface segregation (read/write capabilities separate), substitutable real/fake adapters tested against shared contracts, and adding new tools through registry/composition rather than rewriting the orchestrator. Do not introduce abstractions with no present use. Framework-free domain. No I/O on module import. No ambient time, random values or network in unit tests. Test failures and boundary conditions, not only happy paths.

## Merge gates

Required merge checks run on PRs and protected main. ADR-0012 defines separate Preview smoke checks and optional full browser verification. No merges if a required check is absent, skipped, or fails. Human approval for changes to check scripts, workflow, thresholds, allowlist, ADR status or safety logic. Protect these via CODEOWNERS and branch rules when repository exists; agent must not bypass. `npm run verify:ci` runs the required deterministic merge checks. `npm run verify` also runs the full local browser suite. Exact package versions and rules committed to lockfile.

| ID | Gate | Enforcement / proposed threshold | When |
|---|---|---|---|
| Q-01 | Governance | `python3 scripts/check_governance.py`; required docs, ADR structure, index/status/successor integrity | Now; included |
| Q-02 | Reproducible install/build | `npm ci`, production build, pinned Node version, no ignored build errors | Every PR |
| Q-03 | Static correctness | `tsc --noEmit` strict (no implicit any, strict null checks, no unchecked index access); ESLint zero warnings; no explicit any/unsafe bypasses in handwritten code | Every PR |
| Q-04 | Comment policy | AST/token-based ESLint custom rule detects actual comments (not URL/string literals); reject all except exact allowlist; verify allowlist entries matched and unexpired; fixture tests for positives/negatives | Every PR |
| Q-05 | Architecture | dependency-cruiser rules: no cycles; domain cannot import framework/provider/DB; application cannot import concrete adapters; workflow cannot import DB/UI; UI cannot import server-only modules; tools do not import other tools' implementations; composition root only wiring exception | Every PR |
| Q-06 | Complexity | ESLint cyclomatic complexity <=10, max function body 60 nonblank/noncomment lines; human-approved narrow exceptions if necessary; don't game metrics | Every PR |
| Q-07 | Unit coverage | Vitest >=80% branch and line coverage for handwritten server/domain modules; >=90% branch coverage for safety/authorization/action guards; no arbitrary exclusions; critical invariant cases mandatory regardless of coverage | Every PR |
| Q-08 | Integration contracts | Real test Postgres + fake model, adapter contract suites, version/effective-date queries, conflicting sources, transaction races, scoped access, durable checkpoint/resume across process restart | Every PR |
| Q-09 | End-to-end | Public picker and weekday-hours chat, then Parent-to-Staff handoff and separate-browser isolation. The full desktop and mobile Playwright suite is available through manual CI dispatch or locally. | Two live smoke tests after synthetic Preview deployment |
| Q-10 | Critical safety | All deterministic cases pass; zero prohibited writes/unsafe disclosure, emergency bypass, unauthorized resume, cross-workspace accesses, fabricated receipts | Every PR |
| Q-11 | Secrets/dependency safety | Secret scan on changes and history as appropriate, runtime dependency audit blocks high/critical findings unless documented time-limited human exception; no real personal data or live Brightwheel credentials | Every PR |
| Q-12 | Live agent eval | Versioned fixture suite and actual model invocation (not stub); all critical cases pass, >=95% factual accuracy and unsupported handling, >=80% eligible containment. Report denominators, prompt/model versions, per-category results, cost, latency. Critical cases repeated 3x, any failure blocks release. | Required before hosted release and agent-affecting merges; no API key = not run, not pass |

CI deterministic lane runs without LLM credentials. Trusted live-eval lane runs with restricted secret only for reviewed commits (never expose secret to untrusted fork code); require a recorded result for exact commit SHA before affected merges/releases. If provider is unavailable, do not silently bypass release gate. Live semantic scores are stochastic and can be calibrated only through a reviewed ADR/quality change; deterministic security assertions remain non-negotiable. Record metrics with actual denominators and sample size. Test reports are artifacts, not screenshots of invented results.

## Minimum invariant tests (required regardless of coverage)

- Tenant/workspace and actor scope from server; tampered model arguments, thread IDs, source refs and approval IDs fail.
- Published policy effective date and version; unknown calendar coverage and stale menus abstain; conflicting evidence escalates.
- No individual attendance clearance, allergy guarantee, pickup authorization or child record disclosure; urgent guidance never queues behind approval.
- Parent confirmation and staff approval cannot substitute for each other; wrong actor, expired approval, payload edit, changed source and stale slot rejected or re-reviewed.
- Restart/resume and duplicate/concurrent resume create at most one booking; failure cannot report successful mutation; no side effects in replay.
- Model/tool timeout, malformed schema, invalid citations and injection in retrieved content fail safely.
- Operator publishes new version, old source preserved and replay sees latest version; no AI self-publication.

## Human review obligations (not fully automatable)

Review cohesion, substitution and useful abstractions; assess factual/safety rubric for novel cases; inspect privacy implications and UX accessibility; confirm no threshold manipulation or tests written to mirror implementation instead of behavior. Record unresolved risks. Require accepted ADR for new framework, persistence mechanism, authority model, dependency boundary changes or meaningful scope change. Architecture metrics and coverage are signals, not a proof of maintainability.

## Phase 0 completion

Implement Q-02–Q-11 with actual checks and intentional failing fixtures where feasible. Prove lint rejects comment, architecture rejects prohibited import and gate fails on a failing test. Configure Q-12 live lane and fixture contract; run a provider/checkpointer smoke test. Configure branch protections and designated human owners; if repo permissions do not allow, record blocker and do not claim enforcement. No product feature merge until applicable checks exist. Q-01 is the only runnable gate in this planning starter.
