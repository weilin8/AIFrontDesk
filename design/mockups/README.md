# UX mockups

These static HTML/CSS mockups capture the original pre-Phase 1 proposal. The [current UX design](../../docs/HLD.md#current-api-and-ui-surfaces) and [delivery plan](../../docs/engineering/DELIVERY-PLAN.md#implementation-baseline) specify conversational parent replies with staff-only source detail and three staff pages. Keep these mockups as historical design references outside the app.

Open `index.html` in a browser (`open design/mockups/index.html`). No build step or dependencies.

All data is fictional (Little Oaks Preschool). Every number, version, latency and eval score is a placeholder. Nothing here was measured.

## Screens

| File | Audience | Covers |
|---|---|---|
| `parent-answers.html` | Parent (mobile) | P-01, P-02, P-04 · journeys 1, 3 |
| `parent-backup-lunch.html` | Parent (mobile) | P-03, P-05 · journey 2 |
| `parent-tour.html` | Parent (mobile) | P-06 · journey 5 |
| `parent-handoff.html` | Parent (mobile) | P-04, P-05, P-07 · journeys 4, 6 |
| `operator-overview.html` | Operator (desktop) | O-04 |
| `operator-reviews.html` | Operator (desktop) | O-02, P-07 |
| `operator-knowledge.html` | Operator (desktop) | O-01, O-06 (P1) |
| `operator-replay.html` | Operator (desktop) | O-03, O-05 (P1) · journey 6 |
| `eng-trace.html` | Engineering reviewer | E-01 |
| `eng-evals.html` | Engineering reviewer | E-02, Q-12 layout |

## Questions from the original mockup review

1. **Exception request trigger.** The mockup creates a staff review only after the parent taps "Request an exception". The other option is to create it automatically whenever an exception is implied. P-07 allows either.
2. **Staff reply attribution.** Staff-approved replies use a separate purple "Little Oaks staff · reviewed" style. Should an approved AI draft that staff didn't edit be labeled differently from a reply staff rewrote?
3. **Review expiry.** The inbox shows an expiry countdown. The PRD and HLD require expiry but don't give a duration.
4. **Urgent guidance content.** The battery example uses 911 and US Poison Control. Before the demo, the exact urgent-response wording should be confirmed as fictional-center policy.
5. **Parents who already asked a gap question.** After a fix is published, the mockup answers them only through their open review request. Replay never messages anyone, which matches the PRD's "no external messaging" exclusion.
6. **Observed versus seed toggle.** The overview defaults to observed-only. Seed examples are opt-in so demo counts aren't inflated.
