# Phase 7 live workflow evaluation

The Q-12 workflow runner uses the 60 cases in `evals/cases.v1.json` and repeats the 20 critical cases three times. It sends the baseline parent questions to the production chat API, checks the saved staff trace, and provisions an isolated synthetic workspace for each attempt. The workflow rubric maps baseline evidence labels to current record types, versions and applicable dates. Case-specific fixtures project stale or conflicting evidence into PostgreSQL. The [trusted live CI workflow](../../.github/workflows/live-eval.yml) runs the proposal smoke and live suites. Collect the production-workflow report separately for Q-12 on the reviewed SHA.

The supplemental journeys check parent confirmation and retry, read-only replay, cancellation, staff rejection, handoff attribution, and the complete packing checklist. Interim results include individual attempts and traces. The final report records the checked-out commit, fixture digest, outcome denominators, observed model and workflow versions, and latency and estimated cost from recorded turns. The cost estimate covers usage present in the evaluated traces. Missing usage on a model-routed turn is a failure. Calls bypassed by deterministic guards can legitimately have no usage.

## Run on a reviewed checkout

Use Node from `.nvmrc` and a disposable loopback PostgreSQL database. Set `DATABASE_URL` to that database. Configure the same live provider in both the app and evaluation process, keep provider keys in the environment or the ignored `.env.local`, and set the two prices to the model's input and output rates per million tokens. The configured app must accept requests and use the fixed clock.

Build the app and start the loopback demo launcher from the same clean checkout as the evaluator. The runner selects Parent and Staff through the same profile endpoint as the browser. In the app terminal run:

```sh
npm ci
npm run build
DESK_DEMO_CLOCK=2027-11-10T18:00:00Z DESK_STAFF_AVAILABILITY=available \
  npm run dev -- --port 3038
```

In a second terminal with the same database and provider configuration, run:

```sh
WORKFLOW_EVAL_URL=http://127.0.0.1:3038 \
  WORKFLOW_EVAL_INTERVAL_MS=13000 \
  node --env-file-if-exists=.env.local evals/workflow-live.ts
```

Explicitly set the disposable database URL in both terminals so any existing `.env.local` database setting stays out of the run. The interval between live chat requests can be increased for lower provider quotas. Keep other requests off the evaluation provider while the suite runs. The runner prints progress and writes `eval-results/workflow-attempts.jsonl` and `eval-results/workflow-live.json`. Run `npm run verify` separately against a disposable test database. The browser test server and its lunch and tour fixtures use the same fixed demo clock. The [existing Q-12 thresholds](QUALITY-GATES.md) and trusted CI review obligations apply.
