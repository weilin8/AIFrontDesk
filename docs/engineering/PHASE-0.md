# Phase 0 foundation

## Scope

ADR-0001 through ADR-0007 govern the foundation. There are no unresolved design conflicts in the checked-out decisions. The Phase 0 scope covers E-01 through E-03 and establishes interface and fixture contracts for P-01 through P-07 and O-01 through O-04. The first product workflow, seeded application tables, session authorization, and the golden parent and operator journeys belong to Phases 1–3. O-05 and O-06 remain optional.

| Owned paths | Interfaces and acceptance |
|---|---|
| `app/`, `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json` | Pinned local and CI build. Production serves the shell and a Node liveness route on mobile and desktop. |
| `src/contracts/`, `src/domain/` | Strict schemas for accepted inputs, published evidence, fixtures, pending actions, receipts and operator results. Identity comes from server-owned context. Scope requires both workspace and center. |
| `tests/integration/`, `tests/support/` | Real Postgres in disposable schemas. One process writes an interrupt and exits. Another resumes it on both decision paths. Fixture queries exercise effective dates, conflicts, scope, and concurrent uniqueness enforcement. |
| `tests/unit/`, `tests/e2e/`, `tests/gates/`, `scripts/`, root gate configs | Offline coverage, boundary tests, negative gate fixtures, browser smoke, and dependency and secret checks. |
| `evals/`, `.github/` | Deterministic PR checks, manually triggered trusted provider lane, CODEOWNERS, versioned fixture contract and SHA-bound reports. |

## Contract conventions

The only running API in Phase 0 is `GET /api/health`. It reports process liveness without exposing dependency or environment data. The following contracts are available for subsequent composition.

| Route | Contract |
|---|---|
| `POST /api/chat` | `chatInput` accepts a message and optional opaque conversation ID. `conversationResponse` carries history and the latest structured result. |
| `GET /api/conversations/:id` | `resourceParams` and `conversationResponse`. |
| `POST /api/actions/:id/confirmation` | `parentConfirmation` distinguishes confirm and cancel. |
| `POST /api/approvals/:id/decision` | `approvalDecision` accepts staff approve, reject or edit. Edit requires replacement text. |
| `GET /api/reviews` | `reviewListQuery` and paginated `reviewsResponse`. |
| `POST /api/reviews/:id/replay` | `replayInput` and `reviewReplayResponse`, with separate trace IDs and a read-only replay result. |
| `POST /api/reviews/:id/disposition` | `reviewDisposition` for staff resolution or dismissal. |
| `POST /api/policies/:id/publish` | `policyPublish` includes the expected version for optimistic concurrency. A successful write returns the published `sourceRef`. |
| `GET /api/metrics`, `GET /api/traces/:id` | `metricsResponse` and `traceResponse`. Trace fields cover versions, outcomes, tools, guardrails, latency and documented token usage. |
| Errors | `apiError` carries a stable code and opaque request ID. |

Model-visible inputs are the five entries in `readToolInput`. The server injects context, including identity, timezone and clock. The read result envelope pairs successful data with versioned citations and distinguishes absence, staleness, conflict, unavailability and permission errors. Application authorization, source verification, freshness, and idempotent writes are runtime obligations. Schema validation alone is insufficient for these checks. Date-only values use the center's calendar, timestamps use UTC, and effective intervals are start-inclusive and end-exclusive.

Fixture version 1 uses the fictional Little Oaks center, `America/Los_Angeles`, and the fixed instant `2027-11-10T18:00:00Z`. It includes November 11, 2027 as the Veterans Day closure, synthetic November 10 and 12 menus, and a simulated November 15 tour slot at 10:00 a.m. Pacific. Evidence coverage is supplied per case. The 60 probes have category counts of 15, 10, 5, 10, 10 and 10, in delivery-plan order. Twenty critical cases repeat three times on live runs.

## Local verification

Use Node 24.23.0 from `.nvmrc`, Python 3, Git, Gitleaks 8.30.1 on `PATH`, and a disposable Postgres 17 database. The package accepts Node 24.x so the Vercel candidate can use its managed Node 24 patch. `npm run verify` requires the pinned local and CI patch.

