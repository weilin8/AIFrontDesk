# Phase 4 · Parent chat and Needs attention

Phase 4 implements P-01–P-07, O-02, O-04 and E-01. See the [delivery plan](DELIVERY-PLAN.md) for the current architecture decisions and release gates.

## Local setup

Use the existing synthetic demo setup and run `node scripts/setup-demo-database.ts` against the demo database to install the Phase 4 migration. Set `DESK_STAFF_AVAILABILITY=unavailable` in the app process to demonstrate direct contact. The default accepts in-chat requests. Accepted requests expire after 24 hours on the desk clock. The demo gives a fictional office number and makes no response-time promise.

Open a parent chat and ask, “Can I talk to a staff member?” The chat saves the request and shows the office number in the same reply. When the assistant identifies a need for staff help, such as confirming a blanket drop-off, it offers to send a request and shows the number alongside the offer. In the Staff window, select the request in **Needs attention** and send a reply. Return to the parent chat to see the attributed reply on its next refresh. Illness decisions use the approval workflow. For a missing sibling discount, staff can reply to the parent independently of verifying a published policy through replay.

The staff case detail shows the relevant conversation and the immutable evidence for the selected exchange. Staff can edit the related policy in **Knowledge** and inspect the original reply in **Responses**.

## Verification and live evaluation

After installing the schema on a disposable test database, run `npm run verify` with `TEST_DATABASE_URL` set. The browser suite exercises the production build on desktop and mobile and opens a second app process to verify persisted requests and unavailable-desk behavior.

For a shorter diagnostic run, `node evals/workflow.ts` exercises eight production workflow cases and writes `eval-results/workflow-starter.json`. For release evidence, follow the [full production-workflow evaluation](LIVE-EVALUATION.md).
