# Phase 4 · Parent chat and Needs attention

Phase 4 implements P-01–P-07, O-02, O-04 and E-01 within ADR-0001 through ADR-0008. The four planning files copied from Auckland remain the authorized baseline.

## Local setup

Use the existing synthetic demo setup and run `node scripts/demo-workspace.ts` against the demo database to install the Phase 4 migration. Set `DESK_STAFF_AVAILABILITY=unavailable` in the app process to demonstrate direct contact. The default accepts in-chat requests. Accepted requests expire after 24 hours on the desk clock. The demo gives a fictional office number and makes no response-time promise.

Open a parent chat and ask, “Can I talk to a staff member?” Select **Ask staff**. Switch to Staff and open the request in **Needs attention**. Select a bounded staff reply and send it. On returning to the parent chat, refresh the conversation to see the attributed reply. Illness decisions still use the approval workflow. For a missing sibling discount, staff can reply to the parent independently of verifying a published policy through replay.

The staff case detail shows the relevant conversation and the immutable evidence for the selected exchange. The existing hours and discount tools live under **Knowledge**. **Conversation log** hosts the existing recent execution trace view until the full log lands.

## Verification and live evaluation

After installing the schema on a disposable test database, run `npm run verify` with `TEST_DATABASE_URL` set. The browser suite exercises the production build on desktop and mobile and opens a second app process to verify persisted requests and unavailable-desk behavior.

The starter workflow evaluation lives in `evals/workflow.ts`. Run a local production build from the reviewed checkout against a disposable synthetic database with a live provider and `DESK_DEMO_CLOCK=2027-11-10T18:00:00Z`. Set `WORKFLOW_EVAL_URL` to that local app and provide the same database, model configuration and positive token prices to `node evals/workflow.ts`. The runner writes `eval-results/workflow-starter.json` with per-case evidence, measured trace metadata and costs. It covers eight production workflow cases, including packing, and repeats critical cases three times. The versioned 60-case baseline and the complete production-workflow Q-12 report remain release obligations.