```sh
nvm use
npm ci
npx playwright install chromium
docker run --detach --rm --name front-desk-test \
  -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55432:5432 postgres:17.6
docker exec front-desk-test pg_isready
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres npm run verify
docker stop front-desk-test
```

Use the trust-auth example only for a disposable database bound to loopback. The integration suite creates and drops a fresh schema for each case. A missing database or required executable fails verification. ESLint covers source comments and complexity. Put future safety, authorization, and action guards under the corresponding named directories so the 90% per-file branch threshold applies. The comment exception registry is empty. An exception requires a single exact file/token match, rationale, owner and expiration, plus human approval.

| Gate | Phase 0 coverage |
|---|---|
| Q-01–Q-03 | Governance, dependency lock and install, production build, strict typecheck, lint. |
| Q-04–Q-06 | Token-based comment policy, enforced dependency boundaries, complexity and function length. Gate fixtures prove the lint, import and failed-assertion checks reject violations. |
| Q-07 | 80% line and branch coverage for server and domain code, with 90% minimum branch coverage per critical guard file. |
| Q-08 | Isolated Postgres fixture checks and actual process-separated LangGraph interrupt and resume. Application adapter suites belong with their implementation. |
| Q-09 | Production-build browser smoke on mobile and desktop. The mandatory product journeys still need executable endpoints. |
| Q-10 | Deterministic validation of public identity fields, approval and confirmation separation, scope, source and receipt envelopes, and read-only replay. Runtime safety, authorization, and persistence invariants still need their product workflows. |
| Q-11 | Redacted secret scans on history, staged changes and the working tree, plus a high/critical runtime dependency audit. |
| Q-12 | Versioned fixture verification and a trusted live workflow. The Phase 0 run exercises structured model proposals and evidence selection. Product semantic and side-effect evaluation starts when the agent workflow exists. |

## GitHub and live-provider activation

The `origin` remote is the private `weilin8/AIFrontDesk` repository. `@weilin8` is the designated code owner and has repository admin access. Branch protection and ownership enforcement are pending the initial push and repository setup. Arrange an independent reviewer for changes authored by the code owner.

1. Apply protections or a ruleset on `main`. Require pull requests, CODEOWNERS approval, up-to-date status or merge queue, and the `Deterministic verification` check from the `Verify` workflow. Block unreviewed changes to gates, workflows, ADRs, and safety logic.
2. Create a `live-eval` environment with required human reviewers, prevent self-review, and restrict deployment refs to branches controlled by maintainers for reviewed commits. Keep the restricted `OPENAI_API_KEY` in that environment. Set `OPENAI_MODEL` to a reviewed model snapshot and configure `EVAL_INPUT_USD_PER_MILLION` and `EVAL_OUTPUT_USD_PER_MILLION` there. Keep these credentials out of the PR lane.
3. Dispatch the trusted workflow for the reviewed SHA. Require a passing live artifact for the exact SHA before agent-affecting merges and release. Compare the report SHA with the commit under review and re-run if the commit changes. Enable the reviewer control and ref restrictions before adding credentials. [GitHub environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
4. A credentialed local run uses `npm run eval:smoke` and `npm run eval:live` with the same settings. Results include per-category and overall denominators, requested and returned model versions, fixture and prompt hashes, latency and estimated cost. The estimate uses standard input and output token rates before cache discounts. Dirty local worktrees are flagged in the report. The provider smoke in this workspace stopped at configuration because its key and model were absent.

## Hosted runtime checkpoint

The Next.js production build and Node liveness endpoint can be validated locally. The hosted candidate remains Vercel Node 24 with a managed Postgres connection. After deployment approval, validate an authenticated, disposable preview with synthetic data. Record the deployed Node version and request duration limits, verify TLS and the chosen direct or session-pool connection, and run the interrupt and resume in separate invocations against the same managed Postgres instance. Run migrations with a separate setup identity. Record connection reuse, the exact preview commit and the observed restart result. There is no hosted preview result for this checkout. [Vercel Node runtime](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
