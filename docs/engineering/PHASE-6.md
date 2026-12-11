# Phase 6 · Responses and feedback

Phase 6 covers O-02–O-04, O-07 and E-01 under the [architecture decisions](../adr/README.md).

Install the new migration with `node scripts/setup-demo-database.ts` on the synthetic database or start the local demo with `npm run dev`. Open **Staff → Responses**. Each row shows a parent question and the corresponding assistant reply. Filter by outcome or choose **Unrated only**. Select a reply and expand **Original response and evidence** to inspect its saved trace. Choose **Read conversation** for the surrounding transcript. **Observed outcomes** counts assistant responses across the workspace. Any replay appears with its own timestamp, response and execution details. Token counts reflect stored usage. The log displays missing counts as **Unavailable** and preserves recorded zeros.

Rate the original assistant response **Good** or choose **Needs improvement** and write what should change. Each response takes one recorded staff rating. Identical submissions by the same staff actor return the saved rating. The negative rating appears on the existing open case for that response or opens a response feedback case under the same exchange ID. **Open case in Needs attention** opens that case, including when it is outside the first page. Resolving or dismissing a feedback-only case records a staff disposition without changing the parent thread or prior reviews. The workspace reset clears its ratings with the exchanges they reference.

The staff-only interfaces include `GET /api/staff/responses`, `GET /api/staff/conversations/:id`, and `POST /api/staff/conversations/:id/ratings`. The write accepts the original exchange ID, rating, and a required 1–500 character note for Needs improvement. The server derives attribution and scope from the session. Parent conversation endpoints and the recent trace API remain available to their existing callers.

Run `npm run verify` against disposable PostgreSQL via `TEST_DATABASE_URL`. The browser workflow runs on desktop and mobile. For live verification, use the [full production-workflow evaluation](LIVE-EVALUATION.md).
