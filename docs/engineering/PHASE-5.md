# Phase 5 · Knowledge

Phase 5 covers O-01, O-03, P-02, P-03 and E-01 under the [architecture decisions](../adr/README.md).

## Run the walkthrough

Install the migrations in a dedicated synthetic database with `node scripts/setup-demo-database.ts`, or start the local profile picker with `npm run dev`. Open **Staff → Knowledge**. Choose a category and search by record title, program or date. Each record shows effective content and expandable version history. Publication records the staff actor and the database timestamp. Historical operational seeds lack publication timestamps.

Edit the latest version, preview the proposed content and explicitly publish it. Policies, chapters and tuition use an inclusive start date and an optional exclusive end date. Enter date-specific calendar and tour times in UTC. The preview and saved content display Pacific time. Calendar and menus retain their service date, tuition retains its program, and tour time edits stay within the slot's service date. A booked slot stays fixed. Changing a slot invalidates a confirmation tied to its previous version.

Use Calendar for a specific opening or closure, Tuition for a program rate, Menus for date-specific meals and Tour slots for availability. Regular weekday hours and the backup lunch policy have their own editors. The Family Handbook describes general guidance.

Ask the parent chat about the sibling discount before publishing one. Open its case in **Needs attention**, select **Edit sibling discount policy**, enter the fictional policy and publish. Return to the case and run a read-only replay. Check the original and replayed answers and source version before selecting **Verify replay and resolve**. If the applicable discount version changes again, run a new replay. A fresh parent question uses the effective parent-visible policy.

## Interfaces and verification

`GET /api/knowledge` serves staff catalog summaries. `GET /api/knowledge/records/:id` serves effective content and history. `POST /api/knowledge/records/:id` takes a confirmed typed edit with the expected latest version. `discounts` is the catalog identifier for the sibling discount, including before first publication. Existing hours, handbook and discount publication clients can continue using their original endpoints.

Run `npm run verify` with `TEST_DATABASE_URL` pointing to disposable PostgreSQL. The staff journeys run on desktop and mobile. Use the [full production-workflow evaluation](LIVE-EVALUATION.md) for Q-12 release evidence.
