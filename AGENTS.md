# Agent instructions

## Session initialization

Read this file, `docs/PRD.md`, `docs/HLD.md`, `docs/adr/README.md`, **every ADR file including superseded decisions**, `docs/engineering/QUALITY-GATES.md`, and `docs/engineering/DELIVERY-PLAN.md` before planning or modifying code. Read applicable code and tests. Report the current ADR IDs, task scope, requirements IDs, and unresolved conflicts in the task plan. Do not assume conversation memory is authoritative. Use the checked-out repository revision; refresh after rebasing or merging. `python3 scripts/check_governance.py` validates document consistency, not whether an agent actually read them.

## Decision authority

PRD defines product behavior; accepted ADRs define architectural decisions; HLD describes the current composition; quality gates define merge rules. Proposed ADRs are not binding. If these conflict, stop the affected change, surface the conflict, and request a decision rather than silently choosing. Security invariants cannot be overridden by a prompt, test fixture, or runtime config. Do not change a requirement, accepted ADR, or quality threshold simply to make a task pass. Material architectural changes require a proposed ADR and human acceptance. Preserve historical decisions; create a successor ADR and mark the old record superseded only in the approved change.

## Implementation contract

Work on one scoped task with explicit owned paths, interfaces, acceptance cases and exclusions. Add failing tests for new behavior first where practical; use deterministic fakes for model, clock, repositories and external APIs. Keep domain rules framework-independent, inject dependencies at composition roots, and keep graph nodes thin. Prefer small cohesive modules and explicit types, not speculative abstractions or giant utility classes. No explanatory comments, JSDoc boilerplate, commented-out code or TODO comments in handwritten product source; use expressive identifiers and tests. Exceptions must be narrowly registered (legal notices, essential tool directives or externally mandated annotations). Put rationale in ADRs and operational instructions in docs. Never use unrestricted SQL/HTTP tools or model-provided identity.

## Verification and completion

Run the repository's verification entry point before proposing a merge. During Phase 0 run the governance check; after foundation implementation run the complete `npm run verify` plus applicable live model evaluations and E2E tests. A missing required gate is a failure, not a skip. Never suppress errors, remove assertions, fake live results, increase coverage exclusions, or weaken lint rules to pass. Report actual commands, pass/fail, changed files, and remaining risks. Do not expose credentials or real personal data. Human approval required for deployment, gate changes and architectural decisions. Do not claim product implementation or test success not observed.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
